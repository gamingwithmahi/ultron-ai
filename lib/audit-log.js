"use strict";

const crypto = require("node:crypto");

function canonicalEvent(event) {
  return JSON.stringify({
    id: event.id,
    event: event.event,
    detail: event.detail,
    at: event.at,
    previousHash: event.previousHash || null,
    version: event.version
  });
}

function createAuditEvent(event, previousHash = null) {
  const record = {
    id: event.id || crypto.randomUUID(),
    event: String(event.event || "unknown").slice(0, 100),
    detail: String(event.detail || "").slice(0, 240),
    at: event.at || new Date().toISOString(),
    version: 1,
    previousHash: previousHash || null
  };
  record.hash = crypto.createHash("sha256").update(canonicalEvent(record)).digest("hex");
  return record;
}

function verifyAuditChain(events) {
  const records = Array.isArray(events) ? [...events].reverse() : [];
  let checked = 0;
  let legacyEvents = 0;
  let previousSealedHash = null;
  let previousWasSealed = false;
  const failures = [];

  for (const record of records) {
    if (!record || record.version !== 1 || typeof record.hash !== "string") {
      legacyEvents += 1;
      previousWasSealed = false;
      previousSealedHash = null;
      continue;
    }

    const expected = crypto.createHash("sha256").update(canonicalEvent(record)).digest("hex");
    if (record.hash !== expected) failures.push({ id: record.id || null, reason: "hash_mismatch" });
    if (previousWasSealed && record.previousHash !== previousSealedHash) {
      failures.push({ id: record.id || null, reason: "chain_link_mismatch" });
    }
    checked += 1;
    previousSealedHash = record.hash;
    previousWasSealed = true;
  }

  return {
    ok: failures.length === 0,
    checked,
    legacyEvents,
    failures: failures.slice(0, 20)
  };
}

module.exports = { createAuditEvent, verifyAuditChain };
