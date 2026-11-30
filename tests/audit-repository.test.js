"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const repository = require("../lib/audit-repository");
const auditLog = require("../lib/audit-log");

test("audit listing reads from the authoritative sequence rather than timestamps", async () => {
  let captured;
  const pool = { query: async (sql, params) => {
    captured = { sql, params };
    return { rows: [{ payload: { id: "new", event: "login" } }] };
  }};
  const events = await repository.list(pool, "500");
  assert.deepEqual(events, [{ id: "new", event: "login" }]);
  assert.match(captured.sql, /ORDER BY sequence_id DESC LIMIT \$1/);
  assert.deepEqual(captured.params, [100]);
});

test("audit verification checks the complete database stream and reports its source", async () => {
  const first = auditLog.createAuditEvent({ id: "first", event: "login", detail: "one", at: "2026-11-30T10:00:00.000Z" });
  const second = auditLog.createAuditEvent({ id: "second", event: "logout", detail: "two", at: "2026-11-30T10:01:00.000Z" }, first.hash);
  let queryText = "";
  const pool = { query: async sql => {
    queryText = sql;
    return { rows: [{ payload: second }, { payload: first }] };
  }};
  const result = await repository.verify(pool);
  assert.match(queryText, /ORDER BY sequence_id DESC/);
  assert.equal(result.ok, true);
  assert.equal(result.checked, 2);
  assert.equal(result.totalEvents, 2);
  assert.equal(result.source, "postgresql_authoritative");
});

test("audit verification surfaces a tampered record from the database", async () => {
  const first = auditLog.createAuditEvent({ id: "first", event: "login", detail: "one" });
  const tampered = { ...auditLog.createAuditEvent({ id: "second", event: "logout", detail: "two" }, first.hash), detail: "altered" };
  const pool = { query: async () => ({ rows: [{ payload: tampered }, { payload: first }] }) };
  const result = await repository.verify(pool);
  assert.equal(result.ok, false);
  assert.ok(result.failures.some(item => item.reason === "hash_mismatch"));
});

test("audit listing clamps invalid and excessive limits", () => {
  assert.equal(repository.normalizeLimit("not-a-number"), 50);
  assert.equal(repository.normalizeLimit(0), 1);
  assert.equal(repository.normalizeLimit(1000), 100);
});
