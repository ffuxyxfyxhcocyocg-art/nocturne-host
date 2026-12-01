/**
 * NOCTURNE sandbox provider contract.
 *
 * A provider implementation must create one isolated sandbox per bot and expose:
 *   startBot({ bot, artifact, env, onLog, onGatewayReady }) -> { instanceId, processId }
 *   stopBot({ instanceId, processId })
 *   getBotStatus({ instanceId, processId }) -> { running, cpuPercent?, memoryBytes? }
 *
 * Never implement user-code execution in this worker process. The provider owns
 * extraction, zip-slip/symlink checks, resource limits, network policy and process
 * isolation. This default adapter deliberately refuses all execution.
 */
export function createSandboxProvider() {
  return {
    name: "unconfigured",
    configured: false,
    async startBot() {
      throw new Error("Sandbox provider is not configured; bot execution is disabled.");
    },
    async stopBot() {
      throw new Error("Sandbox provider is not configured; bot execution is disabled.");
    },
    async getBotStatus() {
      return { running: false };
    }
  };
}
