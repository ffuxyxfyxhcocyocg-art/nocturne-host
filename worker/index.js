import { randomUUID } from "node:crypto";
import { createSandboxProvider } from "./provider.js";

const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const WORKER_ID = process.env.NOCTURNE_WORKER_ID || `nocturne-worker-${randomUUID()}`;
const HEARTBEAT_MS = 30_000;

function requiredConfigPresent() {
  return Boolean(SUPABASE_URL && SERVICE_ROLE_KEY);
}

async function rpc(name, args) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      apikey: SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(args)
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    throw new Error(`Supabase RPC ${name} failed (${response.status}): ${detail}`);
  }
  return response.status === 204 ? null : response.json();
}

async function main() {
  if (!requiredConfigPresent()) {
    console.error("[NOCTURNE WORKER] Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY. Exiting.");
    process.exitCode = 1;
    return;
  }

  const provider = createSandboxProvider();
  const status = provider.configured ? "online" : "degraded";

  const heartbeat = async () => {
    try {
      await rpc("nocturne_heartbeat_worker", {
        p_worker_id: WORKER_ID,
        p_status: status,
        p_capabilities: {
          queue: true,
          sandboxProvider: provider.name,
          canExecuteBots: Boolean(provider.configured)
        }
      });
      console.log(`[NOCTURNE WORKER] heartbeat ok; status=${status}; provider=${provider.name}`);
    } catch (error) {
      console.error("[NOCTURNE WORKER] heartbeat failed:", error.message);
    }
  };

  await heartbeat();
  const interval = setInterval(heartbeat, HEARTBEAT_MS);
  const shutdown = async () => {
    clearInterval(interval);
    try {
      await rpc("nocturne_heartbeat_worker", {
        p_worker_id: WORKER_ID,
        p_status: "offline",
        p_capabilities: { queue: false, canExecuteBots: false }
      });
    } catch (error) {
      console.error("[NOCTURNE WORKER] shutdown heartbeat failed:", error.message);
    }
    process.exit(0);
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);

  // Fail closed: do not claim commands until a real isolated sandbox provider
  // is installed and its safety contract has been reviewed and tested.
  if (!provider.configured) {
    console.warn("[NOCTURNE WORKER] No sandbox provider configured. Queue polling is disabled; no bots will be started.");
  }
}

main().catch(error => {
  console.error("[NOCTURNE WORKER] fatal:", error);
  process.exitCode = 1;
});
