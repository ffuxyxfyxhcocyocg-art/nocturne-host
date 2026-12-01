import test from "node:test";
import assert from "node:assert/strict";
import { executeBotAction, readBotLogs } from "./lifecycle.mjs";

function fixture() {
  const calls = [];
  const adapter = {
    providerName: "fake-test",
    isolationVerified: true,
    networkPolicyVerified: true,
    async create(input) { calls.push(["create", input]); return { sandboxId: "sandbox-demo-1" }; },
    async start(id) { calls.push(["start", id]); },
    async stop(id) { calls.push(["stop", id]); },
    async restart(id) { calls.push(["restart", id]); },
    async getLogs(id, options) { calls.push(["logs", id, options]); return "ready token=secret-value nct_live_example"; },
    async destroy(id) { calls.push(["destroy", id]); },
  };
  const repository = {
    async saveInstance(instance) { calls.push(["saveInstance", instance]); },
    async setBotStatus(id, ownerId, status) { calls.push(["setBotStatus", id, ownerId, status]); },
  };
  const bot = { id: "bot-1", owner_id: "owner-1", name: "demo", runtime: "node", entrypoint: "index.js" };
  const job = { bot_id: "bot-1", owner_id: "owner-1", action: "start" };
  return { calls, adapter, repository, bot, job };
}

test("uploads files into a fresh isolated sandbox before starting", async () => {
  const f = fixture();
  const result = await executeBotAction({
    ...f,
    files: { "index.js": "console.log('hello')" },
    instance: null,
  });
  assert.equal(result.status, "running");
  assert.deepEqual(f.calls[0][0], "create");
  assert.deepEqual(f.calls[0][1].files, { "index.js": "console.log('hello')" });
  assert.equal(f.calls[0][1].bot.runtime, "node");
  assert.ok(f.calls.some(([name]) => name === "start"));
  assert.ok(f.calls.some(([name, , , status]) => name === "setBotStatus" && status === "running"));
});

test("starts an existing stopped sandbox", async () => {
  const f = fixture();
  await executeBotAction({
    ...f,
    job: { ...f.job, action: "start" },
    files: {},
    instance: { bot_id: f.bot.id, owner_id: f.bot.owner_id, provider_instance_id: "existing-1", state: "stopped" },
  });
  assert.ok(f.calls.some(([name, id]) => name === "start" && id === "existing-1"));
  assert.equal(f.calls.some(([name]) => name === "create"), false);
});

test("restarts an existing sandbox", async () => {
  const f = fixture();
  await executeBotAction({
    ...f,
    job: { ...f.job, action: "restart" },
    files: {},
    instance: { bot_id: f.bot.id, owner_id: f.bot.owner_id, provider_instance_id: "existing-1", state: "running" },
  });
  assert.ok(f.calls.some(([name, id]) => name === "restart" && id === "existing-1"));
});

test("stops an existing sandbox", async () => {
  const f = fixture();
  const result = await executeBotAction({
    ...f,
    job: { ...f.job, action: "stop" },
    files: {},
    instance: { bot_id: f.bot.id, owner_id: f.bot.owner_id, provider_instance_id: "existing-1", state: "running" },
  });
  assert.equal(result.status, "stopped");
  assert.ok(f.calls.some(([name, id]) => name === "stop" && id === "existing-1"));
});

test("reads bounded logs and redacts credentials", async () => {
  const f = fixture();
  const logs = await readBotLogs({
    bot: f.bot,
    instance: { provider_instance_id: "existing-1" },
    adapter: f.adapter,
    tail: 9999,
  });
  assert.match(logs, /REDACTED/);
  assert.doesNotMatch(logs, /secret-value|nct_live_example/);
  assert.ok(f.calls.some(([name, , options]) => name === "logs" && options.tail === 500));
});

test("rejects path traversal and ownership mismatch", async () => {
  const f = fixture();
  await assert.rejects(
    executeBotAction({ ...f, files: { "../escape.js": "bad" }, instance: null }),
    /unsafe/i,
  );
  await assert.rejects(
    executeBotAction({
      ...f,
      job: { ...f.job, owner_id: "other-owner" },
      files: {},
      instance: null,
    }),
    /ownership/i,
  );
});
