import test from "node:test";
import assert from "node:assert/strict";
import { processOneJob } from "./worker.mjs";

test("claims, provisions, starts, and completes one job", async () => {
  const calls = [];
  const job = { id: "job-1", bot_id: "bot-1", owner_id: "owner-1", action: "start", attempts: 1, max_attempts: 3 };
  const bot = { id: "bot-1", owner_id: "owner-1", name: "demo", runtime: "node", entrypoint: "index.js" };
  const repository = {
    async claimJob() { calls.push("claim"); return job; },
    async renewLease() { return true; },
    async getBot() { return bot; },
    async getFiles() { return { "index.js": "console.log('ok')" }; },
    async getInstance() { return null; },
    async saveInstance(value) { calls.push(["instance", value.state]); },
    async setBotStatus(_id, _owner, status) { calls.push(["bot", status]); },
    async finishJob() { calls.push("complete"); },
    async failJob(_job, _worker, error) { throw error; },
    async heartbeat() { calls.push("heartbeat"); },
  };
  const adapter = {
    providerName: "fake-test",
    isolationVerified: true,
    networkPolicyVerified: true,
    async create({ files }) { calls.push(["upload", Object.keys(files)]); return { sandboxId: "sb-1" }; },
    async start() { calls.push("start"); },
    async stop() {},
    async restart() {},
    async getLogs() { return ""; },
    async destroy() {},
  };
  assert.equal(await processOneJob({ repository, adapter, workerId: "worker-test-01" }), true);
  assert.deepEqual(calls[0], "claim");
  assert.ok(calls.some((call) => Array.isArray(call) && call[0] === "upload"));
  assert.ok(calls.includes("start"));
  assert.ok(calls.includes("complete"));
});

test("returns false when the queue is empty", async () => {
  const repository = { async claimJob() { return null; } };
  assert.equal(await processOneJob({ repository, adapter: {}, workerId: "worker-test-01" }), false);
});

test("does not report completion when the worker no longer owns the job", async () => {
  const job = { id: "job-2", bot_id: "bot-2", owner_id: "owner-2", action: "start", attempts: 1, max_attempts: 3 };
  const bot = { id: "bot-2", owner_id: "owner-2", name: "demo", runtime: "node", entrypoint: "index.js" };
  const repository = {
    async claimJob() { return job; },
    async renewLease() { return true; },
    async getBot() { return bot; },
    async getFiles() { return {}; },
    async getInstance() { return null; },
    async saveInstance() {},
    async setBotStatus() {},
    async finishJob() { throw new Error("lease expired"); },
    async failJob(_job, _worker, error) { assert.match(error.message, /lease expired/i); },
    async heartbeat() {},
  };
  const adapter = {
    providerName: "fake-test",
    isolationVerified: true,
    networkPolicyVerified: true,
    async create() { return { sandboxId: "sb-2" }; },
    async start() {}, async stop() {}, async restart() {}, async getLogs() { return ""; }, async destroy() {},
  };
  assert.equal(await processOneJob({ repository, adapter, workerId: "worker-test-02" }), true);
});
