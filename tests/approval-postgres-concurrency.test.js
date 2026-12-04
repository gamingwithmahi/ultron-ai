"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { Pool } = require("pg");
const approvalPolicy = require("../lib/approval-policy");
const approvalRepository = require("../lib/approval-repository");

const databaseUrl = process.env.ULTRON_TEST_DATABASE_URL || "";

test("PostgreSQL serializes concurrent one-time approval claims", {
  skip: !databaseUrl && "ULTRON_TEST_DATABASE_URL is not configured; real PostgreSQL integration test skipped"
}, async t => {
  const schema = "ultron_claim_test_" + crypto.randomBytes(8).toString("hex");
  const adminPool = new Pool({ connectionString: databaseUrl, max: 2, connectionTimeoutMillis: 5000 });
  let testPool;
  try {
    await adminPool.query('CREATE SCHEMA "' + schema + '"');
    testPool = new Pool({ connectionString: databaseUrl, max: 4, connectionTimeoutMillis: 5000 });
    const pool = {
      connect: async () => {
        const client = await testPool.connect();
        try {
          await client.query('SET search_path TO "' + schema + '"');
          return client;
        } catch (error) {
          client.release();
          throw error;
        }
      }
    };

    const setup = await pool.connect();
    try {
      await setup.query(`
        CREATE TABLE ultron_approvals (
          id text PRIMARY KEY,
          payload jsonb NOT NULL,
          revision integer NOT NULL,
          updated_at timestamptz NOT NULL DEFAULT NOW()
        );
        CREATE TABLE ultron_external_action_claims (
          approval_id text PRIMARY KEY,
          owner_id text NOT NULL,
          owner_session_hash char(64) NOT NULL,
          capability_id text NOT NULL,
          action_digest char(64) NOT NULL
        );
        CREATE TABLE ultron_audit (
          sequence_id bigserial PRIMARY KEY,
          id text NOT NULL UNIQUE,
          payload jsonb NOT NULL,
          event text NOT NULL,
          created_at timestamptz NOT NULL
        );
      `);

      const now = new Date();
      const sessionId = "postgres-concurrency-integration-session";
      const item = approvalPolicy.createApprovalRecord({
        title: "PostgreSQL concurrent claim",
        details: "Verify a real PostgreSQL row lock permits one one-time claim only.",
        actionType: "send_message",
        risk: "high",
        capabilityId: "gmail.send",
        target: "person@example.com",
        actionPayload: { to: "person@example.com", subject: "Approved", body: "Exact body" }
      }, now, "operator", sessionId).value;
      approvalPolicy.reviewApproval(item, "approved", now, "operator", "operator", sessionId);
      await setup.query(
        "INSERT INTO ultron_approvals (id,payload,revision) VALUES ($1,$2::jsonb,1)",
        [item.id, JSON.stringify(item)]
      );

      const persistedBeforeRace = await setup.query("SELECT payload FROM ultron_approvals WHERE id=$1", [item.id]);
      const digest = approvalRepository.externalActionDigest(persistedBeforeRace.rows[0].payload);
      let connected = 0;
      let releaseBothConnections;
      const bothConnectionsReady = new Promise(resolve => { releaseBothConnections = resolve; });
      const racePool = {
        connect: async () => {
          const client = await testPool.connect();
          connected += 1;
          if (connected === 2) releaseBothConnections();
          await bothConnectionsReady;
          try {
            await client.query("SET search_path TO \"" + schema + "\"");
            return client;
          } catch (error) {
            client.release();
            throw error;
          }
        }
      };
      const attempt = () => approvalRepository.claimApprovedAction(racePool, {
        id: item.id,
        operatorId: "operator",
        sessionId,
        capabilityId: "gmail.send",
        actionDigest: digest,
        now
      });
      const results = await Promise.all([attempt(), attempt()]);
      assert.equal(results.filter(result => result.ok).length, 1, "exactly one concurrent caller must claim; results=" + JSON.stringify(results));
      assert.equal(results.filter(result => !result.ok && result.status === 409).length, 1, "the other caller must receive a conflict");

      const persisted = await setup.query("SELECT payload,revision FROM ultron_approvals WHERE id=$1", [item.id]);
      const claims = await setup.query("SELECT approval_id FROM ultron_external_action_claims WHERE approval_id=$1", [item.id]);
      const audit = await setup.query("SELECT event FROM ultron_audit WHERE event='approval.execution_claimed'");
      assert.equal(persisted.rowCount, 1);
      assert.equal(persisted.rows[0].payload.executionStatus, "claimed");
      assert.equal(persisted.rows[0].payload.executionEnabled, false);
      assert.equal(persisted.rows[0].revision, 2);
      assert.equal(claims.rowCount, 1, "the database must contain exactly one durable claim");
      assert.equal(audit.rowCount, 1, "the winning claim must append exactly one audit event");
    } finally {
      setup.release();
    }
  } finally {
    if (testPool) await testPool.end();
    await adminPool.query('DROP SCHEMA IF EXISTS "' + schema + '" CASCADE');
    await adminPool.end();
  }
});
