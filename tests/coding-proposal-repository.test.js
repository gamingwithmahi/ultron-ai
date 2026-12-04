"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const policy=require("../lib/coding-agent-policy");
const repository=require("../lib/coding-proposal-repository");
const validInput={title:"Add isolated coding workspace",summary:"Prepare a reviewable coding change with no command execution or direct file writes.",files:[{path:"lib/sample.js",operation:"create",patch:"--- /dev/null\n+++ b/lib/sample.js\n@@ -0,0 +1 @@\n+module.exports = true;\n"}]};
test("creates a proposal bound to the authenticated operator and hashed session",()=>{
 const result=repository.createProposal(validInput,{operatorId:"operator",sessionId:"session-a",policy});
 assert.equal(result.ok,true);assert.equal(result.value.ownerId,"operator");assert.match(result.value.ownerSessionHash,/^[a-f0-9]{64}$/);
 assert.equal(result.value.safety.directWorkspaceWrites,false);assert.equal(result.value.status,"proposal_only");
});
test("lists only the current operator and session and omits patch bodies",()=>{
 const a=repository.createProposal(validInput,{operatorId:"operator",sessionId:"session-a",policy}).value;
 const b=repository.createProposal(validInput,{operatorId:"operator",sessionId:"session-b",policy}).value;
 const c=repository.createProposal(validInput,{operatorId:"other",sessionId:"session-a",policy}).value;
 const visible=repository.listForOwner([a,b,c],{operatorId:"operator",sessionId:"session-a"});
 assert.equal(visible.length,1);assert.equal(visible[0].id,a.id);assert.equal(visible[0].fileCount,1);assert.equal(Object.hasOwn(visible[0],"files"),false);
});
test("proposal detail is inaccessible across session boundaries",()=>{
 const item=repository.createProposal(validInput,{operatorId:"operator",sessionId:"session-a",policy}).value;
 assert.equal(repository.getForOwner([item],item.id,{operatorId:"operator",sessionId:"session-b"}),null);
 assert.equal(repository.getForOwner([item],item.id,{operatorId:"operator",sessionId:"session-a"}).id,item.id);
});
test("proposal collection is bounded and append is immutable",()=>{
 const input=Array.from({length:200},(_,i)=>({id:String(i)}));
 const result=repository.appendBounded(input,{id:"new"});
 assert.equal(result.length,200);assert.equal(result[0].id,"new");assert.equal(input.length,200);assert.equal(input[0].id,"0");
});

test("duplicate proposals are detected only within the same owner session",()=>{
 const a=repository.createProposal(validInput,{operatorId:"operator",sessionId:"session-a",policy}).value;
 assert.equal(repository.findDuplicateForOwner([a],a.digest,{operatorId:"operator",sessionId:"session-a"}).id,a.id);
 assert.equal(repository.findDuplicateForOwner([a],a.digest,{operatorId:"operator",sessionId:"session-b"}),null);
 assert.equal(repository.findDuplicateForOwner([a],a.digest,{operatorId:"other",sessionId:"session-a"}),null);
});
