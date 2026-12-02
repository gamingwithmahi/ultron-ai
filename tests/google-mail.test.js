"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const mail = require("../lib/google-mail");
test("Gmail message is encoded as base64url plain text", () => {
  const raw = mail.buildRawMessage({to:"person@example.com",subject:"Hello",body:"Line one\nLine two"});
  const decoded = Buffer.from(raw,"base64url").toString("utf8");
  assert.match(decoded,/To: person@example.com/);
  assert.match(decoded,/Subject: Hello/);
  assert.match(decoded,/Content-Type: text\\/plain/);
  assert.match(decoded,/Line one\\r\\nLine two/);
});
test("Gmail message rejects header injection and invalid recipients", () => {
  assert.throws(() => mail.buildRawMessage({to:"person@example.com\\r\\nBcc: attacker@example.com",subject:"Hello",body:"Text"}),/Invalid recipient/);
  assert.throws(() => mail.buildRawMessage({to:"bad address",subject:"Hello",body:"Text"}),/valid recipient/);
  assert.throws(() => mail.buildRawMessage({to:"person@example.com",subject:"Hi\\nBcc: x@example.com",body:"Text"}),/Invalid subject/);
});
test("Gmail message requires bounded plain-text body", () => {
  assert.throws(() => mail.buildRawMessage({to:"person@example.com",subject:"Hello",body:""}),/body/);
  assert.throws(() => mail.buildRawMessage({to:"person@example.com",subject:"Hello",body:"x".repeat(60001)}),/body/);
});
test("Gmail sender uses Gmail API with bounded timeout", async () => {
  let request;
  const result = await mail.sendMessage({accessToken:"access-token",message:{to:"person@example.com",subject:"Hello",body:"Private body"},fetchImpl:async(url,options)=>{request={url,options};return{ok:true,status:200,text:async()=>JSON.stringify({id:"gmail-message-id",threadId:"thread-1"})}}});
  assert.equal(request.url,"https://gmail.googleapis.com/gmail/v1/users/me/messages/send");
  assert.equal(request.options.method,"POST");
  assert.ok(request.options.signal instanceof AbortSignal);
  assert.equal(JSON.parse(request.options.body).raw.includes("Private body"),false);
  assert.deepEqual(result,{messageId:"gmail-message-id",threadId:"thread-1"});
});
test("Gmail sender fails closed on provider errors and malformed responses", async () => {
  await assert.rejects(mail.sendMessage({accessToken:"token",message:{to:"a@b.com",subject:"Hi",body:"Text"},fetchImpl:async()=>({ok:false,status:403,text:async()=>"{}"})}),/HTTP 403/);
  await assert.rejects(mail.sendMessage({accessToken:"token",message:{to:"a@b.com",subject:"Hi",body:"Text"},fetchImpl:async()=>({ok:true,status:200,text:async()=>"{}"})}),/message ID/);
});
