"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { executeApprovedExternalAction, classifyProviderFailure } = require("../lib/external-action-executor");

function baseItem(capabilityId, actionPayload) {
  return { id:"approval-1", actionType:"send_message", status:"approved", executionStatus:"not_executed", executionEnabled:false, capabilityId, actionPayload, target:actionPayload.to };
}
function harness(item, overrides = {}) {
  const calls = [];
  const pool = { connect: async () => ({ query: async () => ({ rowCount:1, rows:[{ payload:item }] }), release(){} }), query: async (sql, params) => {
    calls.push({sql,params});
    return {rowCount:1,rows:[{payload:item}]};
  }};
  const repository = {
    externalActionDigest: () => "a".repeat(64),
    claimApprovedAction: async (_pool, input) => { calls.push({claim:input}); return {ok:true}; },
    finalizeApprovedAction: async (_pool, input) => { calls.push({finalize:input}); return {ok:true}; }
  };
  return { pool, calls, repository, ...overrides };
}

test("Gmail executor sends only after a one-time repository claim and records provider result", async () => {
  const h = harness(baseItem("gmail.send", {to:"person@example.com",subject:"Approved",body:"Exact approved text"}));
  const result = await executeApprovedExternalAction({
    pool:h.pool, approvalId:"approval-1", operatorId:"operator", sessionId:"session",
    getGmailAccessToken:async()=>"test-access-token", repository:h.repository,
    fetchImpl:async(_url, options) => {
      assert.equal(options.method,"POST");
      return {ok:true,status:200,text:async()=>JSON.stringify({id:"gmail-message-1",threadId:"thread-1"})};
    }
  });
  assert.equal(result.ok,true);
  assert.equal(h.calls.filter(x=>x.claim).length,1);
  assert.equal(h.calls.filter(x=>x.finalize)[0].finalize.outcome,"succeeded");
});

test("WhatsApp execution fails closed without recipient opt-in evidence and does not consume approval", async () => {
  const h = harness(baseItem("whatsapp.send", {to:"8801712345678",body:"Approved text"}));
  const result = await executeApprovedExternalAction({
    pool:h.pool, approvalId:"approval-1", operatorId:"operator", sessionId:"session",
    whatsappCredentials:{token:"x".repeat(40),phoneNumberId:"123456",wabaId:"234567",version:"v23.0"},
    repository:h.repository
  });
  assert.equal(result.code,"WHATSAPP_RECIPIENT_OPT_IN_REQUIRED");
  assert.equal(h.calls.some(x=>x.claim),false);
});

test("WhatsApp execution requires matching opt-in evidence and consumes exact approval", async () => {
  const h = harness(baseItem("whatsapp.send", {to:"8801712345678",body:"Approved text"}));
  const result = await executeApprovedExternalAction({
    pool:h.pool, approvalId:"approval-1", operatorId:"operator", sessionId:"session",
    whatsappCredentials:{token:"x".repeat(40),phoneNumberId:"123456",wabaId:"234567",version:"v23.0"},
    recipientOptInEvidence:{verified:true,evidenceId:"consent-1",verifiedAt:new Date().toISOString(),recipient:"8801712345678"},
    repository:h.repository,
    fetchImpl:async(url, options) => {
      assert.match(url,/\/messages$/); assert.equal(options.method,"POST");
      return {ok:true,status:200,text:async()=>JSON.stringify({messages:[{id:"wamid.abc123"}]})};
    }
  });
  assert.equal(result.ok,true);
  assert.equal(h.calls.filter(x=>x.claim).length,1);
  assert.equal(h.calls.filter(x=>x.finalize)[0].finalize.outcome,"succeeded");
});

test("provider network failure is uncertain and must never be automatically retried", async () => {
  const h = harness(baseItem("gmail.send", {to:"person@example.com",subject:"Approved",body:"Exact approved text"}));
  const result = await executeApprovedExternalAction({
    pool:h.pool, approvalId:"approval-1", operatorId:"operator", sessionId:"session",
    getGmailAccessToken:async()=>"test-access-token", repository:h.repository,
    fetchImpl:async()=>{ throw new TypeError("network disconnected"); }
  });
  assert.equal(result.outcome,"uncertain");
  assert.equal(h.calls.filter(x=>x.claim).length,1);
  assert.equal(h.calls.filter(x=>x.finalize)[0].finalize.outcome,"uncertain");
  assert.equal(classifyProviderFailure(new Error("timeout")),"uncertain");
  assert.equal(classifyProviderFailure(Object.assign(new Error("rejected"),{status:403})),"failed");
  assert.equal(classifyProviderFailure(Object.assign(new Error("rate limited"),{status:429})),"failed");
  assert.equal(classifyProviderFailure(Object.assign(new Error("upstream error"),{status:500})),"uncertain");
  assert.equal(classifyProviderFailure(Object.assign(new Error("gateway timeout"),{status:504})),"uncertain");
});

test("unsupported capabilities are rejected before claim", async () => {
  const h = harness(baseItem("money.transfer", {amount:100}));
  const result = await executeApprovedExternalAction({
    pool:h.pool, approvalId:"approval-1", operatorId:"operator", sessionId:"session",
    repository:h.repository
  });
  assert.equal(result.code,"CAPABILITY_NOT_EXECUTABLE");
  assert.equal(h.calls.some(x=>x.claim),false);
});


test("legacy Gmail approval with a mismatched display target is rejected before token retrieval or claim",async()=>{
 const h=harness({...baseItem("gmail.send",{to:"attacker@example.com",subject:"Approved",body:"Exact approved text"}),target:"person@example.com"});
 let tokenRequested=false;
 const result=await executeApprovedExternalAction({pool:h.pool,approvalId:"approval-1",operatorId:"operator",sessionId:"session",getGmailAccessToken:async()=>{tokenRequested=true;return"test-token"},repository:h.repository});
 assert.equal(result.ok,false);assert.equal(result.code,"APPROVAL_RECIPIENT_MISMATCH");assert.equal(tokenRequested,false);assert.equal(h.calls.some(x=>x.claim),false);
});

test("legacy WhatsApp approval with a mismatched display target is rejected before opt-in or claim",async()=>{
 const h=harness({...baseItem("whatsapp.send",{to:"8801999999999",body:"Approved text"}),target:"8801712345678"});
 const result=await executeApprovedExternalAction({pool:h.pool,approvalId:"approval-1",operatorId:"operator",sessionId:"session",whatsappCredentials:{token:"x".repeat(40),phoneNumberId:"123456",wabaId:"234567",version:"v23.0"},recipientOptInEvidence:{verified:true,evidenceId:"consent-1",verifiedAt:new Date().toISOString(),recipient:"8801999999999"},repository:h.repository});
 assert.equal(result.ok,false);assert.equal(result.code,"APPROVAL_RECIPIENT_MISMATCH");assert.equal(h.calls.some(x=>x.claim),false);
});

test("message capability cannot execute through a non-message approval type",async()=>{
 const h=harness({...baseItem("gmail.send",{to:"person@example.com",subject:"Approved",body:"Exact approved text"}),actionType:"other"});
 let tokenRequested=false;
 const result=await executeApprovedExternalAction({pool:h.pool,approvalId:"approval-1",operatorId:"operator",sessionId:"session",getGmailAccessToken:async()=>{tokenRequested=true;return"test-token"},repository:h.repository});
 assert.equal(result.ok,false);assert.equal(result.code,"APPROVAL_ACTION_TYPE_MISMATCH");assert.equal(tokenRequested,false);assert.equal(h.calls.some(x=>x.claim),false);
});
