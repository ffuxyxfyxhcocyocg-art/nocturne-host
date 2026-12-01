import test from "node:test";
import assert from "node:assert/strict";
import {
  validateSandboxAdapter,
  validateBotRuntime,
  redactSecrets,
} from "./provider-contract.mjs";

const completeAdapter = () => Object.fromEntries(
  ["create", "start", "stop", "restart", "getLogs", "destroy"]
    .map((name) => [name, async () => ({ ok: true })])
);

test("refuses a missing provider", () => {
  assert.throws(() => validateSandboxAdapter(null), /not configured/i);
});

test("refuses an adapter without every lifecycle method", () => {
  assert.throws(() => validateSandboxAdapter({}), /missing method/i);
});

test("refuses adapters without explicit isolation attestations", () => {
  assert.throws(() => validateSandboxAdapter(completeAdapter()), /per-bot isolation/i);
});

test("accepts only adapters with isolation and network policy attestations", () => {
  const adapter = Object.assign(completeAdapter(), {
    isolationVerified: true,
    networkPolicyVerified: true,
    providerName: "test-provider",
  });
  assert.equal(validateSandboxAdapter(adapter), adapter);
});

test("allows only the supported runtimes", () => {
  assert.equal(validateBotRuntime("node"), "node");
  assert.equal(validateBotRuntime("python"), "python");
  assert.throws(() => validateBotRuntime("bash"), /unsupported/i);
});

test("refuses adapters without a provider identity", () => {
  const adapter = Object.assign(completeAdapter(), { isolationVerified: true, networkPolicyVerified: true });
  assert.throws(() => validateSandboxAdapter(adapter), /providerName/i);
});

test("redacts credentials from logs", () => {
  const output = redactSecrets("token=abc authorization: BearerXYZ nct_live_ABC123");
  assert.doesNotMatch(output, /abc|BearerXYZ|nct_live_ABC123/);
  assert.match(output, /REDACTED/);
});
