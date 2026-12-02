"use strict";
const crypto = require("node:crypto");
const CHALLENGE_BYTES = 32;
const MIN_TTL_MS = 30_000;
const DEFAULT_TTL_MS = 120_000;
const MAX_TTL_MS = 300_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BASE64URL = /^[A-Za-z0-9_-]+$/;
function validChallenge(value) { return typeof value === "string" && value.length === 43 && BASE64URL.test(value); }
function validDeviceId(value) { return typeof value === "string" && UUID.test(value); }
function decodeCanonicalBase64Url(value, maxLength) {
  if (typeof value !== "string" || !value.length || value.length > maxLength || !BASE64URL.test(value)) return null;
  const decoded = Buffer.from(value, "base64url");
  return decoded.length && decoded.toString("base64url") === value ? decoded : null;
}
function hashChallenge(challenge) {
  if (!validChallenge(challenge)) return null;
  return crypto.createHash("sha256").update(challenge, "utf8").digest("hex");
}
function createPairingChallenge({ nowMs = Date.now(), ttlMs = DEFAULT_TTL_MS } = {}) {
  if (!Number.isSafeInteger(nowMs) || nowMs <= 0) return { ok: false, error: "Invalid pairing timestamp." };
  if (!Number.isSafeInteger(ttlMs) || ttlMs < MIN_TTL_MS || ttlMs > MAX_TTL_MS) return { ok: false, error: "Pairing expiry must be between 30 seconds and 5 minutes." };
  const challenge = crypto.randomBytes(CHALLENGE_BYTES).toString("base64url");
  return { ok: true, challenge, challengeHash: hashChallenge(challenge), createdAt: nowMs, expiresAt: nowMs + ttlMs, oneTime: true };
}
function buildPairingMessage(challenge, deviceId) {
  if (!validChallenge(challenge) || !validDeviceId(deviceId)) return null;
  return Buffer.from("ULTRON_DEVICE_PAIR_V1\n" + challenge + "\n" + deviceId, "utf8");
}
function verifyPairingProof({ challenge, deviceId, publicKeyDer, signature, expiresAt, nowMs = Date.now() } = {}) {
  const message = buildPairingMessage(challenge, deviceId);
  if (!message) return { ok: false, reason: "invalid_pairing_identity" };
  if (!Number.isSafeInteger(nowMs) || !Number.isSafeInteger(expiresAt) || expiresAt <= nowMs || expiresAt - nowMs > MAX_TTL_MS) return { ok: false, reason: "pairing_challenge_expired" };
  const der = decodeCanonicalBase64Url(publicKeyDer, 1024);
  const signed = decodeCanonicalBase64Url(signature, 512);
  if (!der || !signed) return { ok: false, reason: "invalid_pairing_proof" };
  try {
    const key = crypto.createPublicKey({ key: der, format: "der", type: "spki" });
    if (key.type !== "public" || key.asymmetricKeyType !== "ec" || key.asymmetricKeyDetails?.namedCurve !== "prime256v1") return { ok: false, reason: "unsupported_device_key" };
    if (!crypto.verify("sha256", message, key, signed)) return { ok: false, reason: "pairing_signature_invalid" };
    return { ok: true, deviceId, publicKeyFingerprint: crypto.createHash("sha256").update(der).digest("hex") };
  } catch { return { ok: false, reason: "invalid_pairing_proof" }; }
}
module.exports = { CHALLENGE_BYTES, MIN_TTL_MS, DEFAULT_TTL_MS, MAX_TTL_MS, hashChallenge, createPairingChallenge, buildPairingMessage, verifyPairingProof };
