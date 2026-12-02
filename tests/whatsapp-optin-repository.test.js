"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const repo=require("../lib/whatsapp-optin-repository");
test("opt-in evidence requires explicit operator confirmation and a bounded evidence reference",()=>{
 assert.equal(repo.validateEvidence({recipient:"8801712345678",method:"web_form",evidenceRef:"form:entry-42",operatorConfirmed:false}).ok,false);
 assert.equal(repo.validateEvidence({recipient:"8801712345678",method:"unknown",evidenceRef:"form:entry-42",operatorConfirmed:true}).ok,false);
 assert.equal(repo.validateEvidence({recipient:"8801712345678",method:"web_form",evidenceRef:"form:entry-42",operatorConfirmed:true}).ok,true);
});
test("recipient fingerprint is deterministic and does not reveal the phone number",()=>{
 const hash=repo.hashRecipient("8801712345678");
 assert.equal(hash,repo.hashRecipient("8801712345678"));
 assert.equal(hash.length,64);
 assert.equal(hash.includes("8801712345678"),false);
});
test("active opt-in lookup is owner-session and exact-recipient bound",async()=>{
 let params;
 const pool={query:async(_sql,p)=>{params=p;return{rowCount:1,rows:[{id:"consent-1",verified_at:"2026-12-02T10:00:00.000Z"}]}}};
 const evidence=await repo.findActiveOptIn(pool,{ownerId:"operator",sessionId:"session-1",recipient:"8801712345678"});
 assert.equal(evidence.verified,true);assert.equal(evidence.recipient,"8801712345678");
 assert.equal(params[0],"operator");assert.equal(params[2],repo.hashRecipient("8801712345678"));
});
test("revoking one opt-in revokes every active record for that recipient in the owner session",async()=>{
 let sql,params;
 const pool={query:async(q,p)=>{sql=q;params=p;return{rowCount:2,rows:[{id:"consent-1",revoked_at:"2026-12-02T11:00:00.000Z"},{id:"consent-2",revoked_at:"2026-12-02T11:00:00.000Z"}]}}};
 const result=await repo.revokeOptIn(pool,{id:"consent-1",ownerId:"operator",sessionId:"session-1"});
 assert.equal(result.ok,true);
 assert.match(sql,/WITH selected AS/);
 assert.match(sql,/recipient_hash=\(SELECT recipient_hash FROM selected\)/);
 assert.match(sql,/owner_session_hash=\$3/);
 assert.equal(params[0],"consent-1");
});
