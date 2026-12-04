"use strict";
const crypto=require("node:crypto");
const DEFAULT_TTL_MS=7*24*60*60*1000;
const SLA_TARGETS_MS=Object.freeze({critical:60*60*1000,high:4*60*60*1000,medium:24*60*60*1000,low:72*60*60*1000});
const ACTION_TYPES=["send_message","publish_content","delete_data","financial_action","other"];
const RISKS=["low","medium","high","critical"];
const APPROVABLE_CAPABILITIES=Object.freeze([
 "gmail.send","gmail.modify","whatsapp.send","calendar.write","youtube.publish","files.delete_permanently","files.delete_permanent"
]);
function stableValue(value,depth=0){
 if(depth>8)throw new Error("Action payload nesting exceeds the allowed depth");
 if(value===null||typeof value==="string"||typeof value==="boolean")return value;
 if(typeof value==="number"){if(!Number.isFinite(value))throw new Error("Action payload contains a non-finite number");return value}
 if(Array.isArray(value))return value.map(item=>stableValue(item,depth+1));
 if(typeof value==="object"&&Object.getPrototypeOf(value)===Object.prototype){
  const out={};
  for(const key of Object.keys(value).sort()){
   if(["__proto__","prototype","constructor"].includes(key))throw new Error("Action payload contains a prohibited key");
   out[key]=stableValue(value[key],depth+1);
  }
  return out;
 }
 throw new Error("Action payload must contain only JSON data");
}
function validateApprovalRequest(input){
 input=input&&typeof input==="object"?input:{};
 const title=typeof input.title==="string"?input.title.trim():"";
 const details=typeof input.details==="string"?input.details.trim():"";
 if(title.length<3||title.length>100)return{ok:false,error:"Title must be 3–100 characters"};
 if(details.length<3||details.length>1000)return{ok:false,error:"Details must be 3–1000 characters"};
 if(!ACTION_TYPES.includes(input.actionType)||!RISKS.includes(input.risk))return{ok:false,error:"Invalid action type or risk"};
 const value={title,details,actionType:input.actionType,risk:input.risk};
 if(input.capabilityId!==undefined&&input.capabilityId!==""){
  if(!APPROVABLE_CAPABILITIES.includes(input.capabilityId))return{ok:false,error:"Capability is not eligible for approval review"};
  const target=typeof input.target==="string"?input.target.trim():"";
  if(target.length<2||target.length>200)return{ok:false,error:"An exact target (2–200 characters) is required for capability-bound reviews"};
  let payload=input.actionPayload;
  if(typeof payload==="string"){try{payload=JSON.parse(payload)}catch{return{ok:false,error:"Action payload must be valid JSON"}}}
  if(!payload||typeof payload!=="object"||Array.isArray(payload))return{ok:false,error:"A JSON object action payload is required"};
  try{
   const normalized=stableValue(payload);
   if(Buffer.byteLength(JSON.stringify(normalized),"utf8")>8192)return{ok:false,error:"Action payload exceeds the 8 KB limit"};
   if(input.capabilityId==="gmail.send"||input.capabilityId==="whatsapp.send"){
    if(input.actionType!=="send_message")return{ok:false,error:"Message-send capabilities require the send_message action type"};
    if(typeof normalized.to!=="string"||normalized.to.trim()!==target)return{ok:false,error:"The reviewed target must exactly match the recipient in the action payload"};
   }
   value.capabilityId=input.capabilityId;value.target=target;value.actionPayload=normalized;
  }catch(error){return{ok:false,error:error.message}}
 }
 return{ok:true,value};
}
function canonicalRequest(value){
 const canonical={title:value.title,details:value.details,actionType:value.actionType,risk:value.risk};
 if(value.capabilityId){canonical.capabilityId=value.capabilityId;canonical.target=value.target;canonical.actionPayload=stableValue(value.actionPayload)}
 if(value.ownerId)canonical.ownerId=value.ownerId;
 if(value.ownerSessionId)canonical.ownerSessionId=value.ownerSessionId;
 return JSON.stringify(canonical);
}
function requestDigest(value){return crypto.createHash("sha256").update(canonicalRequest(value)).digest("hex")}
function createApprovalRecord(input,now=new Date(),ownerId="",ownerSessionId=""){
 const validation=validateApprovalRequest(input);
 if(!validation.ok)return validation;
 const value=validation.value;
 if(ownerId){if(typeof ownerId!=="string"||ownerId.length>64)return{ok:false,error:"Invalid approval owner identity"};value.ownerId=ownerId}
 if(ownerSessionId){if(typeof ownerSessionId!=="string"||ownerSessionId.length>128)return{ok:false,error:"Invalid approval owner session"};value.ownerSessionId=crypto.createHash("sha256").update(ownerSessionId).digest("hex")}
 const createdAt=now.toISOString();
 return{ok:true,value:{
  id:crypto.randomUUID(),...value,status:"pending",policyVersion:3,approvalRequired:true,
  executionEnabled:false,executionStatus:"not_executed",requestDigest:requestDigest(value),
  createdAt,slaPolicyVersion:1,slaDueAt:new Date(now.getTime()+SLA_TARGETS_MS[value.risk]).toISOString(),expiresAt:new Date(now.getTime()+DEFAULT_TTL_MS).toISOString(),reviewedAt:null,reviewedBy:null
 }};
}
function reviewApproval(item,decision,now=new Date(),reviewedBy="operator",operatorId=reviewedBy,sessionId=""){
 if(!item||typeof item!=="object")return{ok:false,error:"Approval request not found",conflict:true};
 if(!["approved","rejected"].includes(decision))return{ok:false,error:"Decision must be approved or rejected"};
 if(item.status!=="pending")return{ok:false,error:"Request already reviewed",conflict:true};
 if(isExpired(item,now.getTime())){item.status="expired";item.expiredAt=now.toISOString();return{ok:false,error:"Approval request expired. Create a new request if still needed.",conflict:true,value:item}}
 if(item.policyVersion>=2){
  let actual;try{actual=requestDigest(item)}catch{return{ok:false,error:"Approval request integrity check failed. This request cannot be approved.",conflict:true}}
  const expected=String(item.requestDigest||""),a=Buffer.from(actual),b=Buffer.from(expected);
  if(a.length!==b.length||!crypto.timingSafeEqual(a,b))return{ok:false,error:"Approval request integrity check failed. This request cannot be approved.",conflict:true};
 }
 if(item.ownerId&&item.ownerId!==operatorId)return{ok:false,error:"Approval request belongs to a different operator identity",conflict:true};
 if(item.ownerSessionId&&item.ownerSessionId!==crypto.createHash("sha256").update(String(sessionId||"")).digest("hex"))return{ok:false,error:"Approval request belongs to a different authenticated session",conflict:true};
 item.status=decision;item.reviewedAt=now.toISOString();item.reviewedBy=reviewedBy;
 if(decision==="approved")item.approvedAt=now.toISOString();
 if(decision==="rejected")item.rejectedAt=now.toISOString();
 item.executionEnabled=false;item.executionStatus="not_executed";
 return{ok:true,value:item};
}
function canAccessApproval(item,operatorId,sessionId){
 if(!item||typeof item!=="object")return false;
 if(item.ownerId&&item.ownerId!==operatorId)return false;
 if(item.ownerSessionId){
  const expected=crypto.createHash("sha256").update(String(sessionId||"")).digest("hex");
  const actual=String(item.ownerSessionId);
  const a=Buffer.from(expected),b=Buffer.from(actual);
  if(a.length!==b.length||!crypto.timingSafeEqual(a,b))return false;
 }
 return true;
}
function isExpired(item,now=Date.now()){
 if(!item||item.status!=="pending")return false;
 const created=Date.parse(item.createdAt||""),expires=Date.parse(item.expiresAt||"");
 const deadline=Number.isFinite(expires)?expires:Number.isFinite(created)?created+DEFAULT_TTL_MS:0;
 return deadline>0&&deadline<=now;
}
function getSlaState(item,now=Date.now()){
 if(!item||typeof item!=="object")return{status:"unknown",dueAt:null,remainingMs:null};
 const created=Date.parse(item.createdAt||"");
 const explicit=Date.parse(item.slaDueAt||"");
 const target=SLA_TARGETS_MS[item.risk]||SLA_TARGETS_MS.medium;
 const due=Number.isFinite(explicit)?explicit:Number.isFinite(created)?created+target:NaN;
 if(!Number.isFinite(due))return{status:"unknown",dueAt:null,remainingMs:null};
 const remainingMs=due-now;
 if(item.status!=="pending"){
  const reviewed=Date.parse(item.reviewedAt||item.expiredAt||"");
  const breached=Number.isFinite(reviewed)?reviewed>due:now>=due;
  return{status:breached?"breached":"closed",dueAt:new Date(due).toISOString(),remainingMs};
 }
 if(remainingMs<=0)return{status:"breached",dueAt:new Date(due).toISOString(),remainingMs};
 return{status:remainingMs<=target*0.2?"due_soon":"on_track",dueAt:new Date(due).toISOString(),remainingMs};
}
function expirePendingApprovals(items,now=Date.now()){
 const expired=[];
 for(const item of(Array.isArray(items)?items:[]))if(isExpired(item,now)){item.status="expired";item.expiredAt=new Date(now).toISOString();expired.push(item)}
 return expired;
}
module.exports={DEFAULT_TTL_MS,SLA_TARGETS_MS,ACTION_TYPES,RISKS,APPROVABLE_CAPABILITIES,stableValue,validateApprovalRequest,createApprovalRecord,reviewApproval,requestDigest,canAccessApproval,isExpired,getSlaState,expirePendingApprovals};
