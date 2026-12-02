"use strict";
const crypto=require("node:crypto");
const JOB_TYPE="agent.multi_run";
const MAX_ATTEMPTS=1;
function validateIdempotencyKey(value){
 const key=String(value||"").trim();
 return /^[A-Za-z0-9._~-]{16,128}$/.test(key)?{ok:true,key}:{ok:false,error:"Idempotency-Key must be 16–128 URL-safe characters."};
}
function hashGoal(goal){return crypto.createHash("sha256").update(String(goal)).digest("hex")}
async function enqueueAgentRun(pool,{goal,ownerSessionHash,idempotencyKey,learningMemoryEnabled=false}={}){
 if(!pool) return {ok:false,status:503,error:"Durable Agent Runs require PostgreSQL."};
 const key=validateIdempotencyKey(idempotencyKey);if(!key.ok)return{ok:false,status:400,error:key.error};
 if(!/^[a-f0-9]{64}$/i.test(String(ownerSessionHash||"")))return{ok:false,status:400,error:"Invalid operator session context."};
 const scope="agent-run:"+ownerSessionHash,requestHash=hashGoal(goal),client=await pool.connect();
 try{
  await client.query("BEGIN");
  await client.query("SELECT pg_advisory_xact_lock(hashtext($1))",[scope+":"+key.key]);
  const prior=await client.query("SELECT request_hash,response,expires_at FROM ultron_idempotency_keys WHERE scope_key=$1 AND idempotency_key=$2 FOR UPDATE",[scope,key.key]);
  if(prior.rowCount&&new Date(prior.rows[0].expires_at).getTime()>Date.now()){
   if(prior.rows[0].request_hash!==requestHash){await client.query("ROLLBACK");return{ok:false,status:409,error:"This idempotency key was already used for a different Agent task."}}
   await client.query("COMMIT");return{ok:true,replayed:true,job:prior.rows[0].response};
  }
  if(prior.rowCount)await client.query("DELETE FROM ultron_idempotency_keys WHERE scope_key=$1 AND idempotency_key=$2",[scope,key.key]);
  const id=crypto.randomUUID(),payload={goal:String(goal),ownerSessionHash,kind:"internal_analysis",learningMemoryEnabled:learningMemoryEnabled===true};
  const inserted=await client.query("INSERT INTO ultron_jobs (id,job_type,payload,status,max_attempts) VALUES ($1,$2,$3::jsonb,'queued',$4) RETURNING id,job_type,status,attempts,max_attempts,created_at",[id,JOB_TYPE,JSON.stringify(payload),MAX_ATTEMPTS]);
  const response={id:inserted.rows[0].id,status:inserted.rows[0].status,jobType:JOB_TYPE};
  await client.query("INSERT INTO ultron_idempotency_keys (scope_key,idempotency_key,request_hash,response,expires_at) VALUES ($1,$2,$3,$4::jsonb,NOW()+INTERVAL '24 hours')",[scope,key.key,requestHash,JSON.stringify(response)]);
  await client.query("COMMIT");return{ok:true,replayed:false,job:response};
 }catch(error){try{await client.query("ROLLBACK")}catch{}throw error}
 finally{client.release()}
}
async function getAgentRun(pool,{id,ownerSessionHash}={}){
 const result=await pool.query("SELECT id,job_type,status,result,last_error,attempts,max_attempts,created_at,updated_at FROM ultron_jobs WHERE id=$1 AND job_type=$2 AND payload->>'ownerSessionHash'=$3",[id,JOB_TYPE,ownerSessionHash]);
 return result.rowCount?result.rows[0]:null;
}
async function listAgentRuns(pool,{ownerSessionHash,limit=10}={}){
 const safeLimit=Math.min(20,Math.max(1,Number(limit)||10));
 const result=await pool.query("SELECT id,job_type,status,result,last_error,attempts,max_attempts,created_at,updated_at FROM ultron_jobs WHERE job_type=$1 AND payload->>'ownerSessionHash'=$2 ORDER BY created_at DESC LIMIT $3",[JOB_TYPE,ownerSessionHash,safeLimit]);
 return result.rows;
}
module.exports={JOB_TYPE,MAX_ATTEMPTS,validateIdempotencyKey,hashGoal,enqueueAgentRun,getAgentRun,listAgentRuns};
