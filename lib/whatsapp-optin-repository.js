"use strict";
const crypto=require("node:crypto");
const METHODS=Object.freeze(["web_form","written_message","verbal"]);
function hashRecipient(recipient,secret=process.env.ULTRON_TOKEN_ENCRYPTION_KEY){
 if(typeof recipient!=="string"||!/^[0-9]{8,15}$/.test(recipient))throw new Error("Recipient must be an international phone number in digits-only format");
 if(typeof secret!=="string"||secret.trim().length<32)throw new Error("A persistent server-side consent fingerprint key is required");
 return crypto.createHmac("sha256",secret).update("ultron-whatsapp-recipient-v1:").update(recipient).digest("hex");
}
function validateEvidence(input,secret=process.env.ULTRON_TOKEN_ENCRYPTION_KEY){
 input=input&&typeof input==="object"?input:{};
 if(input.operatorConfirmed!==true)return{ok:false,error:"Operator must explicitly confirm documented recipient opt-in"};
 if(!METHODS.includes(input.method))return{ok:false,error:"Opt-in method must be web_form, written_message, or verbal"};
 const evidenceRef=typeof input.evidenceRef==="string"?input.evidenceRef.trim():"";
 if(evidenceRef.length<5||evidenceRef.length>200||/[\x00-\x1f\x7f]/.test(evidenceRef))return{ok:false,error:"Evidence reference must be 5–200 safe characters"};
 try{return{ok:true,value:{recipientHash:hashRecipient(input.recipient,secret),method:input.method,evidenceRef}}}
 catch(error){return{ok:false,error:error.message}}
}
async function recordOptIn(pool,{ownerId,sessionId,recipient,method,evidenceRef,operatorConfirmed}={}){
 if(!pool||typeof pool.query!=="function")return{ok:false,status:503,error:"PostgreSQL is required"};
 if(typeof ownerId!=="string"||!ownerId||typeof sessionId!=="string"||!sessionId)return{ok:false,status:400,error:"Authenticated owner and session are required"};
 const checked=validateEvidence({recipient,method,evidenceRef,operatorConfirmed});
 if(!checked.ok)return{ok:false,status:400,error:checked.error};
 const id=crypto.randomUUID(),sessionHash=crypto.createHash("sha256").update(sessionId).digest("hex");
 const result=await pool.query("INSERT INTO ultron_whatsapp_opt_ins (id,owner_id,owner_session_hash,recipient_hash,consent_method,evidence_ref) VALUES ($1,$2,$3,$4,$5,$6) RETURNING verified_at",[id,ownerId,sessionHash,checked.value.recipientHash,checked.value.method,checked.value.evidenceRef]);
 return{ok:true,value:{id,recipientFingerprint:checked.value.recipientHash.slice(0,12),method:checked.value.method,evidenceRef:checked.value.evidenceRef,verifiedAt:new Date(result.rows[0].verified_at).toISOString(),verification:"operator_attested"}};
}
async function findActiveOptIn(pool,{ownerId,sessionId,recipient}={}){
 const recipientHash=hashRecipient(recipient),sessionHash=crypto.createHash("sha256").update(String(sessionId||"")).digest("hex");
 const result=await pool.query("SELECT id,verified_at FROM ultron_whatsapp_opt_ins WHERE owner_id=$1 AND owner_session_hash=$2 AND recipient_hash=$3 AND revoked_at IS NULL ORDER BY verified_at DESC LIMIT 1",[ownerId,sessionHash,recipientHash]);
 if(!result.rowCount)return null;
 return{verified:true,evidenceId:result.rows[0].id,verifiedAt:new Date(result.rows[0].verified_at).toISOString(),recipient};
}
async function listOptIns(pool,{ownerId,sessionId}={}){
 const sessionHash=crypto.createHash("sha256").update(String(sessionId||"")).digest("hex");
 const result=await pool.query("SELECT id,recipient_hash,consent_method,evidence_ref,verified_at,revoked_at FROM ultron_whatsapp_opt_ins WHERE owner_id=$1 AND owner_session_hash=$2 ORDER BY verified_at DESC LIMIT 100",[ownerId,sessionHash]);
 return result.rows.map(row=>({id:row.id,recipientFingerprint:String(row.recipient_hash).slice(0,12),method:row.consent_method,evidenceRef:row.evidence_ref,verifiedAt:new Date(row.verified_at).toISOString(),revokedAt:row.revoked_at?new Date(row.revoked_at).toISOString():null,active:!row.revoked_at}));
}
async function revokeOptIn(pool,{id,ownerId,sessionId}={}){
 const sessionHash=crypto.createHash("sha256").update(String(sessionId||"")).digest("hex");
 const result=await pool.query("WITH selected AS (SELECT recipient_hash FROM ultron_whatsapp_opt_ins WHERE id=$1 AND owner_id=$2 AND owner_session_hash=$3 AND revoked_at IS NULL FOR UPDATE) UPDATE ultron_whatsapp_opt_ins SET revoked_at=COALESCE(revoked_at,NOW()) WHERE owner_id=$2 AND owner_session_hash=$3 AND recipient_hash=(SELECT recipient_hash FROM selected) AND revoked_at IS NULL RETURNING id,revoked_at",[id,ownerId,sessionHash]);
 return result.rowCount?{ok:true,revokedAt:new Date(result.rows[0].revoked_at).toISOString()}:{ok:false,status:404,error:"Active recipient opt-in record not found"};
}
module.exports={METHODS,hashRecipient,validateEvidence,recordOptIn,findActiveOptIn,listOptIns,revokeOptIn};
