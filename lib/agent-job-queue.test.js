"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {validateIdempotencyKey,hashGoal,JOB_TYPE,MAX_ATTEMPTS}=require("./agent-job-queue");
test("Agent queue validates idempotency keys and prevents unbounded identifiers",()=>{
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
test("Agent queue is isolated to internal specialist work and avoids automatic retries",()=>{
 assert.equal(JOB_TYPE,"agent.multi_run");assert.equal(MAX_ATTEMPTS,1);
});
