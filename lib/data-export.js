"use strict";

const TABLE_QUERIES = Object.freeze([
  ["approvals", "SELECT id,payload,status,risk,created_at,revision,updated_at FROM ultron_approvals ORDER BY created_at ASC"],
  ["tasks", "SELECT id,payload,status,priority,created_at,updated_at FROM ultron_tasks ORDER BY created_at ASC"],
  ["memories", "SELECT id,payload,category,created_at,title,source,context,source_ref,tags,importance,pinned,updated_at FROM ultron_memories ORDER BY created_at ASC"],
  ["audit", "SELECT id,payload,event,created_at,sequence_id FROM ultron_audit ORDER BY sequence_id ASC"],
  ["jobs", "SELECT id,job_type,payload,status,attempts,max_attempts,available_at,result,created_at,updated_at FROM ultron_jobs ORDER BY created_at ASC"],
  ["approvalEvents", "SELECT id,approval_id,event_type,title,risk,occurred_at,acknowledged_at,escalation_level FROM ultron_approval_events ORDER BY occurred_at ASC"],
  ["agentMemories", "SELECT id,source_run_id,title,content,review_status,review_completeness,created_at,updated_at,reviewed_at,expires_at FROM ultron_agent_memories ORDER BY created_at ASC"],
  ["webhookEvents", "SELECT provider,payload_digest,event_count,received_at FROM ultron_webhook_events ORDER BY received_at ASC"],
  ["externalActionClaims", "SELECT approval_id,capability_id,action_digest,claimed_at FROM ultron_external_action_claims ORDER BY claimed_at ASC"],
  ["whatsappOptIns", "SELECT id,recipient_hash,consent_method,evidence_ref,verified_at,revoked_at FROM ultron_whatsapp_opt_ins ORDER BY verified_at ASC"],
  ["googleConnections", "SELECT service,email,scopes,connected_at,updated_at FROM ultron_google_connections ORDER BY service"],
  ["devices", "SELECT device_id,device_name,status,created_at,last_seen_at,revoked_at,public_key_fingerprint FROM ultron_devices ORDER BY created_at ASC"],
  ["schemaMigrations", "SELECT version,name,applied_at FROM ultron_schema_migrations ORDER BY version ASC"]
]);

const EXCLUSIONS = Object.freeze([
  "Active login sessions, OAuth state tokens, and pending device-pairing challenges are excluded.",
  "Encrypted Google OAuth access/refresh tokens are excluded; reconnect Google integrations after moving or restoring data.",
  "Raw idempotency keys and device public-key material are excluded.",
  "This is a portable application-data export, not a PostgreSQL physical backup or a one-click restore image."
]);

function applicationSettings(store = {}) {
  return {
    privacySettings: store.privacySettings || {},
    proactivity: store.proactivity || {},
    systemControl: store.systemControl || {},
    focusSessions: Array.isArray(store.focusSessions) ? store.focusSessions : [],
    reminders: Array.isArray(store.reminders) ? store.reminders : [],
    workflows: Array.isArray(store.workflows) ? store.workflows : [],
    notifications: Array.isArray(store.notifications) ? store.notifications : [],
    codingProposals: Array.isArray(store.codingProposals) ? store.codingProposals : []
  };
}

async function createPostgresExport(pool, store = {}, exportedAt = new Date()) {
  if (!pool || typeof pool.connect !== "function") throw new Error("PostgreSQL export requires a database pool");
  const client = await pool.connect();
  let transactionOpen = false;
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    transactionOpen = true;
    const stateResult = await client.query("SELECT payload FROM ultron_state WHERE id=1");
    const state = stateResult.rows && stateResult.rows[0] && stateResult.rows[0].payload;
    const tables = {};
    for (const [name, sql] of TABLE_QUERIES) {
      const result = await client.query(sql);
      tables[name] = Array.isArray(result.rows) ? result.rows : [];
    }
    await client.query("COMMIT");
    transactionOpen = false;
    return {
      format: "ultron-application-data-export",
      schemaVersion: 2,
      exportedAt: exportedAt.toISOString(),
      source: "postgresql_consistent_snapshot",
      restorable: false,
      applicationSettings: applicationSettings(state || store),
      tables,
      rowCounts: Object.fromEntries(Object.entries(tables).map(([name, rows]) => [name, rows.length])),
      exclusions: [...EXCLUSIONS]
    };
  } catch (error) {
    if (transactionOpen) {
      try { await client.query("ROLLBACK"); } catch {}
    }
    throw error;
  } finally {
    client.release();
  }
}

function createLocalExport(store = {}, exportedAt = new Date()) {
  return {
    format: "ultron-backup",
    schemaVersion: 1,
    exportedAt: exportedAt.toISOString(),
    source: "local_json",
    restorable: false,
    data: {
      approvals: Array.isArray(store.approvals) ? store.approvals : [],
      audit: Array.isArray(store.audit) ? store.audit : [],
      tasks: Array.isArray(store.tasks) ? store.tasks : [],
      memories: Array.isArray(store.memories) ? store.memories : [],
      notifications: Array.isArray(store.notifications) ? store.notifications : [],
      focusSessions: Array.isArray(store.focusSessions) ? store.focusSessions : [],
      reminders: Array.isArray(store.reminders) ? store.reminders : [],
      workflows: Array.isArray(store.workflows) ? store.workflows : [],
      codingProposals: Array.isArray(store.codingProposals) ? store.codingProposals : [],
      privacySettings: store.privacySettings || {}
    },
    exclusions: [...EXCLUSIONS]
  };
}

module.exports = { TABLE_QUERIES, EXCLUSIONS, applicationSettings, createPostgresExport, createLocalExport };
