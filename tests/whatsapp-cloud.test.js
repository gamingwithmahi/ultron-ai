"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const wa=require("../lib/whatsapp-cloud");
const credentials={token:"x".repeat(50),phoneNumberId:"123456789012345",wabaId:"987654321098765",version:"v23.0"};
test("WhatsApp config fails closed when credentials or identifiers are missing",()=>{
 assert.equal(wa.config({}),null);
 assert.equal(wa.config({WHATSAPP_ACCESS_TOKEN:"x".repeat(50),WHATSAPP_PHONE_NUMBER_ID:"abc",WHATSAPP_BUSINESS_ACCOUNT_ID:"123456"}),null);
});
test("WhatsApp text message validates international recipient and bounded content",()=>{
 assert.deepEqual(wa.validateTextMessage({to:"8801712345678",body:"Hello"}),{to:"8801712345678",body:"Hello"});
 assert.throws(()=>wa.validateTextMessage({to:"+8801712345678",body:"Hello"}),/digits-only/);
 assert.throws(()=>wa.validateTextMessage({to:"8801712345678",body:""}),/4096/);
 assert.throws(()=>wa.validateTextMessage({to:"8801712345678",body:"x".repeat(4097)}),/4096/);
});
test("WhatsApp credential verification checks both phone number and WABA IDs",async()=>{
 const calls=[];
 const result=await wa.verifyCredentials({credentials,fetchImpl:async(url,options)=>{calls.push({url,options});const id=url.includes(credentials.phoneNumberId)?credentials.phoneNumberId:credentials.wabaId;return{ok:true,status:200,text:async()=>JSON.stringify(url.includes(credentials.phoneNumberId)?{id,display_phone_number:"+1 555",verified_name:"Test"}:{id})}}});
 assert.equal(result.verified,true);assert.equal(result.outboundExecutionEnabled,false);assert.equal(calls.length,2);
 assert.ok(calls.every(x=>x.options.signal instanceof AbortSignal));
});
test("WhatsApp credential verification never returns provider tokens",async()=>{
 const result=await wa.verifyCredentials({credentials,fetchImpl:async()=>({ok:false,status:401,text:async()=>"{}"})});
 assert.equal(result.verified,false);assert.equal(result.code,"WHATSAPP_TOKEN_REJECTED");assert.equal(JSON.stringify(result).includes(credentials.token),false);
});
test("WhatsApp sender refuses missing opt-in or exact consumed approval",async()=>{
 const base={credentials,to:"8801712345678",body:"Approved text",recipientOptIn:true,fetchImpl:async()=>({ok:true,status:200,text:async()=>JSON.stringify({messages:[{id:"wamid.123"}]})})};
 await assert.rejects(wa.sendTextMessage({...base,recipientOptIn:false,approval:{consumed:true,capabilityId:"whatsapp.send",digest:wa.approvalDigest(base)}}),/opt-in/);
 await assert.rejects(wa.sendTextMessage({...base,approval:{consumed:false,capabilityId:"whatsapp.send",digest:wa.approvalDigest(base)}}),/consumed approval/);
 await assert.rejects(wa.sendTextMessage({...base,approval:{consumed:true,capabilityId:"whatsapp.send",digest:"0".repeat(64)}}),/consumed approval/);
});
test("WhatsApp sender posts only the approved exact text and returns message ID",async()=>{
 let request;
 const message={to:"8801712345678",body:"Approved text"};
 const result=await wa.sendTextMessage({credentials,...message,recipientOptIn:true,approval:{consumed:true,capabilityId:"whatsapp.send",digest:wa.approvalDigest(message)},fetchImpl:async(url,options)=>{request={url,options};return{ok:true,status:200,text:async()=>JSON.stringify({messages:[{id:"wamid.123"}]})}}});
 assert.equal(result.messageId,"wamid.123");assert.equal(request.options.method,"POST");
 const payload=JSON.parse(request.options.body);assert.equal(payload.to,message.to);assert.equal(payload.text.body,message.body);
});
