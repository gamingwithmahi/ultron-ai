"use strict";
const crypto=require("node:crypto");
const MAX_PROPOSALS_PER_SESSION=50;
function sessionHash(sessionId){return crypto.createHash("sha256").update(String(sessionId||"")).digest("hex")}
function ownerKey(operatorId,sessionId){return String(operatorId||"operator")+":"+sessionHash(sessionId)}
function createProposal(input,{operatorId,sessionId,now=new Date(),policy}={}){
 const validated=policy.validateCodingProposal(input);
 if(!validated.ok)return validated;
 const value={...validated.value,ownerId:String(operatorId||"operator"),ownerSessionHash:sessionHash(sessionId)};
 return {ok:true,value};
}
function listForOwner(items,{operatorId,sessionId,limit=50}={}){
 const safeLimit=Math.max(1,Math.min(50,Number.isInteger(limit)?limit:50));
 return (Array.isArray(items)?items:[]).filter(item=>item&&item.ownerId===String(operatorId||"operator")&&item.ownerSessionHash===sessionHash(sessionId)).slice(0,safeLimit).map(({files,...item})=>({...item,fileCount:Array.isArray(files)?files.length:0}));
}
function findDuplicateForOwner(items,digest,{operatorId,sessionId}={}){\n return (Array.isArray(items)?items:[]).find(entry=>entry&&entry.digest===digest&&entry.ownerId===String(operatorId||"operator")&&entry.ownerSessionHash===sessionHash(sessionId))||null;\n}\nfunction getForOwner(items,id,{operatorId,sessionId}={}){
 const item=(Array.isArray(items)?items:[]).find(entry=>entry&&entry.id===id&&entry.ownerId===String(operatorId||"operator")&&entry.ownerSessionHash===sessionHash(sessionId));
 return item||null;
}
function appendBounded(items,item){
 const current=Array.isArray(items)?items:[];
 return [item,...current].slice(0,200);
}
module.exports={MAX_PROPOSALS_PER_SESSION,sessionHash,ownerKey,createProposal,listForOwner,findDuplicateForOwner,getForOwner,appendBounded};
