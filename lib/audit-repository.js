"use strict";

const auditLog = require("./audit-log");

function normalizeLimit(value, fallback = 50, maximum = 100) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(Math.trunc(parsed), 1), maximum);
}

async function list(pool, limit = 50) {
  const safeLimit = normalizeLimit(limit);
  const result = await pool.query(
    "SELECT payload FROM ultron_audit ORDER BY sequence_id DESC LIMIT $1",
    [safeLimit]
  );
  return result.rows.map(row => row.payload);
}

async function verify(pool) {
  const result = await pool.query(
    "SELECT payload FROM ultron_audit ORDER BY sequence_id DESC"
  );
  const events = result.rows.map(row => row.payload);
  const integrity = auditLog.verifyAuditChain(events);
  return {
    ...integrity,
    totalEvents: events.length,
    source: "postgresql_authoritative",
    verifiedAt: new Date().toISOString()
  };
}

module.exports = { normalizeLimit, list, verify };
