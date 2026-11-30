"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { appendAuditProjection } = require("../lib/db-migrations");
const auditLog = require("../lib/audit-log");

test("audit projection serializes writers and re-chains stale instance events against database head", async () => {
  const head = auditLog.createAuditEvent({ id: "db-head", event: "login", detail: "database head", at: "2026-11-30T12:00:00.000Z" });
  const stale = auditLog.createAuditEvent({ id: "instance-event", event: "privacy.updated", detail: "stale local chain", at: "2026-11-30T12:01:00.000Z" }, "wrong-local-parent");
  const calls = [];
  const client = { query: async (sql, params) => {
    calls.push({ sql, params });
    if (sql.includes("SELECT payload FROM ultron_audit")) return { rowCount: 1, rows: [{ payload: head }] };
    if (sql.includes("INSERT INTO ultron_audit")) {
      const record = JSON.parse(params[1]);
      assert.equal(record.previousHash, head.hash);
      assert.equal(record.hash, auditLog.createAuditEvent({ id: stale.id, event: stale.event, detail: stale.detail, at: stale.at }, head.hash).hash);
      return { rowCount: 1, rows: [{ id: record.id }] };
    }
    return { rowCount: 1, rows: [] };
  }};
  await appendAuditProjection(client, [stale]);
  assert.ok(calls.findIndex(x => x.sql.includes("pg_advisory_xact_lock")) < calls.findIndex(x => x.sql.includes("SELECT payload FROM ultron_audit")));
  assert.ok(calls.some(x => x.sql.includes("ON CONFLICT (id) DO NOTHING RETURNING id")));
});

test("audit projection does not query or mutate when there are no pending events", async () => {
  let called = false;
  await appendAuditProjection({ query: async () => { called = true; } }, []);
  assert.equal(called, false);
});
