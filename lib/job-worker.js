"use strict";

const { randomUUID } = require("node:crypto");
const multiAgentRuntime = require("./multi-agent-runtime");
const { generateAssistantReply } = require("./ai-provider");
const agentMemory = require("./agent-memory");

const JOB_TYPES = Object.freeze({
  "approval.sla_scan": async client => {
    const result = await client.query(
      "WITH source AS (SELECT id,payload,risk,status,created_at,COALESCE(NULLIF(payload->>'slaDueAt','')::timestamptz,created_at+CASE risk WHEN 'critical' THEN INTERVAL '1 hour' WHEN 'high' THEN INTERVAL '4 hours' WHEN 'low' THEN INTERVAL '72 hours' ELSE INTERVAL '24 hours' END) AS due_at FROM ultron_approvals), candidates AS (" +
      "SELECT id AS approval_id,payload,risk,'due_soon'::text AS event_type,0 AS escalation_level,due_at FROM source WHERE status='pending' AND due_at>NOW() AND due_at<=NOW()+CASE risk WHEN 'critical' THEN INTERVAL '12 minutes' WHEN 'high' THEN INTERVAL '48 minutes' WHEN 'low' THEN INTERVAL '14 hours 24 minutes' ELSE INTERVAL '4 hours 48 minutes' END " +
      "UNION ALL SELECT id,payload,risk,'breached',0,due_at FROM source WHERE status='pending' AND due_at<=NOW() " +
      "UNION ALL SELECT id,payload,risk,'expired',0,due_at FROM source WHERE status='expired' " +
      "UNION ALL SELECT id,payload,risk,'escalated',1,due_at FROM source WHERE status='pending' AND due_at<=NOW()-CASE risk WHEN 'critical' THEN INTERVAL '15 minutes' WHEN 'high' THEN INTERVAL '1 hour' WHEN 'low' THEN INTERVAL '24 hours' ELSE INTERVAL '4 hours' END) " +
      "INSERT INTO ultron_approval_events (id,approval_id,owner_session_hash,event_type,title,risk,escalation_level) " +
      "SELECT gen_random_uuid()::text,approval_id,NULLIF(payload->>'ownerSessionId',''),event_type,LEFT(COALESCE(payload->>'title','Approval request'),100),risk,escalation_level FROM candidates " +
      "ON CONFLICT (approval_id,event_type,escalation_level) DO NOTHING"
    );
    // Prune expired idempotency records in bounded batches. The existing
    // expires_at index supports this scan; SKIP LOCKED avoids contention with
    // requests or another worker that may be touching the same key.
    const cleanup = await client.query(
      "WITH expired AS (SELECT ctid FROM ultron_idempotency_keys WHERE expires_at<=NOW() ORDER BY expires_at LIMIT 500 FOR UPDATE SKIP LOCKED) " +
      "DELETE FROM ultron_idempotency_keys AS keys USING expired WHERE keys.ctid=expired.ctid RETURNING 1"
    );
    return {createdEvents:result.rowCount,removedExpiredIdempotencyKeys:cleanup.rowCount};
  },
  "maintenance.session_cleanup": async client => {
    const result = await client.query("DELETE FROM ultron_sessions WHERE expires_at <= NOW()");
    return { removedExpiredSessions: result.rowCount };
  },
  "agent.multi_run": async (_client, payload) => {
    if (!payload || payload.kind !== "internal_analysis" || typeof payload.goal !== "string") throw new Error("Invalid internal Agent job payload.");
    const selectedProvider = String(process.env.AI_PROVIDER || (process.env.GEMINI_API_KEY ? "gemini" : "openai")).toLowerCase();
    const configured = selectedProvider === "gemini" ? !!process.env.GEMINI_API_KEY : selectedProvider === "openai" ? !!process.env.OPENAI_API_KEY : false;
    if (!configured) throw new Error("Configured AI provider is unavailable. Check private server environment settings.");
    let memoryContext = "", learningEnabled = false;
    if (payload.learningMemoryEnabled === true && /^[a-f0-9]{64}$/i.test(String(payload.ownerSessionHash || ""))) {
      const state = await _client.query("SELECT payload->'privacySettings' AS privacy FROM ultron_state WHERE id=1");
      learningEnabled = !!(state.rows[0] && state.rows[0].privacy && state.rows[0].privacy.agentLearningMemoryEnabled === true);
      if (learningEnabled) {
        const memories = await _client.query("SELECT title,content,review_status FROM ultron_agent_memories WHERE owner_session_hash=$1 AND review_status='approved' AND (expires_at IS NULL OR expires_at>NOW()) ORDER BY reviewed_at DESC NULLS LAST,created_at DESC LIMIT 3", [payload.ownerSessionHash]);
        memoryContext = agentMemory.buildMemoryContext(memories.rows);
      }
    }
    const result = await multiAgentRuntime.runMultiAgentTask({ goal: payload.goal, memoryContext, generateReply: generateAssistantReply });
    if (result.error) throw new Error("Specialist analysis failed. Check AI provider configuration and submit a new run.");
    let candidateCreated = false;
    if (learningEnabled && result.status === "completed") {
      const candidate = agentMemory.createCandidate(result, { ownerSessionHash: payload.ownerSessionHash });
      if (candidate.ok) {
        await _client.query("INSERT INTO ultron_agent_memories (id,source_run_id,owner_session_hash,title,content,review_status,review_completeness,created_at,updated_at) VALUES ($1,$2,$3,$4,$5,'pending_review',$6,$7,$7) ON CONFLICT (source_run_id) DO NOTHING",
          [candidate.value.id,candidate.value.sourceRunId,candidate.value.ownerSessionHash,candidate.value.title,candidate.value.content,candidate.value.reviewCompleteness,candidate.value.createdAt]);
        candidateCreated = true;
      }
    }
    return { ...result, learningMemory: { enabled: learningEnabled, candidateCreated } };
  },
  "maintenance.database_health": async client => {
    const result = await client.query(
      "SELECT (SELECT COUNT(*)::int FROM ultron_jobs) AS jobs, " +
      "(SELECT COUNT(*)::int FROM ultron_sessions WHERE expires_at > NOW()) AS active_sessions, " +
      "(SELECT COUNT(*)::int FROM ultron_approvals WHERE status='pending') AS pending_approvals"
    );
    return result.rows[0];
  }
});

function createJobWorker({ pool, pollMs = 2000, concurrency = 2, leaseMs = 300000, workerId = randomUUID() }) {
  if (!pool) throw new Error("A PostgreSQL pool is required for the job worker");
  let stopping = true;
  let timer = null;
  let active = 0;
  const running = new Set();

  async function claim() {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "UPDATE ultron_jobs SET status='queued', locked_at=NULL, locked_by=NULL, updated_at=NOW(), " +
        "available_at=NOW() WHERE status='running' AND locked_at < NOW() - ($1::int * INTERVAL '1 millisecond')",
        [leaseMs]
      );
      const selected = await client.query(
        "SELECT id, job_type, payload, attempts, max_attempts FROM ultron_jobs " +
        "WHERE status='queued' AND available_at <= NOW() ORDER BY created_at ASC " +
        "FOR UPDATE SKIP LOCKED LIMIT 1"
      );
      if (!selected.rowCount) {
        await client.query("COMMIT");
        return null;
      }
      const job = selected.rows[0];
      const claimed = await client.query(
        "UPDATE ultron_jobs SET status='running', attempts=attempts+1, locked_at=NOW(), " +
        "locked_by=$2, updated_at=NOW() WHERE id=$1 RETURNING *",
        [job.id, workerId]
      );
      await client.query("COMMIT");
      return claimed.rows[0];
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async function execute(job) {
    const handler = JOB_TYPES[job.job_type];
    if (!handler) throw new Error("Unsupported job type");
    const client = await pool.connect();
    try {
      const result = await handler(client, job.payload || {});
      await client.query(
        "UPDATE ultron_jobs SET status='completed', result=$2::jsonb, last_error=NULL, " +
        "locked_at=NULL, locked_by=NULL, updated_at=NOW() WHERE id=$1 AND locked_by=$3",
        [job.id, JSON.stringify(result), workerId]
      );
    } finally {
      client.release();
    }
  }

  async function fail(job, error) {
    const terminal = Number(job.attempts) >= Number(job.max_attempts);
    const delaySeconds = Math.min(300, 2 ** Math.min(Number(job.attempts), 8) * 5);
    await pool.query(
      "UPDATE ultron_jobs SET status=$2, available_at=NOW()+($3::int * INTERVAL '1 second'), " +
      "last_error=$4, locked_at=NULL, locked_by=NULL, updated_at=NOW() WHERE id=$1 AND locked_by=$5",
      [job.id, terminal ? "failed" : "queued", delaySeconds, String(error && error.message || error).slice(0, 500), workerId]
    );
  }

  async function processOne() {
    const job = await claim();
    if (!job) return;
    try {
      await execute(job);
    } catch (error) {
      await fail(job, error);
    }
  }

  function schedule() {
    if (stopping) return;
    while (active < concurrency) {
      active += 1;
      const task = processOne()
        .catch(error => console.error("ULTRON worker cycle failed:", error.message))
        .finally(() => {
          active -= 1;
          running.delete(task);
        });
      running.add(task);
    }
    timer = setTimeout(schedule, pollMs);
  }

  return {
    workerId,
    start() {
      if (!stopping) return;
      stopping = false;
      schedule();
    },
    async stop() {
      stopping = true;
      if (timer) clearTimeout(timer);
      timer = null;
      await Promise.allSettled([...running]);
    }
  };
}

module.exports = { createJobWorker, JOB_TYPES };
