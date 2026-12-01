/**
 * Trusted sandbox-provider contract.
 *
 * Implementations are server-side only. They must provision one disposable
 * sandbox per bot and enforce isolation at the provider boundary.
 * This module deliberately does not execute uploaded code.
 */
export const REQUIRED_LIMITS = Object.freeze({
  cpu: "provider-enforced CPU quota",
  memory: "provider-enforced memory ceiling",
  pids: "provider-enforced process-count ceiling",
  disk: "provider-enforced writable-disk ceiling",
  timeout: "provider-enforced execution timeout",
  network: "deny private, loopback, link-local and metadata destinations by default",
});

const REQUIRED_METHODS = ["create", "start", "stop", "restart", "getLogs", "destroy"];

export function validateSandboxAdapter(adapter) {
  if (!adapter || typeof adapter !== "object") {
    throw new TypeError("Sandbox adapter is not configured.");
  }
  for (const method of REQUIRED_METHODS) {
    if (typeof adapter[method] !== "function") {
      throw new TypeError(`Sandbox adapter is missing method: ${method}`);
    }
  }
  if (adapter.isolationVerified !== true) {
    throw new Error("Sandbox adapter has not attested to per-bot isolation.");
  }
  if (adapter.networkPolicyVerified !== true) {
    throw new Error("Sandbox adapter has not attested to network egress controls.");
  }
  if (typeof adapter.providerName !== "string" || !/^[a-z0-9_-]{1,32}$/i.test(adapter.providerName)) {
    throw new Error("Sandbox adapter must provide a valid providerName (1-32 characters).");
  }
  return adapter;
}

export function validateBotRuntime(runtime) {
  if (runtime !== "node" && runtime !== "python") {
    throw new TypeError("Unsupported bot runtime. Only node and python are allowed.");
  }
  return runtime;
}

export function redactSecrets(value) {
  return String(value ?? "")
    .replace(/(authorization\s*[:=]\s*)(?:bearer\s+)?[^\s,;]+/gi, "$1[REDACTED]")
    .replace(/(token|password|secret|api[_-]?key)\s*[:=]\s*[^\s,;]+/gi, "$1=[REDACTED]")
    .replace(/nct_live_[A-Za-z0-9_-]+/g, "[NOCTURNE_KEY_REDACTED]")
    .slice(0, 16_000);
}

export const SANDBOX_REQUIRED_LIMITS = REQUIRED_LIMITS;
