"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const webhook = require("../lib/whatsapp-webhook");

const secret = "whatsapp-app-secret-for-unit-tests";
const raw = Buffer.from(JSON.stringify({
  object: "whatsapp_business_account",
  entry: [{ changes: [{ value: { messages: [{ id: "wamid.TEST-00000001" }, { id: "wamid.TEST-00000002" }] } }] }]
}));

function signature(body = raw, key = secret) {
  return "sha256=" + crypto.createHmac("sha256", key).update(body).digest("hex");
}

test("verifies Meta webhook challenge only for subscribe mode and matching token", () => {
  assert.equal(webhook.verifyChallenge({ mode: "subscribe", token: "verify-token", challenge: "challenge-123", expectedToken: "verify-token" }), "challenge-123");
  assert.equal(webhook.verifyChallenge({ mode: "subscribe", token: "wrong", challenge: "challenge-123", expectedToken: "verify-token" }), null);
  assert.equal(webhook.verifyChallenge({ mode: "unsubscribe", token: "verify-token", challenge: "challenge-123", expectedToken: "verify-token" }), null);
  assert.equal(webhook.verifyChallenge({ mode: "subscribe", token: "verify-token", challenge: "x".repeat(513), expectedToken: "verify-token" }), null);
});

test("validates HMAC SHA-256 signature against the exact raw request bytes", () => {
  assert.equal(webhook.verifySignature(raw, signature(), secret), true);
  assert.equal(webhook.verifySignature(Buffer.from(raw.toString() + " "), signature(), secret), false);
  assert.equal(webhook.verifySignature(raw, "sha256=" + "0".repeat(64), secret), false);
  assert.equal(webhook.verifySignature(raw, signature(), "short"), false);
  assert.equal(webhook.verifySignature(raw, "invalid", secret), false);
  assert.equal(webhook.verifySignature("not-a-buffer", signature(), secret), false);
});

test("parses only WhatsApp business payloads and extracts bounded unique message IDs", () => {
  const result = webhook.parseVerifiedPayload(raw);
  assert.equal(result.ok, true);
  assert.deepEqual(result.messageIds, ["wamid.TEST-00000001", "wamid.TEST-00000002"]);
  assert.equal(webhook.parseVerifiedPayload(Buffer.from("{")).ok, false);
  assert.equal(webhook.parseVerifiedPayload(Buffer.from(JSON.stringify({ object: "other", entry: [] }))).ok, false);
  assert.equal(webhook.parseVerifiedPayload(Buffer.alloc(0)).ok, false);
});

test("rejects oversized webhook bodies before parsing", () => {
  const oversized = Buffer.alloc(webhook.MAX_BODY_BYTES + 1);
  assert.equal(webhook.verifySignature(oversized, signature(oversized), secret), false);
  assert.equal(webhook.parseVerifiedPayload(oversized).ok, false);
});
