"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const repository=require("../lib/approval-repository");
const policy=require("../lib/approval-policy");

function poolWith(handler){
 const calls=[];
 const client={query:async(sql,params)=>{calls.push({sql,params});return handler(sql,params,calls)},release(){calls.push({sql:"RELEASE"})}};
 return{calls,pool:{connect:async()=>client,query:async(sql,params)=>handler(sql,params,calls)}};
}

test("approval create takes a transaction-scoped queue lock before enforcing the pending limit",async()=>{
 const {pool,calls}=poolWith(async sql=>{
  if(sql.includes("COUNT(*)"))return{rows:[{count:0}]};
  return{rowCount:1,rows:[]};
 });
 const item=policy.createApprovalRecord({title:"Review draft",details:"Review exact draft before any external action.",actionType:"send_message",risk:"medium"},new Date(),"operator","session").value;
 const result=await repository.createApproval(pool,item);
 assert.equal(result.ok,true);
 assert.equal(result.auditEvent.approvalId,item.id);
 assert.equal(result.auditEvent.actorId,"operator");
 assert.equal(result.auditEvent.actorSessionHash,item.ownerSessionId);
 assert.equal(result.auditEvent.actionType,item.actionType);
 assert.equal(result.auditEvent.risk,item.risk);
 assert.equal(result.auditEvent.requestDigest,item.requestDigest);
 assert.ok(calls.findIndex(x=>x.sql==="BEGIN")<calls.findIndex(x=>x.sql.includes("pg_advisory_xact_lock")));
 assert.ok(calls.some(x=>x.sql.includes("INSERT INTO ultron_approvals")));
 assert.ok(calls.some(x=>x.sql==="COMMIT"));
});

test("approval queue limit is checked inside the same serialized transaction",async()=>{
 const {pool,calls}=poolWith(async sql=>sql.includes("SELECT payload FROM ultron_approvals WHERE status='pending'")?{rows:Array.from({length:50},()=>({payload:{status:"pending",createdAt:new Date().toISOString(),expiresAt:new Date(Date.now()+3600000).toISOString()}}))}:{rowCount:1,rows:[]});
 const item=policy.createApprovalRecord({title:"Review draft",details:"Review exact draft before any external action.",actionType:"send_message",risk:"medium"}).value;
 const result=await repository.createApproval(pool,item);
 assert.equal(result.ok,false);
 assert.equal(result.status,429);
 assert.ok(calls.some(x=>x.sql==="ROLLBACK"));
 assert.equal(calls.some(x=>x.sql.includes("INSERT INTO ultron_approvals")),false);
});

test("approval review locks the authoritative row and performs a revision-checked update",async()=>{
 const now=new Date("2026-11-30T12:00:00.000Z");
 const item=policy.createApprovalRecord({title:"Review draft",details:"Review exact draft before any external action.",actionType:"send_message",risk:"medium"},now,"operator","session-alpha").value;
 const {pool,calls}=poolWith(async(sql)=> {
  if(sql.includes("SELECT payload,revision"))return{rowCount:1,rows:[{payload:structuredClone(item),revision:3}]};
  if(sql.includes("UPDATE ultron_approvals"))return{rowCount:1,rows:[{revision:4}]};
  return{rowCount:1,rows:[]};
 });
 const result=await repository.reviewApproval(pool,{id:item.id,decision:"approved",operatorId:"operator",sessionId:"session-alpha",now});
 assert.equal(result.ok,true);
 assert.equal(result.value.status,"approved");
 assert.equal(result.value.executionEnabled,false);
 assert.equal(result.value.executionStatus,"not_executed");
 assert.ok(calls.some(x=>/FOR UPDATE/.test(x.sql)));
 assert.ok(calls.some(x=>/revision=revision\+1/.test(x.sql)));
});

test("approval review rejects a different authenticated session without updating the row",async()=>{
 const item=policy.createApprovalRecord({title:"Review draft",details:"Review exact draft before any external action.",actionType:"send_message",risk:"medium"},new Date(),"operator","session-alpha").value;
 const {pool,calls}=poolWith(async(sql)=>sql.includes("SELECT payload,revision")?{rowCount:1,rows:[{payload:structuredClone(item),revision:1}]}:{rowCount:1,rows:[]});
 const result=await repository.reviewApproval(pool,{id:item.id,decision:"approved",operatorId:"operator",sessionId:"session-beta"});
 assert.equal(result.ok,false);
 assert.equal(result.status,409);
 assert.match(result.error,/different authenticated session/i);
 assert.equal(calls.some(x=>x.sql.includes("UPDATE ultron_approvals")),false);
});

test("approval review returns conflict if revision-checked update affects no row",async()=>{
 const item=policy.createApprovalRecord({title:"Review draft",details:"Review exact draft before any external action.",actionType:"send_message",risk:"medium"}).value;
 const {pool}=poolWith(async(sql)=> {
  if(sql.includes("SELECT payload,revision"))return{rowCount:1,rows:[{payload:structuredClone(item),revision:8}]};
  if(sql.includes("UPDATE ultron_approvals"))return{rowCount:0,rows:[]};
  return{rowCount:1,rows:[]};
 });
 const result=await repository.reviewApproval(pool,{id:item.id,decision:"rejected",operatorId:"operator",sessionId:""});
 assert.equal(result.ok,false);
 assert.equal(result.status,409);
});


test("approval creation replays an identical idempotency key without inserting twice",async()=>{
 const item=policy.createApprovalRecord({title:"Send approved draft",details:"Review the exact draft before any send action.",actionType:"send_message",risk:"high"},new Date(),"operator","session").value;
 const calls=[];
 const client={query:async(sql,params)=>{calls.push({sql,params});if(sql.includes("SELECT request_hash,response,expires_at"))return{rowCount:1,rows:[{request_hash:item.requestDigest,response:item,expires_at:new Date(Date.now()+3600000)}]};return{rowCount:1,rows:[]}},release(){}};
 const result=await repository.createApproval({connect:async()=>client},item,{key:"request-key-00000001",scope:"approval-create:session",requestHash:item.requestDigest});
 assert.equal(result.ok,true);assert.equal(result.replayed,true);assert.equal(result.value.id,item.id);
 assert.equal(calls.some(x=>x.sql.includes("INSERT INTO ultron_approvals")),false);
});

test("approval creation deduplicates identical pending requests without an idempotency header",async()=>{
 const now=new Date();
 const item=policy.createApprovalRecord({title:"Send approved draft",details:"Review the exact draft before any send action.",actionType:"send_message",risk:"high"},now,"operator","session").value;
 const duplicate=structuredClone(item);duplicate.id="existing-request";
 const calls=[];
 const client={query:async(sql,params)=>{
  calls.push({sql,params});
  if(sql.includes("SELECT payload FROM ultron_approvals WHERE owner_id=") )return{rowCount:1,rows:[{payload:duplicate}]};
  return{rowCount:1,rows:[]};
 },release(){}};
 const result=await repository.createApproval({connect:async()=>client},item,null);
 assert.equal(result.ok,true);
 assert.equal(result.replayed,true);
 assert.equal(result.duplicate,true);
 assert.equal(result.value.id,"existing-request");
 assert.equal(calls.some(x=>x.sql.includes("INSERT INTO ultron_approvals")),false);
 assert.equal(calls.some(x=>x.sql.includes("approval.created")),false);
});

test("semantic duplicate stores the idempotency key and exact replay response",async()=>{
 const now=new Date();
 const item=policy.createApprovalRecord({title:"Send approved draft",details:"Review the exact draft before any send action.",actionType:"send_message",risk:"high"},now,"operator","session").value;
 const duplicate=structuredClone(item);duplicate.id="existing-pending-approval";
 const statements=[];
 const client={query:async(sql,params)=>{
  statements.push({sql,params});
  if(sql.includes("SELECT request_hash,response,expires_at"))return{rowCount:0,rows:[]};
  if(sql.includes("SELECT payload FROM ultron_approvals WHERE owner_id="))return{rowCount:1,rows:[{payload:duplicate}]};
  return{rowCount:1,rows:[]};
 },release(){}};
 const key={key:"semantic-duplicate-key-01",scope:"approval-create:owner-session",requestHash:item.requestDigest};
 const result=await repository.createApproval({connect:async()=>client},item,key);
 assert.equal(result.ok,true);
 assert.equal(result.replayed,true);
 assert.equal(result.duplicate,true);
 assert.equal(result.value.id,duplicate.id);
 const saved=statements.find(x=>x.sql.includes("INSERT INTO ultron_idempotency_keys"));
 assert.ok(saved,"semantic duplicate must persist its idempotency key");
 assert.equal(saved.params[0],key.scope);
 assert.equal(saved.params[1],key.key);
 assert.equal(saved.params[2],key.requestHash);
 assert.deepEqual(JSON.parse(saved.params[3]),duplicate);
 assert.equal(statements.some(x=>x.sql.includes("INSERT INTO ultron_approvals")),false);
});

test("approval idempotency rejects reuse of a key with a different request digest",async()=>{
 const item=policy.createApprovalRecord({title:"Send approved draft",details:"Review the exact draft before any send action.",actionType:"send_message",risk:"high"},new Date(),"operator","session").value;
 const client={query:async sql=>sql.includes("SELECT request_hash,response,expires_at")?{rowCount:1,rows:[{request_hash:"f".repeat(64),response:item,expires_at:new Date(Date.now()+3600000)}]}:{rowCount:1,rows:[]},release(){}};
 const result=await repository.createApproval({connect:async()=>client},item,{key:"request-key-00000002",scope:"approval-create:session",requestHash:item.requestDigest});
 assert.equal(result.ok,false);assert.equal(result.status,409);
});


test("approval listing scopes strictly to exact operator and session ownership",async()=>{
 let queryText="";
 const pool={query:async(sql)=>{queryText=sql;return{rows:[]}}};
 await repository.listForSession(pool,"operator","a".repeat(64));
 assert.match(queryText,/owner_id=\$1 AND owner_session_hash=\$2/);
 assert.doesNotMatch(queryText,/IS NULL/);
});

test("approval creation commits its audit record in the same transaction",async()=>{
 const statements=[];
 const item=policy.createApprovalRecord({title:"Review transaction",details:"Check the durable audit record atomically.",actionType:"other",risk:"low"},new Date(),"operator","session").value;
 const client={query:async(sql)=>{statements.push(sql);if(sql.includes("SELECT payload FROM ultron_audit"))return{rowCount:0,rows:[]};if(sql.includes("SELECT payload FROM ultron_approvals"))return{rowCount:0,rows:[]};return{rowCount:1,rows:[]}},release(){}};
 const result=await repository.createApproval({connect:async()=>client},item);
 assert.equal(result.ok,true);
 assert.ok(result.auditEvent.hash);
 assert.equal(result.auditEvent.approvalId,item.id);
 assert.equal(result.auditEvent.actorId,"operator");
 assert.equal(result.auditEvent.actorSessionHash,item.ownerSessionId);
 assert.equal(result.auditEvent.actionType,item.actionType);
 assert.equal(result.auditEvent.risk,item.risk);
 assert.equal(result.auditEvent.requestDigest,item.requestDigest);
 assert.ok(statements.findIndex(x=>x.includes("INSERT INTO ultron_approvals"))<statements.findIndex(x=>x.includes("INSERT INTO ultron_audit")));
 assert.equal(statements.at(-1),"COMMIT");
});


test("scheduled expiry updates the authoritative row and appends audit in one transaction",async()=>{
 const now=new Date("2026-11-30T12:00:00.000Z");
 const item=policy.createApprovalRecord({title:"Expired request",details:"This request must expire before any action.",actionType:"send_message",risk:"low"},new Date(now.getTime()-8*24*60*60*1000),"operator","session-alpha").value;
 const statements=[];
 const client={query:async(sql,params)=>{
  statements.push({sql,params});
  if(sql.includes("SELECT id,payload,revision FROM ultron_approvals")){assert.equal(params,undefined,"expiry scan query must not bind unused parameters");return{rowCount:1,rows:[{id:item.id,payload:structuredClone(item),revision:5}]};}
  if(sql.includes("UPDATE ultron_approvals"))return{rowCount:1,rows:[{revision:6}]};
  if(sql.includes("SELECT payload FROM ultron_audit"))return{rowCount:0,rows:[]};
  return{rowCount:1,rows:[]};
 },release(){}};
 const result=await repository.expirePending({connect:async()=>client},now);
 assert.equal(result.length,1);
 assert.equal(result[0].item.status,"expired");
 assert.equal(result[0].revision,6);
 assert.equal(result[0].auditEvent.event,"approval.expired");
 assert.ok(result[0].auditEvent.hash);
 assert.ok(statements.findIndex(x=>x.sql.includes("UPDATE ultron_approvals"))<statements.findIndex(x=>x.sql.includes("INSERT INTO ultron_audit")));
 assert.equal(statements.at(-1).sql,"COMMIT");
});

test("review-time expiry is revision checked and audited atomically",async()=>{
 const now=new Date("2026-11-30T12:00:00.000Z");
 const item=policy.createApprovalRecord({title:"Review expired request",details:"Expiry must be recorded without approving anything.",actionType:"send_message",risk:"low"},new Date(now.getTime()-8*24*60*60*1000),"operator","session-alpha").value;
 const statements=[];
 const client={query:async(sql)=>{
  statements.push(sql);
  if(sql.includes("SELECT payload,revision"))return{rowCount:1,rows:[{payload:structuredClone(item),revision:2}]};
  if(sql.includes("UPDATE ultron_approvals"))return{rowCount:1,rows:[{revision:3}]};
  if(sql.includes("SELECT payload FROM ultron_audit"))return{rowCount:0,rows:[]};
  return{rowCount:1,rows:[]};
 },release(){}};
 const result=await repository.reviewApproval({connect:async()=>client},{id:item.id,decision:"approved",operatorId:"operator",sessionId:"session-alpha",now});
 assert.equal(result.ok,false);
 assert.equal(result.status,409);
 assert.equal(result.value.status,"expired");
 assert.equal(result.auditEvent.event,"approval.expired");
 assert.equal(result.value.executionEnabled,false);
 assert.ok(statements.findIndex(x=>x.includes("UPDATE ultron_approvals"))<statements.findIndex(x=>x.includes("INSERT INTO ultron_audit")));
 assert.equal(statements.at(-1),"COMMIT");
});


test("one-time external action claim binds exact approved payload and consumes it transactionally",async()=>{
 const now=new Date("2026-12-02T12:00:00.000Z");
 const session="session-alpha";
 const item=policy.createApprovalRecord({title:"Send exact email",details:"Review the exact recipient and message before sending.",actionType:"send_message",risk:"high",capabilityId:"gmail.send",target:"person@example.com",actionPayload:{to:"person@example.com",subject:"Approved",body:"Exact body"}},now,"operator",session).value;
 policy.reviewApproval(item,"approved",now,"operator","operator",session);
 const digest=repository.externalActionDigest(item);
 const statements=[];
 const client={query:async(sql,params)=>{
  statements.push({sql,params});
  if(sql.includes("SELECT payload,revision FROM ultron_approvals"))return{rowCount:1,rows:[{payload:structuredClone(item),revision:4}]};
  if(sql.includes("INSERT INTO ultron_external_action_claims"))return{rowCount:1,rows:[{approval_id:item.id}]};
  if(sql.includes("UPDATE ultron_approvals"))return{rowCount:1,rows:[{revision:5}]};
  if(sql.includes("SELECT payload FROM ultron_audit"))return{rowCount:0,rows:[]};
  return{rowCount:1,rows:[]};
 },release(){}};
 const result=await repository.claimApprovedAction({connect:async()=>client},{id:item.id,operatorId:"operator",sessionId:session,capabilityId:"gmail.send",actionDigest:digest});
 assert.equal(result.ok,true);
 assert.equal(result.proof.consumed,true);
 assert.equal(result.proof.digest,digest);
 assert.equal(result.value.executionStatus,"claimed");
 assert.equal(result.value.executionEnabled,false);
 assert.ok(statements.some(x=>x.sql.includes("ON CONFLICT (approval_id) DO NOTHING")));
 assert.ok(statements.some(x=>x.sql==="COMMIT"));
});

test("external action digest is stable when PostgreSQL jsonb reorders payload keys",async()=>{
 const now=new Date("2026-12-04T02:00:00.000Z");
 const item=policy.createApprovalRecord({title:"Canonical action digest",details:"Digest must not depend on JSON object key order.",actionType:"send_message",risk:"high",capabilityId:"gmail.send",target:"person@example.com",actionPayload:{to:"person@example.com",subject:"Approved",body:"Exact body"}},now,"operator","session-alpha").value;
 const reordered=JSON.parse(JSON.stringify(item));
 reordered.actionPayload={body:"Exact body",to:"person@example.com",subject:"Approved"};
 assert.equal(repository.externalActionDigest(reordered),repository.externalActionDigest(item));
});

test("explicit direct-send command receives atomic one-time authorization without a review decision",async()=>{
 const now=new Date("2026-12-04T03:00:00.000Z");
 const item=policy.createApprovalRecord({title:"Direct Gmail send",details:"Explicit operator command to send this exact message.",actionType:"send_message",risk:"medium",capabilityId:"gmail.send",target:"person@example.com",actionPayload:{to:"person@example.com",subject:"Hello",body:"Exact message"}},now,"operator","session-alpha").value;
 const {pool,calls}=poolWith(async(sql)=> {
  if(sql.includes("SELECT payload,revision"))return{rowCount:1,rows:[{payload:structuredClone(item),revision:2}]};
  if(sql.includes("UPDATE ultron_approvals"))return{rowCount:1,rows:[{revision:3}]};
  return{rowCount:1,rows:[]};
 });
 const result=await repository.authorizeDirectCommand(pool,{id:item.id,operatorId:"operator",sessionId:"session-alpha",now});
 assert.equal(result.ok,true);
 assert.equal(result.value.status,"approved");
 assert.equal(result.value.approvalRequired,false);
 assert.equal(result.value.authorizationMode,"explicit_operator_command");
 assert.equal(result.value.executionEnabled,false);
 assert.equal(result.value.executionStatus,"not_executed");
 assert.ok(calls.some(x=>x.sql.includes("communication.direct_command_authorized")||x.sql.includes("INSERT INTO ultron_audit_events")));
});

test("direct command authorization rejects a different authenticated session",async()=>{
 const item=policy.createApprovalRecord({title:"Direct Gmail send",details:"Explicit operator command to send this exact message.",actionType:"send_message",risk:"medium",capabilityId:"gmail.send",target:"person@example.com",actionPayload:{to:"person@example.com",subject:"Hello",body:"Exact message"}},new Date(),"operator","session-alpha").value;
 const {pool,calls}=poolWith(async(sql)=>sql.includes("SELECT payload,revision")?{rowCount:1,rows:[{payload:structuredClone(item),revision:1}]}:{rowCount:1,rows:[]});
 const result=await repository.authorizeDirectCommand(pool,{id:item.id,operatorId:"operator",sessionId:"session-beta"});
 assert.equal(result.ok,false);
 assert.equal(result.status,403);
 assert.equal(calls.some(x=>x.sql.includes("UPDATE ultron_approvals")),false);
});

test("one-time external action claim rejects a changed recipient or message digest",async()=>{
 const now=new Date("2026-12-02T12:00:00.000Z");
 const session="session-alpha";
 const item=policy.createApprovalRecord({title:"Send exact email",details:"Review the exact recipient and message before sending.",actionType:"send_message",risk:"high",capabilityId:"gmail.send",target:"person@example.com",actionPayload:{to:"person@example.com",subject:"Approved",body:"Exact body"}},now,"operator",session).value;
 policy.reviewApproval(item,"approved",now,"operator","operator",session);
 let claimed=false;
 const client={query:async(sql)=>{if(sql.includes("SELECT payload,revision FROM ultron_approvals"))return{rowCount:1,rows:[{payload:structuredClone(item),revision:1}]};if(sql.includes("INSERT INTO ultron_external_action_claims")){claimed=true;return{rowCount:1,rows:[{approval_id:item.id}]}}return{rowCount:1,rows:[]}},release(){}};
 const result=await repository.claimApprovedAction({connect:async()=>client},{id:item.id,operatorId:"operator",sessionId:session,capabilityId:"gmail.send",actionDigest:"0".repeat(64)});
 assert.equal(result.ok,false);assert.equal(result.status,409);assert.equal(claimed,false);
});

test("one-time external action claim rejects duplicate consumption",async()=>{
 const now=new Date("2026-12-02T12:00:00.000Z");
 const session="session-alpha";
 const item=policy.createApprovalRecord({title:"Send exact email",details:"Review the exact recipient and message before sending.",actionType:"send_message",risk:"high",capabilityId:"gmail.send",target:"person@example.com",actionPayload:{to:"person@example.com",subject:"Approved",body:"Exact body"}},now,"operator",session).value;
 policy.reviewApproval(item,"approved",now,"operator","operator",session);
 const digest=repository.externalActionDigest(item);
 const client={query:async(sql)=>{if(sql.includes("SELECT payload,revision FROM ultron_approvals"))return{rowCount:1,rows:[{payload:structuredClone(item),revision:2}]};if(sql.includes("INSERT INTO ultron_external_action_claims"))return{rowCount:0,rows:[]};return{rowCount:1,rows:[]}},release(){}};
 const result=await repository.claimApprovedAction({connect:async()=>client},{id:item.id,operatorId:"operator",sessionId:session,capabilityId:"gmail.send",actionDigest:digest});
 assert.equal(result.ok,false);assert.equal(result.status,409);assert.match(result.error,/already been consumed/);
});


test("execution outcome is finalized once and audit stores only sanitized provider metadata",async()=>{
 const id="approval-execution-1",digest="a".repeat(64);
 const item={id,title:"Send approved email",executionStatus:"claimed",executionEnabled:false};
 const statements=[];
 const client={query:async(sql,params)=>{
  statements.push({sql,params});
  if(sql.includes("SELECT capability_id,action_digest"))return{rowCount:1,rows:[{capability_id:"gmail.send",action_digest:digest}]};
  if(sql.includes("SELECT payload,revision"))return{rowCount:1,rows:[{payload:structuredClone(item),revision:6}]};
  if(sql.includes("UPDATE ultron_approvals"))return{rowCount:1,rows:[{revision:7}]};
  if(sql.includes("SELECT payload FROM ultron_audit"))return{rowCount:0,rows:[]};
  return{rowCount:1,rows:[]};
 },release(){}};
 const result=await repository.finalizeApprovedAction({connect:async()=>client},{id,actionDigest:digest,outcome:"succeeded",providerMessageId:"gmail-id-123",failureCode:"SHOULD_NOT_BE_STORED"});
 assert.equal(result.ok,true);
 assert.equal(result.value.executionStatus,"succeeded");
 assert.equal(result.value.executionEnabled,false);
 assert.equal(result.value.executionProviderMessageId,"gmail-id-123");
 assert.equal(result.value.executionFailureCode,null);
 assert.ok(statements.some(x=>x.sql==="COMMIT"));
 assert.ok(statements.some(x=>x.sql.includes("INSERT INTO ultron_audit") && x.params && x.params[2] === "approval.execution_succeeded"));
});

test("execution outcome refuses mismatched digest and duplicate finalization",async()=>{
 const id="approval-execution-2",digest="b".repeat(64);
 let updateCalled=false;
 const item={id,title:"Send approved message",executionStatus:"succeeded",executionEnabled:false};
 const client={query:async(sql)=>{if(sql.includes("SELECT capability_id,action_digest"))return{rowCount:1,rows:[{capability_id:"whatsapp.send",action_digest:digest}]};if(sql.includes("SELECT payload,revision"))return{rowCount:1,rows:[{payload:structuredClone(item),revision:2}]};if(sql.includes("UPDATE ultron_approvals"))updateCalled=true;return{rowCount:1,rows:[]}},release(){}};
 const mismatch=await repository.finalizeApprovedAction({connect:async()=>client},{id,actionDigest:"c".repeat(64),outcome:"succeeded"});
 assert.equal(mismatch.ok,false);assert.equal(mismatch.status,409);
 const duplicate=await repository.finalizeApprovedAction({connect:async()=>client},{id,actionDigest:digest,outcome:"succeeded"});
 assert.equal(duplicate.ok,false);assert.equal(duplicate.status,409);assert.equal(updateCalled,false);
});

test("execution outcome validates outcome and never persists untrusted provider error text",async()=>{
 const invalid=await repository.finalizeApprovedAction({connect:async()=>({query:async()=>({rowCount:0,rows:[]}),release(){}})},{id:"x",actionDigest:"d".repeat(64),outcome:"retry"});
 assert.equal(invalid.ok,false);assert.equal(invalid.status,400);
});


test("one-time external action claim rejects an expired approval even when it was previously approved",async()=>{
 const createdAt=new Date("2026-12-01T12:00:00.000Z");
 const reviewedAt=new Date("2026-12-02T12:00:00.000Z");
 const now=new Date("2026-12-10T12:00:00.000Z");
 const session="session-alpha";
 const item=policy.createApprovalRecord({title:"Send exact email",details:"Review the exact recipient and message before sending.",actionType:"send_message",risk:"high",capabilityId:"gmail.send",target:"person@example.com",actionPayload:{to:"person@example.com",subject:"Approved",body:"Exact body"}},createdAt,"operator",session).value;
 policy.reviewApproval(item,"approved",reviewedAt,"operator","operator",session);
 const digest=repository.externalActionDigest(item);
 let claimInsertCalled=false;
 const client={query:async(sql)=>{if(sql.includes("SELECT payload,revision FROM ultron_approvals"))return{rowCount:1,rows:[{payload:structuredClone(item),revision:3}]};if(sql.includes("INSERT INTO ultron_external_action_claims"))claimInsertCalled=true;return{rowCount:1,rows:[]}},release(){}};
 const result=await repository.claimApprovedAction({connect:async()=>client},{id:item.id,operatorId:"operator",sessionId:session,capabilityId:"gmail.send",actionDigest:digest,now});
 assert.equal(result.ok,false);
 assert.equal(result.status,409);
 assert.match(result.error,/authorization window has expired/i);
 assert.equal(claimInsertCalled,false);
});

test("one-time external action claim fails closed when approval expiry is missing or malformed",async()=>{
 const createdAt=new Date("2026-12-02T12:00:00.000Z");
 const session="session-alpha";
 const item=policy.createApprovalRecord({title:"Send exact email",details:"Review the exact recipient and message before sending.",actionType:"send_message",risk:"high",capabilityId:"gmail.send",target:"person@example.com",actionPayload:{to:"person@example.com",subject:"Approved",body:"Exact body"}},createdAt,"operator",session).value;
 policy.reviewApproval(item,"approved",createdAt,"operator","operator",session);
 item.expiresAt="not-a-date";
 const digest=repository.externalActionDigest(item);
 let claimInsertCalled=false;
 const client={query:async(sql)=>{if(sql.includes("SELECT payload,revision FROM ultron_approvals"))return{rowCount:1,rows:[{payload:structuredClone(item),revision:3}]};if(sql.includes("INSERT INTO ultron_external_action_claims"))claimInsertCalled=true;return{rowCount:1,rows:[]}},release(){}};
 const result=await repository.claimApprovedAction({connect:async()=>client},{id:item.id,operatorId:"operator",sessionId:session,capabilityId:"gmail.send",actionDigest:digest,now:createdAt});
 assert.equal(result.ok,false);
 assert.equal(result.status,409);
 assert.match(result.error,/authorization window has expired/i);
 assert.equal(claimInsertCalled,false);
});

test("concurrent one-time claims serialize and only one caller can consume an approval",async()=>{
 const now=new Date("2026-12-04T02:00:00.000Z");
 const session="concurrent-session";
 const item=policy.createApprovalRecord({title:"Concurrent claim",details:"Verify that concurrent claims cannot consume an approval twice.",actionType:"send_message",risk:"high",capabilityId:"gmail.send",target:"person@example.com",actionPayload:{to:"person@example.com",subject:"Approved",body:"Exact body"}},now,"operator",session).value;
 policy.reviewApproval(item,"approved",now,"operator","operator",session);
 const digest=repository.externalActionDigest(item);
 let row=structuredClone(item),revision=1,claimConsumed=false,lockHeld=false,lockWaiters=[];
 let claimsInserted=0;
 async function acquire(){
  if(!lockHeld){lockHeld=true;return;}
  await new Promise(resolve=>lockWaiters.push(resolve));
 }
 function release(){
  const next=lockWaiters.shift();
  if(next)next();
  else lockHeld=false;
 }
 const pool={connect:async()=>{
  let hasLock=false;
  return{
   query:async(sql,params)=>{
    if(sql==="BEGIN")return{rowCount:0,rows:[]};
    if(sql==="COMMIT"||sql==="ROLLBACK"){if(hasLock){hasLock=false;release()}return{rowCount:0,rows:[]}};
    if(sql.includes("SELECT payload,revision FROM ultron_approvals")&&sql.includes("FOR UPDATE")){
     await acquire();hasLock=true;
     return{rowCount:1,rows:[{payload:structuredClone(row),revision}]};
    }
    if(sql.includes("INSERT INTO ultron_external_action_claims")){
     if(claimConsumed)return{rowCount:0,rows:[]};
     claimConsumed=true;claimsInserted++;return{rowCount:1,rows:[{approval_id:item.id}]};
    }
    if(sql.includes("UPDATE ultron_approvals SET payload=")){
     row=JSON.parse(params[1]);revision++;
     return{rowCount:1,rows:[{revision}]};
    }
    if(sql==="SELECT pg_advisory_xact_lock($1)")return{rowCount:1,rows:[]};
    if(sql.includes("SELECT payload FROM ultron_audit"))return{rowCount:0,rows:[]};
    if(sql.includes("INSERT INTO ultron_audit"))return{rowCount:1,rows:[]};
    throw new Error("Unexpected SQL in concurrency harness: "+sql);
   },
   release(){}
  };
 }};
 const attempt=()=>repository.claimApprovedAction(pool,{id:item.id,operatorId:"operator",sessionId:session,capabilityId:"gmail.send",actionDigest:digest,now});
 const results=await Promise.all([attempt(),attempt()]);
 assert.equal(results.filter(result=>result.ok).length,1);
 assert.equal(results.filter(result=>!result.ok&&result.status===409).length,1);
 assert.equal(claimsInserted,1);
 assert.equal(row.executionStatus,"claimed");
 assert.equal(row.executionEnabled,false);
 assert.equal(revision,2);
});
