"use strict";

const approvalPolicy = require("./approval-policy");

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

async function listForSession(pool, operatorId, sessionHash) {
  const result = await pool.query(
    "SELECT payload FROM ultron_approvals WHERE (owner_id IS NULL OR owner_id=$1) AND (owner_session_hash IS NULL OR owner_session_hash=$2) ORDER BY created_at DESC LIMIT 200",
    [operatorId, sessionHash]
  );
  return result.rows.map(row => row.payload);
}

async function createApproval(pool, item) {
  try {
    return await withTransaction(pool, async client => {
      await client.query("SELECT pg_advisory_xact_lock($1)", [74190827]);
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
      return { ok: true, value: item };
    });
  } catch (error) {
    if (error && error.code === "ULTRON_APPROVAL_QUEUE_LIMIT") {
      return { ok: false, status: 429, error: error.message };
    }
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
        await client.query("UPDATE ultron_approvals SET status='expired',payload=$2::jsonb,revision=revision+1,updated_at=NOW() WHERE id=$1", [id, JSON.stringify(item)]);
      }
      return { ...reviewed, status: reviewed.conflict ? 409 : 400 };
    }
    const updated = await client.query(
      "UPDATE ultron_approvals SET payload=$2::jsonb,status=$3,revision=revision+1,updated_at=NOW() WHERE id=$1 AND revision=$4 RETURNING revision",
      [id, JSON.stringify(item), item.status, locked.rows[0].revision]
    );
    if (!updated.rowCount) return { ok: false, status: 409, conflict: true, error: "Approval changed during review. Refresh and try again." };
    return { ok: true, value: item, revision: updated.rows[0].revision };
  });
}

async function expirePending(pool, now = new Date()) {
  return withTransaction(pool, async client => {
    const result = await client.query(
      "SELECT id,payload,revision FROM ultron_approvals WHERE status='pending' FOR UPDATE",
      [now]
    );
    const expired = [];
    for (const row of result.rows) {
      const item = row.payload;
      if (!approvalPolicy.isExpired(item, now.getTime())) continue;
      item.status = "expired";
      item.expiredAt = now.toISOString();
      await client.query("UPDATE ultron_approvals SET payload=$2::jsonb,status='expired',revision=revision+1,updated_at=NOW() WHERE id=$1 AND revision=$3", [row.id, JSON.stringify(item), row.revision]);
      expired.push(item);
    }
    return expired;
  });
}

module.exports = { withTransaction, listForSession, createApproval, reviewApproval, expirePending };
