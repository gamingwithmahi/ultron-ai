"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {enqueueApprovalSlaScan,createApprovalSlaScheduler,SCAN_JOB_ID}=require("../lib/approval-sla-scheduler");
test("SLA scan enqueue uses stable id and requeues only terminal jobs",async()=>{const calls=[];const pool={query:async(sql,params)=>{calls.push({sql,params});return{rowCount:1}}};assert.equal(await enqueueApprovalSlaScan(pool),true);assert.equal(calls[0].params[0],SCAN_JOB_ID);assert.match(calls[0].sql,/ON CONFLICT \(id\) DO UPDATE/);assert.match(calls[0].sql,/status IN \('completed','failed'\)/)});
test("SLA scheduler requires PostgreSQL",()=>assert.throws(()=>createApprovalSlaScheduler({pool:null}),/PostgreSQL/));
test("SLA scheduler starts once and stops cleanly",async()=>{let calls=0;const scheduler=createApprovalSlaScheduler({pool:{query:async()=>{calls++;return{rowCount:1}}},intervalMs:60000,logger:{error(){}}});scheduler.start();scheduler.start();await new Promise(resolve=>setImmediate(resolve));await scheduler.stop();assert.equal(calls,1)});
