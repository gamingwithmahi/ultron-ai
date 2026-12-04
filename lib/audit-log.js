"use strict";

const crypto = require("node:crypto");

const AUDIT_METADATA_FIELDS = Object.freeze([
  "approvalId", "actorId", "actorSessionHash", "capabilityId",
  "actionType", "risk", "decision", "outcome", "requestDigest", "actionDigest"
]);

function canonicalEvent(event) {
  const canonical = {
    id: event.id,
    event: event.event,
    detail: event.detail,
    at: event.at,
    previousHash: event.previousHash || null,
    version: event.version
  };
  // Optional metadata is added only when present, preserving hashes for legacy v1 events.
  for (const field of AUDIT_METADATA_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(event, field)) canonical[field] = event[field];
  }
  return JSON.stringify(canonical);
}

function safeAuditMetadata(event) {
  const metadata = {};
  for (const field of AUDIT_METADATA_FIELDS) {
    const value = event && event[field];
    if (value === undefined || value === null || value === "") continue;
    if (["actorSessionHash", "requestDigest", "actionDigest"].includes(field)) {
      if (typeof value === "string" && /^[a-f0-9]{64}$/.test(value)) metadata[field] = value;
      continue;
    }
    if (typeof value !== "string" || value.length > 128 || value.includes(String.fromCharCode(10)) || value.includes(String.fromCharCode(13)) || value.includes(String.fromCharCode(0))) continue;
    metadata[field] = value;
  }
  return metadata;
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
  Object.assign(record, safeAuditMetadata(event));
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
