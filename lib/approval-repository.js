"use strict";

const approvalPolicy = require("./approval-policy");
const auditLog = require("./audit-log");

async function withTransaction(pool, work) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const value = await work(client);
    await client.query("COMMIT");
    return value;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}


async function appendAudit(client, event, detail, metadata = {}) {
  await client.query("SELECT pg_advisory_xact_lock($1)", [74190828]);
  const head = await client.query("SELECT payload FROM ultron_audit ORDER BY sequence_id DESC LIMIT 1 FOR UPDATE");
  const headRecord = head.rows && head.rows[0] && head.rows[0].payload;
  const previousHash = headRecord && headRecord.version === 1 ? headRecord.hash : null;
  const record = auditLog.createAuditEvent({ id: require("node:crypto").randomUUID(), event, detail, at: new Date().toISOString(), ...metadata }, previousHash);
  await client.query("INSERT INTO ultron_audit (id,payload,event,created_at) VALUES ($1,$2::jsonb,$3,$4)", [record.id, JSON.stringify(record), record.event, record.at]);
  return record;
}

async function listForSession(pool, operatorId, sessionHash) {
  const result = await pool.query(
    "SELECT payload FROM ultron_approvals WHERE owner_id=$1 AND owner_session_hash=$2 ORDER BY created_at DESC LIMIT 200",
    [operatorId, sessionHash]
  );
  return result.rows.map(row => row.payload);
}

async function createApproval(pool, item, idempotency = null) {
  try {
    return await withTransaction(pool, async client => {
      if (idempotency && idempotency.key) {
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["approval-idempotency:" + idempotency.scope + ":" + idempotency.key]);
        const prior = await client.query("SELECT request_hash,response,expires_at FROM ultron_idempotency_keys WHERE scope_key=$1 AND idempotency_key=$2 FOR UPDATE", [idempotency.scope, idempotency.key]);
        if (prior.rowCount && new Date(prior.rows[0].expires_at).getTime() > Date.now()) {
          if (prior.rows[0].request_hash !== idempotency.requestHash) {
            const error = new Error("Idempotency key was already used for a different request.");
            error.code = "ULTRON_IDEMPOTENCY_CONFLICT";
            throw error;
          }
          return { ok: true, value: prior.rows[0].response, replayed: true };
        }
        if (prior.rowCount) await client.query("DELETE FROM ultron_idempotency_keys WHERE scope_key=$1 AND idempotency_key=$2", [idempotency.scope, idempotency.key]);
      }
      await client.query("SELECT pg_advisory_xact_lock($1)", [74190827]);
      // Semantic duplicate protection also covers clients that retry without
      // preserving an Idempotency-Key (for example after a mobile reconnect).
      // The owner/session scope prevents one operator's request from leaking
      // into another session's approval queue.
      if (item.ownerId && item.ownerSessionId && item.requestDigest) {
        const duplicate = await client.query(
          "SELECT payload FROM ultron_approvals WHERE owner_id=$1 AND owner_session_hash=$2 AND status='pending' AND payload->>'requestDigest'=$3 ORDER BY created_at DESC LIMIT 1 FOR UPDATE",
          [item.ownerId, item.ownerSessionId, item.requestDigest]
        );
        if (duplicate.rows && duplicate.rows.length) {
          const duplicateItem = duplicate.rows[0].payload;
          // Bind the caller's idempotency key even when semantic deduplication
          // returns an already-pending approval. Reusing that key for a
          // different request must remain a conflict for the full TTL.
          if (idempotency && idempotency.key) {
            await client.query(
              "INSERT INTO ultron_idempotency_keys (scope_key,idempotency_key,request_hash,response,expires_at) VALUES ($1,$2,$3,$4::jsonb,NOW()+INTERVAL '24 hours')",
              [idempotency.scope, idempotency.key, idempotency.requestHash, JSON.stringify(duplicateItem)]
            );
          }
          return { ok: true, value: duplicateItem, replayed: true, duplicate: true };
        }
      }
      const pending = await client.query("SELECT payload FROM ultron_approvals WHERE status='pending'");
      const pendingCount = pending.rows.filter(row => !approvalPolicy.isExpired(row.payload, Date.now())).length;
      if (pendingCount >= 50) {
        const error = new Error("Approval queue limit reached. Review pending requests first.");
        error.code = "ULTRON_APPROVAL_QUEUE_LIMIT";
        throw error;
      }
      await client.query(
        "INSERT INTO ultron_approvals (id,payload,status,risk,created_at,owner_id,owner_session_hash,revision,updated_at) VALUES ($1,$2::jsonb,$3,$4,$5,$6,$7,1,NOW())",
        [item.id, JSON.stringify(item), item.status, item.risk, item.createdAt, item.ownerId || null, item.ownerSessionId || null]
      );
      if (idempotency && idempotency.key) {
        await client.query("INSERT INTO ultron_idempotency_keys (scope_key,idempotency_key,request_hash,response,expires_at) VALUES ($1,$2,$3,$4::jsonb,NOW()+INTERVAL '24 hours')", [idempotency.scope, idempotency.key, idempotency.requestHash, JSON.stringify(item)]);
      }
      const auditEvent = await appendAudit(client, "approval.created", "Approval requested: " + item.title + " [" + item.actionType + "/" + item.risk + "]", { approvalId: item.id, actorId: item.ownerId || "", actorSessionHash: item.ownerSessionId || "", actionType: item.actionType, risk: item.risk, capabilityId: item.capabilityId || "", requestDigest: item.requestDigest || "" });
      return { ok: true, value: item, replayed: false, auditEvent };
    });
  } catch (error) {
    if (error && error.code === "ULTRON_APPROVAL_QUEUE_LIMIT") return { ok: false, status: 429, error: error.message };
    if (error && error.code === "ULTRON_IDEMPOTENCY_CONFLICT") return { ok: false, status: 409, error: error.message };
    throw error;
  }
}

async function reviewApproval(pool, { id, decision, operatorId, sessionId, now = new Date() }) {
  return withTransaction(pool, async client => {
    const locked = await client.query("SELECT payload,revision FROM ultron_approvals WHERE id=$1 FOR UPDATE", [id]);
    if (!locked.rowCount) return { ok: false, status: 404, error: "Request not found" };
    const item = locked.rows[0].payload;
    const reviewed = approvalPolicy.reviewApproval(item, decision, now, operatorId, operatorId, sessionId);
    if (!reviewed.ok) {
      if (item.status === "expired") {
        const updated = await client.query(
          "UPDATE ultron_approvals SET status='expired',payload=$2::jsonb,revision=revision+1,updated_at=NOW() WHERE id=$1 AND revision=$3 RETURNING revision",
          [id, JSON.stringify(item), locked.rows[0].revision]
        );
        if (!updated.rowCount) return { ok: false, status: 409, conflict: true, error: "Approval changed during expiry handling. Refresh and try again." };
        const auditEvent = await appendAudit(client, "approval.expired", "Approval expired before review: " + item.title, { approvalId: item.id, actorId: operatorId, actorSessionHash: require("node:crypto").createHash("sha256").update(String(sessionId || "")).digest("hex"), actionType: item.actionType, risk: item.risk, capabilityId: item.capabilityId || "", requestDigest: item.requestDigest || "" });
        return { ...reviewed, status: 409, revision: updated.rows[0].revision, auditEvent };
      }
      return { ...reviewed, status: reviewed.conflict ? 409 : 400 };
    }
    const updated = await client.query(
      "UPDATE ultron_approvals SET payload=$2::jsonb,status=$3,revision=revision+1,updated_at=NOW() WHERE id=$1 AND revision=$4 RETURNING revision",
      [id, JSON.stringify(item), item.status, locked.rows[0].revision]
    );
    if (!updated.rowCount) return { ok: false, status: 409, conflict: true, error: "Approval changed during review. Refresh and try again." };
    const auditEvent = await appendAudit(client, "approval." + decision, item.title + " was " + decision + "; external execution remains disabled", { approvalId: item.id, actorId: operatorId, actorSessionHash: require("node:crypto").createHash("sha256").update(String(sessionId || "")).digest("hex"), actionType: item.actionType, risk: item.risk, capabilityId: item.capabilityId || "", decision, requestDigest: item.requestDigest || "" });
    return { ok: true, value: item, revision: updated.rows[0].revision, auditEvent };
  });
}


async function authorizeDirectCommand(pool, { id, operatorId, sessionId, now = new Date() }) {
  return withTransaction(pool, async client => {
    const locked = await client.query("SELECT payload,revision FROM ultron_approvals WHERE id=$1 FOR UPDATE", [id]);
    if (!locked.rowCount) return { ok:false, status:404, error:"Direct command record not found" };
    const item = locked.rows[0].payload;
    if (!approvalPolicy.canAccessApproval(item, operatorId, sessionId)) return { ok:false, status:403, error:"Direct command belongs to a different authenticated owner or session" };
    if (item.status !== "pending" || item.actionType !== "send_message" || !["gmail.send","whatsapp.send"].includes(item.capabilityId)) {
      return { ok:false, status:409, error:"Record is not eligible for direct message authorization" };
    }
    if (approvalPolicy.isExpired(item, now.getTime())) return { ok:false, status:409, error:"Direct command authorization window expired" };
    let digest;
    try { digest = approvalPolicy.requestDigest(item); } catch { return { ok:false, status:409, error:"Direct command integrity check failed" }; }
    if (digest !== item.requestDigest) return { ok:false, status:409, error:"Direct command payload integrity check failed" };
    item.status = "approved";
    item.approvalRequired = false;
    item.authorizationMode = "explicit_operator_command";
    item.reviewedAt = now.toISOString();
    item.reviewedBy = operatorId;
    item.executionEnabled = false;
    item.executionStatus = "not_executed";
    const updated = await client.query(
      "UPDATE ultron_approvals SET payload=$2::jsonb,status='approved',revision=revision+1,updated_at=NOW() WHERE id=$1 AND revision=$3 RETURNING revision",
      [id, JSON.stringify(item), locked.rows[0].revision]
    );
    if (!updated.rowCount) return { ok:false, status:409, error:"Direct command changed before authorization" };
    const auditEvent = await appendAudit(client, "communication.direct_command_authorized", "Exact message authorized by an explicit operator send command; no separate approval review", {
      approvalId:item.id, actorId:operatorId,
      actorSessionHash:require("node:crypto").createHash("sha256").update(String(sessionId || "")).digest("hex"),
      capabilityId:item.capabilityId, actionType:item.actionType, requestDigest:item.requestDigest,
      authorizationMode:"explicit_operator_command"
    });
    return { ok:true, value:item, revision:updated.rows[0].revision, auditEvent };
  });
}


function externalActionDigest(item) {
  if (!item || typeof item.capabilityId !== "string" || !item.actionPayload || typeof item.actionPayload !== "object") throw new Error("Approval is not bound to an external action payload");
  const canonical = JSON.stringify({ capabilityId: item.capabilityId, target: item.target || "", actionPayload: approvalPolicy.stableValue(item.actionPayload) });
  return require("node:crypto").createHash("sha256").update(canonical).digest("hex");
}

async function claimApprovedAction(pool, { id, operatorId, sessionId, capabilityId, actionDigest, now = new Date() }) {
  return withTransaction(pool, async client => {
    const locked = await client.query("SELECT payload,revision FROM ultron_approvals WHERE id=$1 FOR UPDATE", [id]);
    if (!locked.rowCount) return { ok:false, status:404, error:"Approval request not found" };
    const item = locked.rows[0].payload;
    if (!approvalPolicy.canAccessApproval(item, operatorId, sessionId)) return { ok:false, status:403, error:"Approval belongs to a different authenticated owner or session" };
    if (item.status !== "approved" || item.executionStatus !== "not_executed" || item.executionEnabled !== false) return { ok:false, status:409, error:"Approval is not available for one-time execution" };
    // Approval is a time-limited authorization, not a permanent capability.
    // Fail closed for missing/malformed expiry and re-check it at the atomic claim boundary.
    const expiresAt = Date.parse(item.expiresAt || "");
    const claimTime = now instanceof Date ? now.getTime() : Date.parse(now);
    if (!Number.isFinite(expiresAt) || !Number.isFinite(claimTime) || expiresAt <= claimTime) {
      return { ok:false, status:409, error:"Approval authorization window has expired; create a new approval request" };
    }
    if (item.capabilityId !== capabilityId || !approvalPolicy.APPROVABLE_CAPABILITIES.includes(capabilityId)) return { ok:false, status:403, error:"Approved capability does not match the requested action" };
    let actualRequestDigest;
    try { actualRequestDigest = approvalPolicy.requestDigest(item); } catch { return { ok:false, status:409, error:"Approval integrity check failed" }; }
    if (actualRequestDigest !== item.requestDigest) return { ok:false, status:409, error:"Approval payload integrity check failed" };
    let actualActionDigest;
    try { actualActionDigest = externalActionDigest(item); } catch { return { ok:false, status:409, error:"Approval action payload is invalid" }; }
    if (typeof actionDigest !== "string" || actionDigest !== actualActionDigest) return { ok:false, status:409, error:"Exact approved action payload does not match" };
    const claim = await client.query(
      "INSERT INTO ultron_external_action_claims (approval_id,owner_id,owner_session_hash,capability_id,action_digest) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (approval_id) DO NOTHING RETURNING approval_id",
      [item.id, item.ownerId || operatorId, item.ownerSessionId || require("node:crypto").createHash("sha256").update(String(sessionId || "")).digest("hex"), capabilityId, actualActionDigest]
    );
    if (!claim.rowCount) return { ok:false, status:409, error:"This approval has already been consumed" };
    item.executionStatus = "claimed";
    item.executionEnabled = false;
    item.executionClaimedAt = new Date().toISOString();
    const updated = await client.query(
      "UPDATE ultron_approvals SET payload=$2::jsonb,revision=revision+1,updated_at=NOW() WHERE id=$1 AND revision=$3 RETURNING revision",
      [id, JSON.stringify(item), locked.rows[0].revision]
    );
    if (!updated.rowCount) throw new Error("Approval revision changed while consuming its one-time claim");
    const auditEvent = await appendAudit(client, "approval.execution_claimed", item.title + " consumed for " + capabilityId + "; provider execution remains separately gated", { approvalId: item.id, actorId: operatorId, actorSessionHash: require("node:crypto").createHash("sha256").update(String(sessionId || "")).digest("hex"), actionType: item.actionType, risk: item.risk, capabilityId, outcome: "claimed", requestDigest: item.requestDigest || "", actionDigest: actualActionDigest });
    return { ok:true, value:item, revision:updated.rows[0].revision, proof:{ consumed:true, capabilityId, digest:actualActionDigest }, auditEvent };
  });
}


async function finalizeApprovedAction(pool, { id, actionDigest, outcome, providerMessageId = null, failureCode = null }) {
  const allowed = ["succeeded", "failed", "uncertain"];
  if (!allowed.includes(outcome)) return { ok:false, status:400, error:"Invalid execution outcome" };
  if (typeof actionDigest !== "string" || !/^[a-f0-9]{64}$/.test(actionDigest)) return { ok:false, status:400, error:"Invalid action digest" };
  const safeProviderId = typeof providerMessageId === "string" && /^[A-Za-z0-9._:-]{1,256}$/.test(providerMessageId) ? providerMessageId : null;
  const safeFailureCode = typeof failureCode === "string" && /^[A-Z0-9_]{1,64}$/.test(failureCode) ? failureCode : null;
  return withTransaction(pool, async client => {
    const claim = await client.query("SELECT capability_id,action_digest FROM ultron_external_action_claims WHERE approval_id=$1 FOR UPDATE", [id]);
    if (!claim.rowCount) return { ok:false, status:404, error:"Consumed approval claim not found" };
    if (claim.rows[0].action_digest !== actionDigest) return { ok:false, status:409, error:"Execution result does not match the consumed action" };
    const locked = await client.query("SELECT payload,revision FROM ultron_approvals WHERE id=$1 FOR UPDATE", [id]);
    if (!locked.rowCount) return { ok:false, status:404, error:"Approval request not found" };
    const item = locked.rows[0].payload;
    if (item.executionStatus !== "claimed") return { ok:false, status:409, error:"Execution result has already been recorded" };
    item.executionStatus = outcome;
    item.executionEnabled = false;
    item.executionFinishedAt = new Date().toISOString();
    item.executionProviderMessageId = safeProviderId;
    item.executionFailureCode = outcome === "succeeded" ? null : safeFailureCode || (outcome === "uncertain" ? "PROVIDER_RESULT_UNCERTAIN" : "PROVIDER_REQUEST_FAILED");
    const updated = await client.query("UPDATE ultron_approvals SET payload=$2::jsonb,revision=revision+1,updated_at=NOW() WHERE id=$1 AND revision=$3 RETURNING revision", [id, JSON.stringify(item), locked.rows[0].revision]);
    if (!updated.rowCount) throw new Error("Approval revision changed while recording provider result");
    const auditEvent = await appendAudit(client, "approval.execution_" + outcome, item.title + " execution result recorded for " + claim.rows[0].capability_id + (safeProviderId ? "; provider reference " + safeProviderId : ""), { approvalId: item.id, capabilityId: claim.rows[0].capability_id, outcome, actionDigest, requestDigest: item.requestDigest || "" });
    return { ok:true, value:item, revision:updated.rows[0].revision, auditEvent };
  });
}

async function expirePending(pool, now = new Date()) {
  return withTransaction(pool, async client => {
    const result = await client.query(
      "SELECT id,payload,revision FROM ultron_approvals WHERE status='pending' FOR UPDATE"
    );
    const expired = [];
    for (const row of result.rows) {
      const item = row.payload;
      if (!approvalPolicy.isExpired(item, now.getTime())) continue;
      item.status = "expired";
      item.expiredAt = now.toISOString();
      const updated = await client.query(
        "UPDATE ultron_approvals SET payload=$2::jsonb,status='expired',revision=revision+1,updated_at=NOW() WHERE id=$1 AND revision=$3 RETURNING revision",
        [row.id, JSON.stringify(item), row.revision]
      );
      if (!updated.rowCount) continue;
      const auditEvent = await appendAudit(client, "approval.expired", "Approval expired: " + item.title, { approvalId: item.id, actionType: item.actionType, risk: item.risk, capabilityId: item.capabilityId || "", requestDigest: item.requestDigest || "", outcome: "expired" });
      expired.push({ item, revision: updated.rows[0].revision, auditEvent });
    }
    return expired;
  });
}

module.exports = { withTransaction, listForSession, createApproval, reviewApproval, authorizeDirectCommand, claimApprovedAction, externalActionDigest, finalizeApprovedAction, expirePending };
