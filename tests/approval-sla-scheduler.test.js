"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {enqueueApprovalSlaScan,createApprovalSlaScheduler,SCAN_JOB_ID}=require("../lib/approval-sla-scheduler");
test("SLA scan enqueue uses stable id and requeues only terminal jobs",async()=>{const calls=[];const pool={query:async(sql,params)=>{calls.push({sql,params});return{rowCount:1}}};assert.equal(await enqueueApprovalSlaScan(pool),true);assert.equal(calls[0].params[0],SCAN_JOB_ID);assert.match(calls[0].sql,/ON CONFLICT \(id\) DO UPDATE/);assert.match(calls[0].sql,/status IN \('completed','failed'\)/)});
test("SLA scheduler requires PostgreSQL",()=>assert.throws(()=>createApprovalSlaScheduler({pool:null}),/PostgreSQL/));
test("SLA scheduler starts once and stops cleanly",async()=>{let calls=0;const scheduler=createApprovalSlaScheduler({pool:{query:async()=>{calls++;return{rowCount:1}}},intervalMs:60000,logger:{error(){}}});scheduler.start();scheduler.start();await new Promise(resolve=>setImmediate(resolve));await scheduler.stop();assert.equal(calls,1)});

test("SLA scan applies risk-based escalation and prunes a bounded batch of expired idempotency keys",async()=>{
 const {JOB_TYPES}=require("../lib/job-worker.js");
 const statements=[];
 const client={query:async sql=>{statements.push(sql);return{rowCount:sql.startsWith("WITH expired AS")?17:0}}};
 const result=await JOB_TYPES["approval.sla_scan"](client);
 assert.equal(result.createdEvents,0);
 assert.equal(result.removedExpiredIdempotencyKeys,17);
 assert.equal(statements.length,2);
 const slaSql=statements[0];
 assert.match(slaSql,/INTERVAL '15 minutes'/);
 assert.match(slaSql,/INTERVAL '1 hour'/);
 assert.match(slaSql,/INTERVAL '4 hours'/);
 assert.match(slaSql,/INTERVAL '24 hours'/);
 assert.ok(slaSql.includes("ON CONFLICT (approval_id,event_type,escalation_level) DO NOTHING"));
 const cleanupSql=statements[1];
 assert.match(cleanupSql,/expires_at<=NOW\(\)/);
 assert.match(cleanupSql,/ORDER BY expires_at LIMIT 500 FOR UPDATE SKIP LOCKED/);
 assert.match(cleanupSql,/DELETE FROM ultron_idempotency_keys/);
});
