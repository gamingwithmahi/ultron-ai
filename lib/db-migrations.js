"use strict";

const auditLog = require("./audit-log");

const MIGRATIONS = [
  {
    version: 1,
    name: "core_operational_tables",
    statements: [
      "CREATE TABLE IF NOT EXISTS ultron_state (id smallint PRIMARY KEY CHECK (id=1), payload jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT NOW())",
      "CREATE TABLE IF NOT EXISTS ultron_sessions (session_hash char(64) PRIMARY KEY, expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT NOW())",
      "CREATE INDEX IF NOT EXISTS ultron_sessions_expires_idx ON ultron_sessions (expires_at)",
      "CREATE TABLE IF NOT EXISTS ultron_approvals (id text PRIMARY KEY, payload jsonb NOT NULL, status text NOT NULL, risk text NOT NULL, created_at timestamptz NOT NULL)",
      "CREATE INDEX IF NOT EXISTS ultron_approvals_status_created_idx ON ultron_approvals (status, created_at DESC)",
      "CREATE TABLE IF NOT EXISTS ultron_tasks (id text PRIMARY KEY, payload jsonb NOT NULL, status text NOT NULL, priority text NOT NULL, created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL)",
      "CREATE INDEX IF NOT EXISTS ultron_tasks_status_priority_idx ON ultron_tasks (status, priority, created_at DESC)",
      "CREATE TABLE IF NOT EXISTS ultron_memories (id text PRIMARY KEY, payload jsonb NOT NULL, category text NOT NULL, created_at timestamptz NOT NULL)",
      "CREATE INDEX IF NOT EXISTS ultron_memories_category_created_idx ON ultron_memories (category, created_at DESC)",
      "CREATE TABLE IF NOT EXISTS ultron_audit (id text PRIMARY KEY, payload jsonb NOT NULL, event text NOT NULL, created_at timestamptz NOT NULL)",
      "CREATE INDEX IF NOT EXISTS ultron_audit_event_created_idx ON ultron_audit (event, created_at DESC)"
    ]
  },
  {
    version: 2,
    name: "durable_background_job_queue",
    statements: [
      "CREATE TABLE IF NOT EXISTS ultron_jobs (id text PRIMARY KEY, job_type text NOT NULL, payload jsonb NOT NULL DEFAULT '{}'::jsonb, status text NOT NULL CHECK (status IN ('queued','running','completed','failed')), attempts integer NOT NULL DEFAULT 0, max_attempts integer NOT NULL DEFAULT 4, available_at timestamptz NOT NULL DEFAULT NOW(), locked_at timestamptz, locked_by text, last_error text, result jsonb, created_at timestamptz NOT NULL DEFAULT NOW(), updated_at timestamptz NOT NULL DEFAULT NOW())",
      "CREATE INDEX IF NOT EXISTS ultron_jobs_claim_idx ON ultron_jobs (status, available_at, created_at)",
      "CREATE INDEX IF NOT EXISTS ultron_jobs_lease_idx ON ultron_jobs (locked_at) WHERE status='running'"
    ]
  },
  {
    version: 3,
    name: "google_oauth_connections",
    statements: [
      "CREATE TABLE IF NOT EXISTS ultron_google_oauth_states (state_hash char(64) PRIMARY KEY, service text NOT NULL, expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT NOW())",
      "CREATE INDEX IF NOT EXISTS ultron_google_oauth_states_expiry_idx ON ultron_google_oauth_states (expires_at)",
      "CREATE TABLE IF NOT EXISTS ultron_google_connections (service text PRIMARY KEY, encrypted_tokens text NOT NULL, email text, scopes text[] NOT NULL DEFAULT ARRAY[]::text[], connected_at timestamptz NOT NULL DEFAULT NOW(), updated_at timestamptz NOT NULL DEFAULT NOW())"
    ]
  },
  {
    version: 4,
    name: "knowledge_record_metadata",
    statements: [
      "ALTER TABLE ultron_memories ADD COLUMN IF NOT EXISTS title text NOT NULL DEFAULT ''",
      "ALTER TABLE ultron_memories ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'operator'",
      "ALTER TABLE ultron_memories ADD COLUMN IF NOT EXISTS context text NOT NULL DEFAULT ''",
      "ALTER TABLE ultron_memories ADD COLUMN IF NOT EXISTS source_ref text NOT NULL DEFAULT ''",
      "ALTER TABLE ultron_memories ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT ARRAY[]::text[]",
      "ALTER TABLE ultron_memories ADD COLUMN IF NOT EXISTS importance text NOT NULL DEFAULT 'normal'",
      "ALTER TABLE ultron_memories ADD COLUMN IF NOT EXISTS pinned boolean NOT NULL DEFAULT false",
      "ALTER TABLE ultron_memories ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT NOW()",
      "CREATE INDEX IF NOT EXISTS ultron_memories_pinned_updated_idx ON ultron_memories (pinned, updated_at DESC)",
      "CREATE INDEX IF NOT EXISTS ultron_memories_importance_idx ON ultron_memories (importance, updated_at DESC)"
    ]
  },
  {
    version: 5,
    name: "session_device_metadata",
    statements: [
      "ALTER TABLE ultron_sessions ADD COLUMN IF NOT EXISTS user_agent text NOT NULL DEFAULT ''"
    ]
  },
  {
    version: 6,
    name: "durable_approval_sla_events",
    statements: [
      "CREATE TABLE IF NOT EXISTS ultron_approval_events (id text PRIMARY KEY, approval_id text NOT NULL, owner_session_hash char(64), event_type text NOT NULL CHECK (event_type IN ('due_soon','breached','expired')), title text NOT NULL, risk text NOT NULL, occurred_at timestamptz NOT NULL DEFAULT NOW(), acknowledged_at timestamptz, UNIQUE (approval_id,event_type))",
      "CREATE INDEX IF NOT EXISTS ultron_approval_events_owner_created_idx ON ultron_approval_events (owner_session_hash, occurred_at DESC)"
    ]
  },
  {
    version: 7,
    name: "approval_escalation_events",
    statements: [
      "ALTER TABLE ultron_approval_events ADD COLUMN IF NOT EXISTS escalation_level integer NOT NULL DEFAULT 0",
      "ALTER TABLE ultron_approval_events DROP CONSTRAINT IF EXISTS ultron_approval_events_event_type_check",
      "ALTER TABLE ultron_approval_events ADD CONSTRAINT ultron_approval_events_event_type_check CHECK (event_type IN ('due_soon','breached','expired','escalated'))",
      "ALTER TABLE ultron_approval_events DROP CONSTRAINT IF EXISTS ultron_approval_events_approval_id_event_type_key",
      "ALTER TABLE ultron_approval_events ADD CONSTRAINT ultron_approval_events_approval_event_level_key UNIQUE (approval_id,event_type,escalation_level)",
      "CREATE INDEX IF NOT EXISTS ultron_approval_events_escalation_idx ON ultron_approval_events (event_type, escalation_level, occurred_at DESC)"
    ]
  },
  {
    version: 8,
    name: "authoritative_transactional_approval_records",
    statements: [
      "ALTER TABLE ultron_approvals ADD COLUMN IF NOT EXISTS revision integer NOT NULL DEFAULT 1",
      "ALTER TABLE ultron_approvals ADD COLUMN IF NOT EXISTS owner_id text",
      "ALTER TABLE ultron_approvals ADD COLUMN IF NOT EXISTS owner_session_hash char(64)",
      "ALTER TABLE ultron_approvals ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT NOW()",
      "CREATE INDEX IF NOT EXISTS ultron_approvals_owner_session_idx ON ultron_approvals (owner_session_hash, created_at DESC)",
      "INSERT INTO ultron_approvals (id,payload,status,risk,created_at,owner_id,owner_session_hash) SELECT item->>'id',item,COALESCE(item->>'status','pending'),COALESCE(item->>'risk','low'),NOW(),item->>'ownerId',item->>'ownerSessionId' FROM ultron_state CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(payload->'approvals')='array' THEN payload->'approvals' ELSE '[]'::jsonb END) item WHERE ultron_state.id=1 ON CONFLICT (id) DO NOTHING"
    ]
  },
  {
    version: 9,
    name: "approval_request_idempotency",
    statements: [
      "CREATE TABLE IF NOT EXISTS ultron_idempotency_keys (scope_key text NOT NULL, idempotency_key text NOT NULL, request_hash char(64) NOT NULL, response jsonb NOT NULL, expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT NOW(), PRIMARY KEY (scope_key,idempotency_key))",
      "CREATE INDEX IF NOT EXISTS ultron_idempotency_expiry_idx ON ultron_idempotency_keys (expires_at)"
    ]
  },
  {
    version: 10,
    name: "ordered_authoritative_audit_stream",
    statements: [
      "ALTER TABLE ultron_audit ADD COLUMN IF NOT EXISTS sequence_id bigint",
      "CREATE SEQUENCE IF NOT EXISTS ultron_audit_sequence_id_seq",
      "WITH ordered AS (SELECT id,nextval('ultron_audit_sequence_id_seq') AS seq FROM ultron_audit WHERE sequence_id IS NULL ORDER BY created_at,id) UPDATE ultron_audit target SET sequence_id=ordered.seq FROM ordered WHERE target.id=ordered.id",
      "SELECT setval('ultron_audit_sequence_id_seq',COALESCE((SELECT MAX(sequence_id) FROM ultron_audit),0)+1,false)",
      "ALTER TABLE ultron_audit ALTER COLUMN sequence_id SET DEFAULT nextval('ultron_audit_sequence_id_seq')",
      "ALTER TABLE ultron_audit ALTER COLUMN sequence_id SET NOT NULL",
      "CREATE UNIQUE INDEX IF NOT EXISTS ultron_audit_sequence_id_idx ON ultron_audit (sequence_id)"
    ]
  },
  {"version":11,"name":"session_scoped_agent_learning_memory","statements":["CREATE TABLE IF NOT EXISTS ultron_agent_memories (id text PRIMARY KEY, source_run_id text NOT NULL UNIQUE, owner_session_hash char(64) NOT NULL, title text NOT NULL, content text NOT NULL, review_status text NOT NULL CHECK (review_status IN ('pending_review','approved','rejected')), review_completeness text NOT NULL, created_at timestamptz NOT NULL DEFAULT NOW(), updated_at timestamptz NOT NULL DEFAULT NOW(), reviewed_at timestamptz, expires_at timestamptz)","CREATE INDEX IF NOT EXISTS ultron_agent_memories_owner_status_created_idx ON ultron_agent_memories (owner_session_hash, review_status, created_at DESC)","CREATE INDEX IF NOT EXISTS ultron_agent_memories_approved_expiry_idx ON ultron_agent_memories (owner_session_hash, expires_at) WHERE review_status='approved'"]}
  ,{"version":12,"name":"registered_android_companion_devices","statements":[
    "CREATE TABLE IF NOT EXISTS ultron_device_pairing_challenges (id uuid PRIMARY KEY, challenge_hash char(64) NOT NULL, owner_id text NOT NULL, attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5), expires_at timestamptz NOT NULL, consumed_at timestamptz, created_at timestamptz NOT NULL DEFAULT NOW())",
    "CREATE INDEX IF NOT EXISTS ultron_device_pairing_challenge_expiry_idx ON ultron_device_pairing_challenges (expires_at)",
    "CREATE TABLE IF NOT EXISTS ultron_devices (device_id uuid PRIMARY KEY, owner_id text NOT NULL, public_key_der text NOT NULL, public_key_fingerprint char(64) NOT NULL, device_name text NOT NULL DEFAULT 'Android companion', status text NOT NULL CHECK (status IN ('registered','revoked')), created_at timestamptz NOT NULL DEFAULT NOW(), last_seen_at timestamptz, revoked_at timestamptz, UNIQUE (owner_id,public_key_fingerprint))",
    "CREATE INDEX IF NOT EXISTS ultron_devices_owner_status_created_idx ON ultron_devices (owner_id,status,created_at DESC)"
  ]},
  {"version":13,"name":"privacy_minimal_webhook_deduplication","statements":[
    "CREATE TABLE IF NOT EXISTS ultron_webhook_events (provider text NOT NULL, payload_digest char(64) NOT NULL, event_count integer NOT NULL DEFAULT 0 CHECK (event_count BETWEEN 0 AND 500), received_at timestamptz NOT NULL DEFAULT NOW(), PRIMARY KEY (provider,payload_digest))",
    "CREATE INDEX IF NOT EXISTS ultron_webhook_events_received_idx ON ultron_webhook_events (received_at DESC)"
  ]}
  ,{"version":14,"name":"one_time_external_action_approval_claims","statements":[
    "CREATE TABLE IF NOT EXISTS ultron_external_action_claims (approval_id text PRIMARY KEY, owner_id text NOT NULL, owner_session_hash char(64) NOT NULL, capability_id text NOT NULL, action_digest char(64) NOT NULL, claimed_at timestamptz NOT NULL DEFAULT NOW())",
    "CREATE INDEX IF NOT EXISTS ultron_external_action_claims_owner_idx ON ultron_external_action_claims (owner_id,claimed_at DESC)"
  ]},
  {"version":15,"name":"session_scoped_whatsapp_recipient_opt_ins","statements":[
    "CREATE TABLE IF NOT EXISTS ultron_whatsapp_opt_ins (id uuid PRIMARY KEY, owner_id text NOT NULL, owner_session_hash char(64) NOT NULL, recipient_hash char(64) NOT NULL, consent_method text NOT NULL CHECK (consent_method IN ('web_form','written_message','verbal')), evidence_ref text NOT NULL CHECK (char_length(evidence_ref) BETWEEN 5 AND 200), verified_at timestamptz NOT NULL DEFAULT NOW(), revoked_at timestamptz)",
    "CREATE INDEX IF NOT EXISTS ultron_whatsapp_opt_ins_lookup_idx ON ultron_whatsapp_opt_ins (owner_id,owner_session_hash,recipient_hash,verified_at DESC) WHERE revoked_at IS NULL"
  ]}
]; 

async function runMigrations(pool) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [74190826]);
    await client.query("CREATE TABLE IF NOT EXISTS ultron_schema_migrations (version integer PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT NOW())");
    const result = await client.query("SELECT version FROM ultron_schema_migrations");
    const applied = new Set(result.rows.map(row => Number(row.version)));
    for (const migration of MIGRATIONS) {
      if (applied.has(migration.version)) continue;
      for (const statement of migration.statements) await client.query(statement);
      await client.query("INSERT INTO ultron_schema_migrations (version,name) VALUES ($1,$2)", [migration.version, migration.name]);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

function asDate(value) {
  const date = value ? new Date(value) : new Date();
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

async function replaceRows(client, table, rows, columns, valuesFor) {
  await client.query("DELETE FROM " + table);
  for (const item of rows) {
    const values = valuesFor(item);
    const placeholders = values.map((_, index) => "$" + (index + 1)).join(",");
    await client.query(
      "INSERT INTO " + table + " (" + columns.join(",") + ") VALUES (" + placeholders + ") ON CONFLICT (id) DO UPDATE SET " + columns.slice(1).map(column => column + "=EXCLUDED." + column).join(","),
      values
    );
  }
}

async function appendAuditProjection(client, events) {
  if (!Array.isArray(events) || !events.length) return;
  // Serialize every audit writer across all application instances. Rebuild each new
  // record against the database head rather than trusting an instance-local hash.
  await client.query("SELECT pg_advisory_xact_lock($1)", [74190828]);
  const headResult = await client.query("SELECT payload FROM ultron_audit ORDER BY sequence_id DESC LIMIT 1 FOR UPDATE");
  let head = headResult.rows && headResult.rows[0] && headResult.rows[0].payload;
  const ordered = [...events].filter(item => item && item.id).sort((a,b) => {
    const delta = new Date(a.at || a.createdAt || 0).getTime() - new Date(b.at || b.createdAt || 0).getTime();
    return (Number.isFinite(delta) ? delta : 0) || String(a.id).localeCompare(String(b.id));
  });
  for (const item of ordered) {
    const record = auditLog.createAuditEvent({
      id: String(item.id),
      ...item,
      id: String(item.id),
      event: item.event,
      detail: item.detail,
      at: item.at || item.createdAt
    }, head && head.version === 1 ? head.hash : null);
    const inserted = await client.query(
      "INSERT INTO ultron_audit (id,payload,event,created_at) VALUES ($1,$2::jsonb,$3,$4) ON CONFLICT (id) DO NOTHING RETURNING id",
      [record.id, JSON.stringify(record), record.event, asDate(record.at)]
    );
    if (inserted.rowCount) head = record;
  }
}

async function syncProjection(client, state) {
  // Approval rows are authoritative and are mutated only through approval-repository transactions.
  await replaceRows(client, "ultron_tasks", state.tasks || [], ["id","payload","status","priority","created_at","updated_at"],
    item => [String(item.id), JSON.stringify(item), String(item.status || "queued"), String(item.priority || "normal"), asDate(item.createdAt), asDate(item.updatedAt || item.createdAt)]);
  await replaceRows(client, "ultron_memories", state.memories || [], ["id","payload","category","created_at","title","source","context","source_ref","tags","importance","pinned","updated_at"],
    item => [String(item.id), JSON.stringify(item), String(item.category || "fact"), asDate(item.createdAt), String(item.title || ""), String(item.source || "operator"), String(item.context || ""), String(item.sourceRef || ""), Array.isArray(item.tags) ? item.tags : [], String(item.importance || "normal"), item.pinned === true, asDate(item.updatedAt || item.createdAt)]);
  await appendAuditProjection(client, state.audit || []);
}

module.exports = { runMigrations, syncProjection, appendAuditProjection, MIGRATIONS };
