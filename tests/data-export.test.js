"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const dataExport = require("../lib/data-export");

function fakePool({ failOn = "" } = {}) {
  const calls = [];
  let released = false;
  const client = {
    async query(sql) {
      calls.push(sql);
      if (failOn && sql.includes(failOn)) throw new Error("simulated database failure");
      if (sql === "SELECT payload FROM ultron_state WHERE id=1") {
        return { rows: [{ payload: {
          admin: { passwordHash: "must-not-export" },
          privacySettings: { dataExportEnabled: true },
          proactivity: { enabled: false },
          systemControl: { enabled: false },
          notifications: [{ id: "n1" }],
          codingProposals: [{ id: "proposal-1", digest: "safe-digest" }],
          tasks: [{ id: "duplicate-state-task" }]
        } }] };
      }
      const table = dataExport.TABLE_QUERIES.find(([, query]) => query === sql);
      return { rows: table ? [{ id: table[0] }] : [] };
    },
    release() { released = true; }
  };
  return { pool: { connect: async () => client }, calls, wasReleased: () => released };
}

test("PostgreSQL export uses one read-only repeatable-read snapshot and includes durable tables", async () => {
  const fake = fakePool();
  const exportedAt = new Date("2026-12-04T00:00:00.000Z");
  const result = await dataExport.createPostgresExport(fake.pool, {}, exportedAt);
  assert.equal(fake.calls[0], "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  assert.equal(fake.calls.at(-1), "COMMIT");
  assert.equal(fake.wasReleased(), true);
  assert.equal(result.format, "ultron-application-data-export");
  assert.equal(result.source, "postgresql_consistent_snapshot");
  assert.equal(result.restorable, false);
  assert.equal(result.exportedAt, exportedAt.toISOString());
  for (const [name] of dataExport.TABLE_QUERIES) {
    assert.equal(result.tables[name].length, 1);
    assert.equal(result.rowCounts[name], 1);
  }
  assert.equal(result.applicationSettings.privacySettings.dataExportEnabled, true);
  assert.deepEqual(result.applicationSettings.notifications, [{ id: "n1" }]);
  assert.deepEqual(result.applicationSettings.codingProposals, [{ id: "proposal-1", digest: "safe-digest" }]);
  assert.equal(Object.hasOwn(result.applicationSettings, "admin"), false);
  assert.equal(JSON.stringify(result).includes("must-not-export"), false);
});

test("PostgreSQL export excludes credentials, sessions, raw idempotency keys and private key material", async () => {
  const fake = fakePool();
  const result = await dataExport.createPostgresExport(fake.pool);
  const sql = dataExport.TABLE_QUERIES.map(([, query]) => query).join("\n").toLowerCase();
  for (const forbidden of ["encrypted_tokens", "ultron_sessions", "ultron_google_oauth_states", "ultron_device_pairing_challenges", "idempotency_key", "public_key_der", "passwordhash"]) {
    assert.equal(sql.includes(forbidden), false, forbidden + " must not be selected");
  }
  assert.ok(result.exclusions.some(item => item.includes("Google OAuth")));
  assert.ok(result.exclusions.some(item => item.includes("idempotency")));
});

test("PostgreSQL export rolls back and releases its client after a failed table read", async () => {
  const fake = fakePool({ failOn: "ultron_audit" });
  await assert.rejects(dataExport.createPostgresExport(fake.pool), /simulated database failure/);
  assert.ok(fake.calls.includes("ROLLBACK"));
  assert.equal(fake.calls.includes("COMMIT"), false);
  assert.equal(fake.wasReleased(), true);
});

test("local JSON export keeps the legacy data shape and excludes administrator credentials", () => {
  const result = dataExport.createLocalExport({
    admin: { passwordHash: "must-not-export" },
    approvals: [{ id: "a1" }],
    codingProposals: [{ id: "proposal-1" }],
    audit: [{ id: "e1" }],
    privacySettings: { dataExportEnabled: true }
  }, new Date("2026-12-04T00:00:00.000Z"));
  assert.equal(result.format, "ultron-backup");
  assert.equal(result.source, "local_json");
  assert.equal(result.restorable, false);
  assert.deepEqual(result.data.approvals, [{ id: "a1" }]);
  assert.deepEqual(result.data.codingProposals, [{ id: "proposal-1" }]);
  assert.equal(Object.hasOwn(result.data, "admin"), false);
  assert.equal(JSON.stringify(result).includes("must-not-export"), false);
});
