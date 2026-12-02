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


async function appendAudit(client, event, detail) {
  await client.query("SELECT pg_advisory_xact_lock($1)", [74190828]);
  const head = await client.query("SELECT payload FROM ultron_audit ORDER BY sequence_id DESC LIMIT 1 FOR UPDATE");
  const headRecord = head.rows && head.rows[0] && head.rows[0].payload;
  const previousHash = headRecord && headRecord.version === 1 ? headRecord.hash : null;
  const record = auditLog.createAuditEvent({ id: require("node:crypto").randomUUID(), event, detail, at: new Date().toISOString() }, previousHash);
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
          return { ok: true, value: duplicate.rows[0].payload, replayed: true, duplicate: true };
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
      const auditEvent = await appendAudit(client, "approval.created", "Approval requested: " + item.title + " [" + item.actionType + "/" + item.risk + "]");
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
        const auditEvent = await appendAudit(client, "approval.expired", "Approval expired before review: " + item.title);
        return { ...reviewed, status: 409, revision: updated.rows[0].revision, auditEvent };
      }
      return { ...reviewed, status: reviewed.conflict ? 409 : 400 };
    }
    const updated = await client.query(
      "UPDATE ultron_approvals SET payload=$2::jsonb,status=$3,revision=revision+1,updated_at=NOW() WHERE id=$1 AND revision=$4 RETURNING revision",
      [id, JSON.stringify(item), item.status, locked.rows[0].revision]
    );
    if (!updated.rowCount) return { ok: false, status: 409, conflict: true, error: "Approval changed during review. Refresh and try again." };
    const auditEvent = await appendAudit(client, "approval." + decision, item.title + " was " + decision + "; external execution remains disabled");
    return { ok: true, value: item, revision: updated.rows[0].revision, auditEvent };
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
      const auditEvent = await appendAudit(client, "approval.expired", "Approval expired: " + item.title);
      expired.push({ item, revision: updated.rows[0].revision, auditEvent });
    }
    return expired;
  });
}

module.exports = { withTransaction, listForSession, createApproval, reviewApproval, expirePending };
