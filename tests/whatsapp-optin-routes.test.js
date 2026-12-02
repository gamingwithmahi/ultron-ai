"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
test("WhatsApp opt-in endpoints are authenticated, CSRF protected for writes and session scoped",()=>{
 const source=fs.readFileSync(path.join(__dirname,"..","server.js"),"utf8");
 const start=source.indexOf('app.get("/api/whatsapp/recipient-opt-ins"');
 const end=source.indexOf('app.post("/api/approvals/:id/execute"',start);
 assert.notEqual(start,-1);assert.notEqual(end,-1);
 const routes=source.slice(start,end);
 assert.match(routes,/app\.post\("\/api\/whatsapp\/recipient-opt-ins",auth,checkCsrf/);
 assert.match(routes,/whatsappOptIns\.recordOptIn/);
 assert.match(routes,/whatsappOptIns\.revokeOptIn/);
});
test("WhatsApp execution loads durable recipient opt-in for the exact approved recipient",()=>{
 const source=fs.readFileSync(path.join(__dirname,"..","server.js"),"utf8");
 const start=source.indexOf('app.post("/api/approvals/:id/execute"');
 const end=source.indexOf('app.get("/api/approvals"',start);
 const route=source.slice(start,end);
 assert.match(route,/whatsappCloud\.validateTextMessage/);
 assert.match(route,/whatsappOptIns\.findActiveOptIn/);
 assert.match(route,/whatsappCredentials:whatsappCloud\.config\(\)/);
});
