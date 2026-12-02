"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");

test("external execution endpoint is authenticated, CSRF protected, rate limited and PostgreSQL only",()=>{
 const source=fs.readFileSync(path.join(__dirname,"..","server.js"),"utf8");
 const start=source.indexOf('app.post("/api/approvals/:id/execute"');
 assert.notEqual(start,-1);
 const route=source.slice(start,source.indexOf('app.get("/api/approvals"',start));
 assert.match(route,/auth,checkCsrf,googleOAuthLimiter/);
 assert.match(route,/if\(!pool\)/);
 assert.match(route,/executeApprovedExternalAction/);
 assert.match(route,/getGmailAccessToken:\(\)=>googleAccessToken\("gmail_send"\)/);
 assert.match(route,/whatsappOptIns\.findActiveOptIn/);\n assert.match(route,/googleWorkspaceSendAccessEnabled/);
 assert.match(route,/whatsappCredentials:whatsappCloud\.config\(\),recipientOptInEvidence/);
});

test("money transfer and real trading remain excluded from the external executor",()=>{
 const source=fs.readFileSync(path.join(__dirname,"..","lib","external-action-executor.js"),"utf8");
 assert.match(source,/CAPABILITY_NOT_EXECUTABLE/);
 assert.doesNotMatch(source,/money\.transfer\s*\)/);
 assert.doesNotMatch(source,/trading\.real_execute/);
});
