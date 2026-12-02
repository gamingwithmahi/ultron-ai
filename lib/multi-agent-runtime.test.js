"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {runMultiAgentTask,validateGoal,MAX_AGENT_OUTPUT_CHARS} = require("./multi-agent-runtime");

test("validates and bounds operator task input",()=>{
 assert.equal(validateGoal("short").ok,false);
 assert.equal(validateGoal("  Analyze   ULTRON security  ").goal,"Analyze ULTRON security");
 assert.equal(validateGoal("x".repeat(1001)).ok,false);
 assert.equal(validateGoal("x".repeat(1000)).ok,true);
});
test("runs three specialist agents concurrently then asks coordinator to synthesize",async()=>{
 const calls=[];let active=0,maxActive=0;
 const result=await runMultiAgentTask({goal:"Review this application for a secure release",generateReply:async messages=>{
  active++;maxActive=Math.max(active,maxActive);const prompt=messages[0].content;
  await new Promise(resolve=>setTimeout(resolve,5));active--;
  calls.push(prompt);
  return{text:prompt.includes("Coordinator Agent")?"Coordinated report":"Specialist report",model:"mock-model"};
 }});
 assert.equal(maxActive,3);
 assert.equal(calls.length,4);
 assert.equal(result.status,"completed");
 assert.deepEqual(result.agents.map(agent=>agent.id),["research","coding","security"]);
 assert.equal(result.coordinator.result,"Coordinated report");
 assert.equal(result.executionEnabled,false);
 assert.equal(result.externalActionsEnabled,false);
 assert.equal(result.safety.noToolExecution,true);
 assert.ok(result.agents.every(agent=>agent.result.length<=MAX_AGENT_OUTPUT_CHARS));
});
test("retains partial specialist results when one agent fails",async()=>{
 const result=await runMultiAgentTask({goal:"Prepare a security review plan",generateReply:async messages=>{
  if(messages[0].content.includes("Coding Agent"))throw new Error("provider error");
  return{text:messages[0].content.includes("Coordinator Agent")?"Partial synthesis":"Available report"};
 }});
 assert.equal(result.status,"partial");
 assert.equal(result.agents.find(agent=>agent.id==="coding").status,"failed");
 assert.equal(result.agents.filter(agent=>agent.status==="completed").length,2);
 assert.equal(result.coordinator.status,"completed");
});
test("fails closed if every specialist fails and never invokes a provider for invalid input",async()=>{
 let calls=0;
 const invalid=await runMultiAgentTask({goal:"bad",generateReply:async()=>{calls++}});
 assert.ok(invalid.error);assert.equal(calls,0);
 const failed=await runMultiAgentTask({goal:"Run an internal review",generateReply:async()=>{calls++;throw new Error("no provider")}});
 assert.ok(failed.error);assert.equal(calls,3);
});
test("caps specialist output and keeps all external execution disabled",async()=>{
 const result=await runMultiAgentTask({goal:"Plan safe internal testing",generateReply:async messages=>({text:"z".repeat(10000)})});
 assert.equal(result.agents[0].result.length,MAX_AGENT_OUTPUT_CHARS);
 assert.equal(result.executionEnabled,false);assert.equal(result.safety.moneyTransferEnabled,false);
});
