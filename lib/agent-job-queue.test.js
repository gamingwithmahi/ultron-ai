"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {validateIdempotencyKey,hashGoal,enqueueAgentRun,JOB_TYPE,MAX_ATTEMPTS}=require("./agent-job-queue");
test("Agent queue validates bounded idempotency keys",()=>{
 assert.equal(validateIdempotencyKey("short").ok,false);
 assert.equal(validateIdempotencyKey("0123456789abcdef").ok,true);
 assert.equal(validateIdempotencyKey("x".repeat(129)).ok,false);
 assert.equal(validateIdempotencyKey("bad key with spaces").ok,false);
});
test("Agent queue request digests are deterministic and goal-sensitive",()=>{
 assert.equal(hashGoal("Review secure release"),hashGoal("Review secure release"));
 assert.notEqual(hashGoal("Review secure release"),hashGoal("Review secure release now"));
 assert.equal(hashGoal("Review secure release").length,64);
});
function fakePool({prior=null}={}){
 const calls=[];const client={query:async(sql,params=[])=>{calls.push({sql,params});
  if(sql.includes("SELECT request_hash,response,expires_at"))return prior?{rowCount:1,rows:[prior]}:{rowCount:0,rows:[]};
  if(sql.includes("INSERT INTO ultron_jobs"))return{rowCount:1,rows:[{id:params[0],job_type:params[1],status:"queued",attempts:0,max_attempts:params[3],created_at:"2026-12-02T00:00:00Z"}]};
  return{rowCount:1,rows:[]};
 },release(){calls.push({sql:"RELEASE"})}};
 return{calls,pool:{connect:async()=>client}};
}
test("Agent queue atomically stores a durable job and 24-hour idempotency record",async()=>{
 const mock=fakePool(),result=await enqueueAgentRun(mock.pool,{goal:"Review this secure application",ownerSessionHash:"a".repeat(64),idempotencyKey:"0123456789abcdef"});
 assert.equal(result.ok,true);assert.equal(result.replayed,false);assert.equal(result.job.jobType,JOB_TYPE);
 assert.ok(mock.calls.some(x=>x.sql==="BEGIN"));assert.ok(mock.calls.some(x=>x.sql.includes("INSERT INTO ultron_jobs")));
 assert.ok(mock.calls.some(x=>x.sql.includes("INSERT INTO ultron_idempotency_keys")));
 assert.ok(mock.calls.some(x=>x.sql==="COMMIT"));assert.equal(result.job.status,"queued");
});
test("same idempotency key replays the original job and changed task conflicts",async()=>{
 const prior={request_hash:hashGoal("Review this secure application"),response:{id:"existing-job",status:"queued",jobType:JOB_TYPE},expires_at:new Date(Date.now()+3600000)};
 const replay=await enqueueAgentRun(fakePool({prior}).pool,{goal:"Review this secure application",ownerSessionHash:"a".repeat(64),idempotencyKey:"0123456789abcdef"});
 assert.equal(replay.ok,true);assert.equal(replay.replayed,true);assert.equal(replay.job.id,"existing-job");
 const conflict=await enqueueAgentRun(fakePool({prior}).pool,{goal:"Review a different application",ownerSessionHash:"a".repeat(64),idempotencyKey:"0123456789abcdef"});
 assert.equal(conflict.ok,false);assert.equal(conflict.status,409);
});
test("Agent queue fails closed without PostgreSQL and does not automatically retry paid model work",async()=>{
 assert.equal((await enqueueAgentRun(null,{})).status,503);
 assert.equal(MAX_ATTEMPTS,1);
});
