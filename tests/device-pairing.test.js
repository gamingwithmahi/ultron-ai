"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const pairing = require("../lib/device-pairing");
function signedProof(challenge, deviceId) {
  const pair = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const publicKeyDer = pair.publicKey.export({ format: "der", type: "spki" }).toString("base64url");
  const signature = crypto.sign("sha256", pairing.buildPairingMessage(challenge, deviceId), pair.privateKey).toString("base64url");
  return { publicKeyDer, signature };
}
test("creates high-entropy short-lived one-time challenges and stores only a hash", () => {
  const result = pairing.createPairingChallenge({ nowMs: 1_800_000_000_000 });
  assert.equal(result.ok, true);
  assert.equal(Buffer.from(result.challenge, "base64url").length, 32);
  assert.equal(result.challengeHash, crypto.createHash("sha256").update(result.challenge).digest("hex"));
  assert.notEqual(result.challengeHash, result.challenge);
  assert.equal(result.expiresAt - result.createdAt, 120_000);
  assert.equal(result.oneTime, true);
});
test("rejects unsafe challenge lifetime and timestamps", () => {
  assert.equal(pairing.createPairingChallenge({ ttlMs: 10_000 }).ok, false);
  assert.equal(pairing.createPairingChallenge({ ttlMs: 600_000 }).ok, false);
  assert.equal(pairing.createPairingChallenge({ nowMs: NaN }).ok, false);
});
test("verifies a proof signed by a P-256 device key", () => {
  const nowMs = 1_800_000_000_000, created = pairing.createPairingChallenge({ nowMs }), deviceId = crypto.randomUUID(), proof = signedProof(created.challenge, deviceId);
  const result = pairing.verifyPairingProof({ challenge: created.challenge, deviceId, ...proof, expiresAt: created.expiresAt, nowMs: nowMs + 1_000 });
  assert.equal(result.ok, true);
  assert.equal(result.deviceId, deviceId);
  assert.match(result.publicKeyFingerprint, /^[a-f0-9]{64}$/);
});
test("rejects wrong device, expired challenges and tampered signatures", () => {
  const nowMs = 1_800_000_000_000, created = pairing.createPairingChallenge({ nowMs }), deviceId = crypto.randomUUID(), proof = signedProof(created.challenge, deviceId);
  assert.equal(pairing.verifyPairingProof({ challenge: created.challenge, deviceId: crypto.randomUUID(), ...proof, expiresAt: created.expiresAt, nowMs }).ok, false);
  assert.equal(pairing.verifyPairingProof({ challenge: created.challenge, deviceId, ...proof, expiresAt: created.expiresAt, nowMs: created.expiresAt }).reason, "pairing_challenge_expired");
  assert.equal(pairing.verifyPairingProof({ challenge: created.challenge, deviceId, ...proof, expiresAt: created.expiresAt, nowMs: nowMs + 1, signature: "AAAA" }).reason, "pairing_signature_invalid");
});
test("rejects malformed IDs, keys, and oversized proof payloads", () => {
  const nowMs = 1_800_000_000_000, created = pairing.createPairingChallenge({ nowMs });
  assert.equal(pairing.buildPairingMessage(created.challenge, "not-a-uuid"), null);
  assert.equal(pairing.hashChallenge("short"), null);
  assert.equal(pairing.verifyPairingProof({ challenge: created.challenge, deviceId: crypto.randomUUID(), publicKeyDer: "A".repeat(1100), signature: "AAAA", expiresAt: created.expiresAt, nowMs }).reason, "invalid_pairing_proof");
});
