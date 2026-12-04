"use strict";

const crypto = require("node:crypto");
const approvalPolicy = require("./approval-policy");
const approvalRepository = require("./approval-repository");
const externalExecutor = require("./external-action-executor");
const googleMail = require("./google-mail");
const whatsappCloud = require("./whatsapp-cloud");

const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9._:-]{8,128}$/;

function validateDirectMessage(input) {
  input = input && typeof input === "object" ? input : {};
  if (input.operatorCommand !== "send_now") {
    return { ok: false, status: 403, code: "EXPLICIT_SEND_COMMAND_REQUIRED" };
  }
  if (input.channel === "gmail") {
    try {
      const message = googleMail.validateMessage(input);
      return { ok: true, value: { channel: "gmail", to: message.to, subject: message.subject, body: message.body } };
    } catch {
      return { ok: false, status: 400, code: "GMAIL_MESSAGE_INVALID" };
    }
  }
  if (input.channel === "whatsapp") {
    try {
      const message = whatsappCloud.validateTextMessage({ to: input.to, body: input.body });
      return { ok: true, value: { channel: "whatsapp", to: message.to, body: message.body } };
    } catch {
      return { ok: false, status: 400, code: "WHATSAPP_MESSAGE_INVALID" };
    }
  }
  return { ok: false, status: 400, code: "UNSUPPORTED_MESSAGE_CHANNEL" };
}

async function sendDirectOperatorMessage({
  pool, input, idempotencyKey, operatorId, sessionId,
  getGmailAccessToken, whatsappCredentials, recipientOptInEvidence,
  repository = approvalRepository, executor = externalExecutor.executeApprovedExternalAction,
  now = new Date()
} = {}) {
  if (!pool || typeof pool.connect !== "function") return { ok: false, status: 503, code: "DURABLE_MESSAGE_STORE_REQUIRED" };
  if (typeof operatorId !== "string" || !operatorId || typeof sessionId !== "string" || !sessionId) {
    return { ok: false, status: 401, code: "AUTHENTICATED_OPERATOR_REQUIRED" };
  }
  if (typeof idempotencyKey !== "string" || !IDEMPOTENCY_KEY_RE.test(idempotencyKey)) {
    return { ok: false, status: 400, code: "IDEMPOTENCY_KEY_REQUIRED" };
  }

  const checked = validateDirectMessage(input);
  if (!checked.ok) return checked;
  const message = checked.value;
  const capabilityId = message.channel === "gmail" ? "gmail.send" : "whatsapp.send";
  const actionPayload = message.channel === "gmail"
    ? { to: message.to, subject: message.subject, body: message.body }
    : { to: message.to, body: message.body };
  const target = message.to;
  const request = { channel: message.channel, capabilityId, target, actionPayload };
  const requestHash = crypto.createHash("sha256").update(JSON.stringify(approvalPolicy.stableValue(request))).digest("hex");
  const sessionHash = crypto.createHash("sha256").update(sessionId).digest("hex");
  const itemResult = approvalPolicy.createApprovalRecord({
    title: message.channel === "gmail" ? "Direct Gmail send" : "Direct WhatsApp send",
    details: "Sent in response to an explicit authenticated operator command; no separate Approval Center review requested.",
    actionType: "send_message", risk: "medium", capabilityId, target, actionPayload
  }, now, operatorId, sessionId);
  if (!itemResult.ok) return { ok: false, status: 400, code: "DIRECT_MESSAGE_INVALID" };

  const item = itemResult.value;
  item.approvalRequired = false;
  item.authorizationMode = "explicit_operator_command";
  const created = await repository.createApproval(pool, item, {
    scope: "direct-message:" + operatorId + ":" + sessionHash,
    key: idempotencyKey,
    requestHash
  });
  if (!created.ok) return { ok: false, status: created.status || 503, code: "DIRECT_MESSAGE_RECORD_FAILED" };
  if (created.replayed || created.duplicate) {
    return { ok: false, status: 409, code: "DUPLICATE_SEND_COMMAND_BLOCKED", message: "This send command was already submitted. ULTRON will not send it again." };
  }

  const reviewed = await repository.reviewApproval(pool, {
    id: item.id, decision: "approved", operatorId, sessionId, now
  });
  if (!reviewed.ok) return { ok: false, status: reviewed.status || 409, code: "DIRECT_COMMAND_AUTHORIZATION_FAILED" };

  const result = await executor({
    pool, approvalId: item.id, operatorId, sessionId,
    getGmailAccessToken, whatsappCredentials, recipientOptInEvidence,
    repository
  });
  return { ...result, channel: message.channel, authorizationMode: "explicit_operator_command" };
}

module.exports = { IDEMPOTENCY_KEY_RE, validateDirectMessage, sendDirectOperatorMessage };
