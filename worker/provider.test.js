import test from "node:test";
import assert from "node:assert/strict";
import { createSandboxProvider } from "./provider.js";

test("default sandbox provider fails closed", async () => {
  const provider = createSandboxProvider();
  assert.equal(provider.configured, false);
  assert.equal(provider.name, "unconfigured");
  await assert.rejects(
    () => provider.startBot({ bot: {}, artifact: {}, env: {} }),
    /Sandbox provider is not configured/
  );
  await assert.rejects(
    () => provider.stopBot({ instanceId: "x" }),
    /Sandbox provider is not configured/
  );
  assert.deepEqual(await provider.getBotStatus({ instanceId: "x" }), { running: false });
});
