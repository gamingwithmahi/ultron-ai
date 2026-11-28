"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createAuditEvent, verifyAuditChain } = require("../lib/audit-log");

test("audit records are hash chained and verify in newest-first storage order", () => {
  const first = createAuditEvent({ id: "a", event: "login", detail: "Signed in", at: "2026-11-29T00:00:00.000Z" });
  const second = createAuditEvent({ id: "b", event: "approval.created", detail: "Review requested", at: "2026-11-29T00:01:00.000Z" }, first.hash);
  assert.equal(second.previousHash, first.hash);
  assert.deepEqual(verifyAuditChain([second, first]), { ok: true, checked: 2, legacyEvents: 0, failures: [] });
});

test("audit verification detects content tampering", () => {
  const first = createAuditEvent({ id: "a", event: "login", detail: "Signed in", at: "2026-11-29T00:00:00.000Z" });
  const second = createAuditEvent({ id: "b", event: "approval.created", detail: "Review requested", at: "2026-11-29T00:01:00.000Z" }, first.hash);
  second.detail = "Altered after recording";
  const result = verifyAuditChain([second, first]);
  assert.equal(result.ok, false);
  assert.ok(result.failures.some(item => item.id === "b" && item.reason === "hash_mismatch"));
});

test("audit verification detects broken links and tolerates legacy records", () => {
  const first = createAuditEvent({ id: "a", event: "login", detail: "Signed in" });
  const second = createAuditEvent({ id: "b", event: "logout", detail: "Signed out" }, "incorrect-parent");
  const result = verifyAuditChain([second, first, { id: "legacy", event: "old.event" }]);
  assert.equal(result.ok, false);
  assert.equal(result.legacyEvents, 1);
  assert.ok(result.failures.some(item => item.reason === "chain_link_mismatch"));
});
