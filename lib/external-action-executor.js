"use strict";

const approvalRepository = require("./approval-repository");
const googleMail = require("./google-mail");
const whatsappCloud = require("./whatsapp-cloud");

function classifyProviderFailure(error) {
  // Only a provider 4xx response is treated as a definitive rejection.
  // A 5xx can occur after an upstream accepted the message, so classify it
  // as uncertain and prohibit retries to avoid duplicate external messages.
  const status = Number(error && error.status);
  return Number.isInteger(status) && status >= 400 && status < 500
    ? "failed"
    : "uncertain";
}

function safeFailureCode(error, outcome) {
  if (outcome === "uncertain") return "PROVIDER_RESULT_UNCERTAIN";
  const status = Number(error && error.status);
  return Number.isInteger(status) && status >= 400 && status <= 599
    ? "PROVIDER_HTTP_" + status
    : "PROVIDER_REQUEST_FAILED";
}

async function executeApprovedExternalAction({
  pool,
  approvalId,
  operatorId,
  sessionId,
  getGmailAccessToken,
  whatsappCredentials,
  recipientOptInEvidence,
  fetchImpl = fetch,
  repository = approvalRepository
} = {}) {
  if (!pool || typeof pool.connect !== "function") {
    return { ok: false, status: 503, code: "DURABLE_APPROVAL_STORE_REQUIRED" };
  }
  if (typeof approvalId !== "string" || !approvalId || approvalId.length > 128 ||
      typeof operatorId !== "string" || !operatorId ||
      typeof sessionId !== "string" || !sessionId) {
    return { ok: false, status: 400, code: "INVALID_EXECUTION_CONTEXT" };
  }

  // Load the authoritative, session-scoped approval before obtaining any
  // provider capability. The repository performs the final locked check.
  const rows = await pool.query(
    "SELECT payload FROM ultron_approvals WHERE id=$1 AND owner_id=$2 AND owner_session_hash=$3",
    [approvalId, operatorId, require("node:crypto").createHash("sha256").update(sessionId).digest("hex")]
  );
  if (!rows.rowCount) return { ok: false, status: 404, code: "APPROVAL_NOT_FOUND" };
  const item = rows.rows[0].payload;
  if (!item || item.status !== "approved" || item.executionStatus !== "not_executed" || item.executionEnabled !== false) {
    return { ok: false, status: 409, code: "APPROVAL_NOT_EXECUTABLE" };
  }

  let capabilityId, actionDigest, send;
  try {
    if (item.capabilityId === "gmail.send") {
      if (item.actionType !== "send_message") return { ok: false, status: 403, code: "APPROVAL_ACTION_TYPE_MISMATCH" };
      const message = googleMail.validateMessage(item.actionPayload || {});
      if (message.to !== item.target) return { ok: false, status: 409, code: "APPROVAL_RECIPIENT_MISMATCH" };
      if (typeof getGmailAccessToken !== "function") return { ok: false, status: 503, code: "GMAIL_SEND_NOT_CONFIGURED" };
      const accessToken = await getGmailAccessToken();
      if (typeof accessToken !== "string" || !accessToken.trim()) return { ok: false, status: 503, code: "GMAIL_SEND_TOKEN_UNAVAILABLE" };
      capabilityId = "gmail.send";
      actionDigest = repository.externalActionDigest(item);
      send = async () => googleMail.sendMessage({ accessToken, message, fetchImpl });
    } else if (item.capabilityId === "whatsapp.send") {
      if (item.actionType !== "send_message") return { ok: false, status: 403, code: "APPROVAL_ACTION_TYPE_MISMATCH" };
      const message = whatsappCloud.validateTextMessage(item.actionPayload || {});
      if (message.to !== item.target) return { ok: false, status: 409, code: "APPROVAL_RECIPIENT_MISMATCH" };
      const evidence = recipientOptInEvidence;
      if (!evidence || evidence.verified !== true ||
          typeof evidence.evidenceId !== "string" || !evidence.evidenceId ||
          typeof evidence.verifiedAt !== "string" || !Number.isFinite(Date.parse(evidence.verifiedAt)) ||
          evidence.recipient !== message.to) {
        return { ok: false, status: 403, code: "WHATSAPP_RECIPIENT_OPT_IN_REQUIRED" };
      }
      if (!whatsappCredentials) return { ok: false, status: 503, code: "WHATSAPP_CREDENTIALS_MISSING" };
      capabilityId = "whatsapp.send";
      actionDigest = repository.externalActionDigest(item);
      send = async () => whatsappCloud.sendTextMessage({
        credentials: whatsappCredentials,
        to: message.to,
        body: message.body,
        recipientOptIn: true,
        approval: { consumed: true, capabilityId, digest: whatsappCloud.approvalDigest(message) },
        fetchImpl
      });
    } else {
      return { ok: false, status: 403, code: "CAPABILITY_NOT_EXECUTABLE" };
    }
  } catch {
    return { ok: false, status: 400, code: "APPROVED_PAYLOAD_INVALID" };
  }

  const claim = await repository.claimApprovedAction(pool, {
    id: approvalId, operatorId, sessionId, capabilityId, actionDigest
  });
  if (!claim.ok) return { ok: false, status: claim.status || 409, code: "APPROVAL_CLAIM_REJECTED" };

  try {
    const result = await send();
    const finalized = await repository.finalizeApprovedAction(pool, {
      id: approvalId, actionDigest, outcome: "succeeded",
      providerMessageId: result.messageId
    });
    if (!finalized.ok) {
      // The provider may already have accepted the message. Never retry here.
      return { ok: false, status: 503, code: "PROVIDER_ACCEPTED_RESULT_AUDIT_PENDING", outcome: "uncertain" };
    }
    return { ok: true, status: 200, outcome: "succeeded", providerMessageId: result.messageId };
  } catch (error) {
    const outcome = classifyProviderFailure(error);
    await repository.finalizeApprovedAction(pool, {
      id: approvalId, actionDigest, outcome,
      failureCode: safeFailureCode(error, outcome)
    }).catch(() => null);
    return {
      ok: false, status: outcome === "failed" ? 502 : 503,
      outcome, code: safeFailureCode(error, outcome)
    };
  }
}

module.exports = { executeApprovedExternalAction, classifyProviderFailure, safeFailureCode };
