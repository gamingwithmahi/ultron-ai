"use strict";

const crypto = require("node:crypto");

const MAX_BODY_BYTES = 1024 * 1024;
const SIGNATURE_PATTERN = /^sha256=[a-f0-9]{64}$/i;

function safeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string") return false;
  const a = Buffer.from(left, "utf8");
  const b = Buffer.from(right, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function verifyChallenge({ mode, token, challenge, expectedToken }) {
  if (mode !== "subscribe" || !expectedToken || !token || !challenge) return null;
  if (typeof challenge !== "string" || challenge.length > 512) return null;
  return safeEqual(token, expectedToken) ? challenge : null;
}

function verifySignature(rawBody, signature, appSecret) {
  if (!Buffer.isBuffer(rawBody) || rawBody.length > MAX_BODY_BYTES) return false;
  if (typeof appSecret !== "string" || appSecret.length < 16 || appSecret.length > 512) return false;
  if (typeof signature !== "string" || !SIGNATURE_PATTERN.test(signature)) return false;
  const expected = "sha256=" + crypto.createHmac("sha256", appSecret).update(rawBody).digest("hex");
  return safeEqual(signature.toLowerCase(), expected);
}

function parseVerifiedPayload(rawBody) {
  if (!Buffer.isBuffer(rawBody) || rawBody.length === 0 || rawBody.length > MAX_BODY_BYTES) {
    return { ok: false, error: "Invalid webhook body size" };
  }
  let payload;
  try {
    payload = JSON.parse(rawBody.toString("utf8"));
  } catch {
    return { ok: false, error: "Invalid webhook JSON" };
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload) || payload.object !== "whatsapp_business_account" || !Array.isArray(payload.entry)) {
    return { ok: false, error: "Unsupported webhook payload" };
  }
  const messageIds = [];
  for (const entry of payload.entry.slice(0, 100)) {
    if (!entry || typeof entry !== "object" || !Array.isArray(entry.changes)) continue;
    for (const change of entry.changes.slice(0, 100)) {
      const messages = change && change.value && Array.isArray(change.value.messages) ? change.value.messages : [];
      for (const message of messages.slice(0, 100)) {
        if (message && typeof message.id === "string" && message.id.length >= 8 && message.id.length <= 256 && /^[A-Za-z0-9._:-]+$/.test(message.id)) {
          messageIds.push(message.id);
        }
      }
    }
  }
  return { ok: true, messageIds: [...new Set(messageIds)].slice(0, 500), receivedAt: new Date().toISOString() };
}

module.exports = { MAX_BODY_BYTES, verifyChallenge, verifySignature, parseVerifiedPayload };
