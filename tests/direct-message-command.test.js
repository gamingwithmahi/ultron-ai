"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const direct = require("../lib/direct-message-command");

function harness(overrides = {}) {
  const calls = [];
  const repository = {
    createApproval: async (_pool, item, idempotency) => { calls.push({ type: "create", item, idempotency }); return { ok: true, value: item }; },
    reviewApproval: async (_pool, input) => { calls.push({ type: "review", input }); return { ok: true }; }
  };
  const executor = async input => { calls.push({ type: "execute", input }); return { ok: true, status: 200, outcome: "succeeded", providerMessageId: "provider-id" }; };
  return {
    calls, repository, executor,
    pool: { connect: async () => ({ query: async () => ({ rowCount: 1, rows: [] }), release() {} }) },
    ...overrides
  };
}

test("direct Gmail command authorizes and sends without a separate Approval Center decision", async () => {
  const h = harness();
  const result = await direct.sendDirectOperatorMessage({
    pool: h.pool, repository: h.repository, executor: h.executor,
    input: { operatorCommand: "send_now", channel: "gmail", to: "person@example.com", subject: "Hello", body: "Exact message" },
    idempotencyKey: "gmail-send-0001", operatorId: "operator", sessionId: "session-alpha",
    getGmailAccessToken: async () => "token"
  });
  assert.equal(result.ok, true);
  assert.equal(result.authorizationMode, "explicit_operator_command");
  assert.equal(h.calls[0].type, "create");
  assert.equal(h.calls[0].item.approvalRequired, false);
  assert.equal(h.calls[0].item.authorizationMode, "explicit_operator_command");
  assert.equal(h.calls[1].type, "review");
  assert.equal(h.calls[1].input.decision, "approved");
  assert.equal(h.calls[2].type, "execute");
});

test("direct message command requires explicit send-now intent and an idempotency key", async () => {
  const h = harness();
  const base = { pool: h.pool, repository: h.repository, executor: h.executor, operatorId: "operator", sessionId: "session-alpha" };
  const noIntent = await direct.sendDirectOperatorMessage({ ...base, input: { channel: "gmail", to: "person@example.com", subject: "Hello", body: "Text" }, idempotencyKey: "gmail-send-0002" });
  assert.equal(noIntent.code, "EXPLICIT_SEND_COMMAND_REQUIRED");
  const noKey = await direct.sendDirectOperatorMessage({ ...base, input: { operatorCommand: "send_now", channel: "gmail", to: "person@example.com", subject: "Hello", body: "Text" } });
  assert.equal(noKey.code, "IDEMPOTENCY_KEY_REQUIRED");
  assert.equal(h.calls.length, 0);
});

test("duplicate direct-send idempotency key is rejected without a second provider call", async () => {
  const h = harness({ repository: {
    createApproval: async () => ({ ok: true, replayed: true, value: { id: "existing" } }),
    reviewApproval: async () => { throw new Error("must not review replay"); }
  } });
  const result = await direct.sendDirectOperatorMessage({
    pool: h.pool, repository: h.repository, executor: h.executor,
    input: { operatorCommand: "send_now", channel: "gmail", to: "person@example.com", subject: "Hello", body: "Exact message" },
    idempotencyKey: "gmail-send-0003", operatorId: "operator", sessionId: "session-alpha"
  });
  assert.equal(result.code, "DUPLICATE_SEND_COMMAND_BLOCKED");
  assert.equal(h.calls.length, 0);
});

test("direct WhatsApp command validates the exact recipient and message", async () => {
  const h = harness();
  const result = await direct.sendDirectOperatorMessage({
    pool: h.pool, repository: h.repository, executor: h.executor,
    input: { operatorCommand: "send_now", channel: "whatsapp", to: "+8801712345678", body: "Hello" },
    idempotencyKey: "whatsapp-send-01", operatorId: "operator", sessionId: "session-alpha"
  });
  assert.equal(result.code, "WHATSAPP_MESSAGE_INVALID");
  assert.equal(h.calls.length, 0);
});

test("direct sender refuses to run without durable PostgreSQL storage", async () => {
  const result = await direct.sendDirectOperatorMessage({
    pool: {}, input: { operatorCommand: "send_now", channel: "gmail", to: "person@example.com", subject: "Hello", body: "Text" },
    idempotencyKey: "gmail-send-0004", operatorId: "operator", sessionId: "session-alpha"
  });
  assert.equal(result.code, "DURABLE_MESSAGE_STORE_REQUIRED");
});
