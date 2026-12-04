"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {resolveDirectSendIntent}=require("../lib/direct-message-intent");

test("ordinary conversation is not treated as a send command",()=>{
 assert.deepEqual(resolveDirectSendIntent([{role:"user",content:"Can you draft an email for me?"}]),{detected:false});
});
test("negative send instruction never triggers a direct send",()=>{
 assert.deepEqual(resolveDirectSendIntent([{role:"user",content:"Do not send this WhatsApp message"}]),{detected:false});
});
test("Bengali WhatsApp send command extracts an exact recipient and labeled message",()=>{
 const result=resolveDirectSendIntent([{role:"user",content:"WhatsApp 8801712345678 এ পাঠাও।\nMessage: আমি ৫ মিনিট পরে ফোন করব।"}]);
 assert.equal(result.detected,true);assert.equal(result.ok,true);
 assert.deepEqual(result.value,{channel:"whatsapp",to:"8801712345678",body:"আমি ৫ মিনিট পরে ফোন করব।"});
});
test("Gmail send command requires a single recipient, subject and exact body",()=>{
 const result=resolveDirectSendIntent([{role:"user",content:"Send this Gmail to person@example.com\nSubject: Meeting update\nBody: The meeting starts at 3 PM."}]);
 assert.equal(result.ok,true);
 assert.deepEqual(result.value,{channel:"gmail",to:"person@example.com",subject:"Meeting update",body:"The meeting starts at 3 PM."});
});
test("send this message can use a clearly labeled previous assistant draft but recipient must come from user text",()=>{
 const result=resolveDirectSendIntent([
  {role:"user",content:"Prepare a WhatsApp message to 8801712345678."},
  {role:"assistant",content:"To: 8801712345678\nMessage: I will call you shortly."},
  {role:"user",content:"এই মেসেজটা WhatsApp-এ পাঠাও"}
 ]);
 assert.equal(result.ok,true);
 assert.deepEqual(result.value,{channel:"whatsapp",to:"8801712345678",body:"I will call you shortly."});
});
test("ambiguous or incomplete send commands ask for missing details and never return a send payload",()=>{
 const result=resolveDirectSendIntent([{role:"user",content:"এই মেসেজটা পাঠাও"}]);
 assert.equal(result.detected,true);assert.equal(result.ok,false);
 assert.equal(result.missing[0],"channel");assert.equal(result.value,undefined);
});
test("multiple possible recipients are treated as ambiguous",()=>{
 const result=resolveDirectSendIntent([{role:"user",content:"Send WhatsApp to 8801712345678 or 8801812345678. Message: Hello"}]);
 assert.equal(result.ok,false);assert.ok(result.missing.includes("recipient"));
});
