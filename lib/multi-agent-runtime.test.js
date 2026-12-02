"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {runMultiAgentTask,validateGoal,MAX_AGENT_OUTPUT_CHARS,MAX_REVIEW_OUTPUT_CHARS,PEER_REVIEWERS}=require("./multi-agent-runtime");
test("validates and bounds operator task input",()=>{
 assert.equal(validateGoal("short").ok,false);assert.equal(validateGoal("  Analyze   ULTRON security  ").goal,"Analyze ULTRON security");
 assert.equal(validateGoal("x".repeat(1001)).ok,false);assert.equal(validateGoal("x".repeat(1000)).ok,true);
});
test("runs three specialists, two independent peer reviews, then coordinator",async()=>{
 const calls=[];let active=0,maxActive=0;
 const result=await runMultiAgentTask({goal:"Review this application for a secure release",generateReply:async messages=>{
  active++;maxActive=Math.max(maxActive,active);const prompt=messages[0].content;await new Promise(resolve=>setTimeout(resolve,5));active--;calls.push(prompt);
  if(prompt.includes("Coordinator Agent"))return{text:"Coordinated report",model:"mock"};
  if(prompt.includes("independent ULTRON peer reviewer"))return{text:"Independent peer review",model:"mock"};
  return{text:"Specialist report",model:"mock"};
 }});
 assert.equal(maxActive,3);assert.equal(calls.length,6);assert.equal(result.status,"completed");
 assert.deepEqual(result.agents.map(x=>x.id),["research","coding","security"]);
 assert.deepEqual(result.peerReviews.map(x=>x.id),PEER_REVIEWERS.map(x=>x.id));
 assert.ok(result.peerReviews.every(x=>x.status==="completed"));assert.equal(result.coordinator.result,"Coordinated report");
 assert.ok(calls.find(x=>x.includes("Coordinator Agent")).includes("RESEARCH-REVIEW REVIEW"));
 assert.equal(result.executionEnabled,false);assert.equal(result.externalActionsEnabled,false);assert.equal(result.safety.noToolExecution,true);
 assert.ok(result.agents.every(x=>x.result.length<=MAX_AGENT_OUTPUT_CHARS));assert.ok(result.peerReviews.every(x=>x.result.length<=MAX_REVIEW_OUTPUT_CHARS));
});
test("retains partial specialists and skips reviews if the target report is unavailable",async()=>{
 const result=await runMultiAgentTask({goal:"Prepare a security review plan",generateReply:async messages=>{
  if(messages[0].content.includes("Coding Agent"))throw Error("provider error");
  return{text:messages[0].content.includes("Coordinator Agent")?"Partial synthesis":"Available report"};
 }});
 assert.equal(result.status,"partial");assert.equal(result.agents.find(x=>x.id==="coding").status,"failed");
 assert.ok(result.peerReviews.every(x=>x.status==="skipped"));assert.equal(result.coordinator.status,"completed");
});
test("preserves findings if peer review and coordinator fail",async()=>{
 const result=await runMultiAgentTask({goal:"Review the internal architecture safely",generateReply:async messages=>{
  const p=messages[0].content;if(p.includes("independent ULTRON peer reviewer")||p.includes("Coordinator Agent"))throw Error("provider unavailable");
  return{text:"Specialist findings"};
 }});
 assert.equal(result.status,"partial");assert.ok(result.agents.every(x=>x.status==="completed"));
 assert.ok(result.peerReviews.every(x=>x.status==="failed"));assert.equal(result.coordinator.status,"failed");
});
test("fails closed if every specialist fails and never invokes provider for invalid input",async()=>{
 let calls=0;const invalid=await runMultiAgentTask({goal:"bad",generateReply:async()=>{calls++}});
 assert.ok(invalid.error);assert.equal(calls,0);
 const failed=await runMultiAgentTask({goal:"Run an internal review",generateReply:async()=>{calls++;throw Error("no provider")}});
 assert.ok(failed.error);assert.equal(calls,3);
});
test("caps specialist and reviewer output and keeps execution disabled",async()=>{
 const result=await runMultiAgentTask({goal:"Plan safe internal testing",generateReply:async()=>({text:"z".repeat(10000)})});
 assert.equal(result.agents[0].result.length,MAX_AGENT_OUTPUT_CHARS);assert.equal(result.peerReviews[0].result.length,MAX_REVIEW_OUTPUT_CHARS);
 assert.equal(result.executionEnabled,false);assert.equal(result.safety.moneyTransferEnabled,false);
});
