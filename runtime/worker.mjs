import { pathToFileURL } from "node:url";
import { executeBotAction } from "./lifecycle.mjs";
import { redactSecrets, validateSandboxAdapter } from "./provider-contract.mjs";

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

class SupabaseRepository {
  constructor({ url, key, isSecretKey }) {
    this.url = url.replace(/\/$/, "");
    this.key = key;
    this.isSecretKey = isSecretKey;
  }

  async request(path, init = {}) {
    const headers = new Headers(init.headers || {});
    headers.set("apikey", this.key);
    if (!this.isSecretKey) headers.set("Authorization", `Bearer ${this.key}`);
    headers.set("Content-Type", "application/json");
    const response = await fetch(`${this.url}/rest/v1/${path}`, { ...init, headers });
    const raw = await response.text();
    let data = null;
    try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
    if (!response.ok) {
      const message = data?.message || data?.hint || `Supabase request failed (${response.status})`;
      throw new Error(redactSecrets(message));
    }
    return data;
  }

  async rpc(name, body) {
    return this.request(`rpc/${name}`, { method: "POST", body: JSON.stringify(body) });
  }

  async claimJob(workerId) {
    const rows = await this.rpc("nocturne_claim_runtime_job", { p_worker_id: workerId });
    return Array.isArray(rows) ? rows[0] || null : rows;
  }

  async heartbeat(workerId) {
    await this.rpc("nocturne_heartbeat_worker", {
      p_worker_id: workerId,
      p_status: "online",
      p_capabilities: { queue: "lease-v1", runtimes: ["node", "python"] },
    });
  }

  async renewLease(jobId, workerId) {
    return this.rpc("nocturne_renew_runtime_job_lease", {
      p_job_id: jobId,
      p_worker_id: workerId,
    });
  }

  async getBot(job) {
    const q = new URLSearchParams({
      select: "id,owner_id,name,runtime,status,entrypoint",
      id: `eq.${job.bot_id}`,
      owner_id: `eq.${job.owner_id}`,
      limit: "1",
    });
    const rows = await this.request(`bot_apps?${q}`);
    if (!rows?.length) throw new Error("Bot not found for claimed job owner.");
    return rows[0];
  }

  async getFiles(bot) {
    const q = new URLSearchParams({
      select: "file_path,content",
      bot_id: `eq.${bot.id}`,
      owner_id: `eq.${bot.owner_id}`,
      order: "file_path.asc",
    });
    const rows = await this.request(`bot_files?${q}`);
    return Object.fromEntries((rows || []).map((row) => [row.file_path, row.content]));
  }

  async getInstance(bot) {
    const q = new URLSearchParams({
      select: "bot_id,owner_id,provider,provider_instance_id,provider_process_id,desired_state,status",
      bot_id: `eq.${bot.id}`,
      owner_id: `eq.${bot.owner_id}`,
      limit: "1",
    });
    const rows = await this.request(`bot_runtime_instances?${q}`);
    return rows?.[0] || null;
  }

  async saveInstance(instance) {
    await this.request("bot_runtime_instances?on_conflict=bot_id", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({ ...instance, updated_at: new Date().toISOString() }),
    });
  }

  async setBotStatus(botId, ownerId, status) {
    const q = new URLSearchParams({ id: `eq.${botId}`, owner_id: `eq.${ownerId}` });
    await this.request(`bot_apps?${q}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ status, updated_at: new Date().toISOString() }),
    });
  }

  async finishJob(job, workerId) {
    const q = new URLSearchParams({
      id: `eq.${job.id}`,
      status: "eq.claimed",
      worker_id: `eq.${workerId}`,
      lease_expires_at: `gt.${new Date().toISOString()}`,
    });
    const rows = await this.request(`bot_runtime_jobs?${q}`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ status: "succeeded", finished_at: new Date().toISOString(), error_message: null }),
    });
    if (!Array.isArray(rows) || rows.length !== 1) {
      throw new Error("Job lease expired or ownership changed before completion.");
    }
  }

  async failJob(job, workerId, error) {
    const retry = Number(job.attempts || 0) < Number(job.max_attempts || 3);
    const q = new URLSearchParams({
      id: `eq.${job.id}`,
      status: "eq.claimed",
      worker_id: `eq.${workerId}`,
    });
    const rows = await this.request(`bot_runtime_jobs?${q}`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        status: retry ? "queued" : "failed",
        finished_at: retry ? null : new Date().toISOString(),
        error_message: redactSecrets(error instanceof Error ? error.message : "Runtime task failed."),
        worker_id: null,
        claimed_at: null,
        lease_expires_at: null,
      }),
    });
    if (!Array.isArray(rows) || rows.length !== 1) {
      throw new Error("Could not safely update failed job; worker no longer owns it.");
    }
  }
}

export async function processOneJob({ repository, adapter, workerId }) {
  const job = await repository.claimJob(workerId);
  if (!job) return false;

  let leaseLost = false;
  let renewalInFlight = false;
  const renewTimer = setInterval(async () => {
    if (renewalInFlight) return;
    renewalInFlight = true;
    try {
      const [renewed] = await Promise.all([
        repository.renewLease(job.id, workerId),
        repository.heartbeat ? repository.heartbeat(workerId) : Promise.resolve(),
      ]);
      if (renewed !== true) leaseLost = true;
    } catch {
      leaseLost = true;
    } finally {
      renewalInFlight = false;
    }
  }, 20_000);

  try {
    const bot = await repository.getBot(job);
    if (bot.id !== job.bot_id || bot.owner_id !== job.owner_id) {
      throw new Error("Claimed job ownership mismatch.");
    }
    const [files, instance] = await Promise.all([
      repository.getFiles(bot),
      repository.getInstance(bot),
    ]);
    await executeBotAction({ job, bot, files, instance, adapter, repository });
    if (leaseLost) throw new Error("Worker lost its job lease before completion.");
    await repository.finishJob(job, workerId);
  } catch (error) {
    await repository.failJob(job, workerId, error);
  } finally {
    clearInterval(renewTimer);
  }
  return true;
}

async function main() {
  const supabaseUrl = requiredEnv("SUPABASE_URL");
  const secretKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secretKey) throw new Error("Missing SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY.");
  const workerId = requiredEnv("NOCTURNE_WORKER_ID");
  const adapterPath = requiredEnv("NOCTURNE_SANDBOX_ADAPTER");
  const adapterUrl = adapterPath.startsWith("file:") ? adapterPath : pathToFileURL(adapterPath).href;
  const adapterModule = await import(adapterUrl);
  const adapter = validateSandboxAdapter(adapterModule.default || adapterModule.adapter);
  const repository = new SupabaseRepository({
    url: supabaseUrl,
    key: secretKey,
    isSecretKey: secretKey.startsWith("sb_secret_"),
  });

  console.info("NOCTURNE worker online; sandbox adapter attested.");
  while (true) {
    try {
      await repository.heartbeat(workerId);
      const processed = await processOneJob({ repository, adapter, workerId });
      if (!processed) await new Promise((resolve) => setTimeout(resolve, 3000));
    } catch (error) {
      console.error("NOCTURNE worker loop error:", redactSecrets(error?.message || error));
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  main().catch((error) => {
    console.error("NOCTURNE worker startup failed:", redactSecrets(error?.message || error));
    process.exitCode = 1;
  });
}
