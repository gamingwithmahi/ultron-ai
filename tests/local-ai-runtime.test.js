"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createLocalAiRuntime } = require("../lib/local-ai-runtime");
const { assertLocalHttpUrl } = require("../lib/offline-policy");

test("offline policy rejects public endpoints and embedded credentials", () => {
  assert.throws(() => assertLocalHttpUrl("https://example.com"), /loopback/);
  assert.throws(() => assertLocalHttpUrl("http://user:pass@127.0.0.1:11434"), /Credentials/);
  assert.throws(() => assertLocalHttpUrl("file:///tmp/model"), /HTTP/);
});
test("local runtime sends bounded non-streaming chat requests", async () => {
  let seen;
  const runtime = createLocalAiRuntime({
    baseUrl: "http://127.0.0.1:11434", model: "test-model",
    fetchImpl: async (url, init) => {
      seen = { url: String(url), body: JSON.parse(init.body) };
      return { ok: true, json: async () => ({ done: true, message: { content: "Hello from local AI" } }) };
    }
  });
  const result = await runtime.chat([{ role: "user", content: "Hello" }]);
  assert.equal(result.text, "Hello from local AI");
  assert.equal(result.provider, "ollama-local");
  assert.equal(seen.url, "http://127.0.0.1:11434/api/chat");
  assert.equal(seen.body.stream, false);
  assert.equal(seen.body.model, "test-model");
});
test("local runtime rejects invalid messages and missing models", async () => {
  assert.throws(() => createLocalAiRuntime({ model: "" }), /required/);
  const runtime = createLocalAiRuntime({ baseUrl: "http://127.0.0.1:11434", model: "test", fetchImpl: async () => ({ ok: true, json: async () => ({}) }) });
  await assert.rejects(runtime.chat([{ role: "tool", content: "not allowed" }]), /Invalid chat message/);
});
test("local health reports installed model without exposing secrets", async () => {
  const runtime = createLocalAiRuntime({
    baseUrl: "http://localhost:11434", model: "qwen2.5:3b",
    fetchImpl: async () => ({ ok: true, json: async () => ({ models: [{ name: "qwen2.5:3b" }] }) })
  });
  assert.deepEqual(await runtime.health(), { ok: true, model: "qwen2.5:3b", installed: true, models: ["qwen2.5:3b"] });
});
