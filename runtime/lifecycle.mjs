import { redactSecrets, validateBotRuntime, validateSandboxAdapter } from "./provider-contract.mjs";

const MAX_TOTAL_FILE_BYTES = 2 * 1024 * 1024;

function validateFiles(files) {
  if (!files || typeof files !== "object" || Array.isArray(files)) {
    throw new TypeError("Bot files must be an object keyed by relative path.");
  }
  let total = 0;
  for (const [path, content] of Object.entries(files)) {
    if (!path || path.startsWith("/") || path.includes("\\") ||
        path.split("/").some((part) => !part || part === "." || part === "..") ||
        path.split("/").some((part) => {
          const name = part.toLowerCase();
          return name === ".env" || name.startsWith(".env.") ||
            ["id_rsa", "id_ed25519", "credentials.json", "secrets.json"].includes(name);
        })) {
      throw new Error("Unsafe bot file path.");
    }
    if (typeof content !== "string") throw new TypeError("Bot file content must be text.");
    total += Buffer.byteLength(content, "utf8");
    if (total > MAX_TOTAL_FILE_BYTES) throw new Error("Bot upload exceeds the 2 MiB runtime test limit.");
  }
  return files;
}

function entrypointFor(bot) {
  const runtime = validateBotRuntime(bot.runtime);
  const entrypoint = bot.entrypoint || (runtime === "node" ? "index.js" : "main.py");
  if (typeof entrypoint !== "string" || !entrypoint || entrypoint.startsWith("/") ||
      entrypoint.includes("\\") || entrypoint.split("/").some((part) => !part || part === "." || part === "..")) {
    throw new Error("Invalid bot entrypoint.");
  }
  return entrypoint;
}

async function provision({ bot, files, adapter, repository }) {
  const runtime = validateBotRuntime(bot.runtime);
  const entrypoint = entrypointFor(bot);
  const safeFiles = validateFiles(files);
  const created = await adapter.create({
    bot: { id: bot.id, ownerId: bot.owner_id, name: bot.name, runtime, entrypoint },
    files: safeFiles,
    limits: {
      cpu: "provider-configured",
      memory: "provider-configured",
      pids: "provider-configured",
      disk: "provider-configured",
      network: "deny-private-and-metadata-by-default",
    },
  });
  if (!created || typeof created.sandboxId !== "string" || !created.sandboxId) {
    throw new Error("Sandbox provider did not return a valid sandbox id.");
  }
  await repository.saveInstance({
    bot_id: bot.id,
    owner_id: bot.owner_id,
    provider: adapter.providerName,
    provider_instance_id: created.sandboxId,
    provider_process_id: created.processId || null,
    desired_state: "running",
    status: "provisioning",
  });
  return created.sandboxId;
}

export async function executeBotAction({ job, bot, files, instance, adapter, repository }) {
  validateSandboxAdapter(adapter);
  if (!job || !bot || job.bot_id !== bot.id || job.owner_id !== bot.owner_id) {
    throw new Error("Job ownership does not match the bot.");
  }
  if (!["start", "stop", "restart"].includes(job.action)) {
    throw new Error("Unsupported runtime action.");
  }

  let sandboxId = instance?.provider_instance_id || instance?.provider_sandbox_id || null;
  if (sandboxId && instance?.provider && instance.provider !== adapter.providerName) {
    throw new Error("Sandbox instance belongs to a different provider adapter.");
  }

  if (job.action === "stop") {
    if (sandboxId) {
      await adapter.stop(sandboxId);
      await repository.saveInstance({ ...instance, desired_state: "stopped", status: "stopped", stopped_at: new Date().toISOString() });
    }
    await repository.setBotStatus(bot.id, bot.owner_id, "stopped");
    return { status: "stopped" };
  }

  if (!sandboxId) {
    sandboxId = await provision({ bot, files, adapter, repository });
    await adapter.start(sandboxId);
  } else if (job.action === "restart") {
    await adapter.restart(sandboxId);
  } else {
    await adapter.start(sandboxId);
  }

  await repository.saveInstance({
    bot_id: bot.id,
    owner_id: bot.owner_id,
    provider: adapter.providerName,
    provider_instance_id: sandboxId,
    provider_process_id: instance?.provider_process_id || null,
    desired_state: "running",
    status: "online",
    started_at: new Date().toISOString(),
  });
  await repository.setBotStatus(bot.id, bot.owner_id, "running");
  return { status: "running", sandboxId };
}

export async function readBotLogs({ bot, instance, adapter, tail = 200 }) {
  validateSandboxAdapter(adapter);
  const sandboxId = instance?.provider_instance_id || instance?.provider_sandbox_id;
  if (!bot || !sandboxId) return "";
  const boundedTail = Math.max(1, Math.min(Number.isInteger(tail) ? tail : 200, 500));
  const output = await adapter.getLogs(sandboxId, { tail: boundedTail });
  return redactSecrets(output);
}
