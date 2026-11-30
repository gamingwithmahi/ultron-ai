"use strict";
const SCAN_JOB_ID="system:approval-sla-scan";
async function enqueueApprovalSlaScan(pool){
 if(!pool)return false;
 const result=await pool.query("INSERT INTO ultron_jobs (id,job_type,payload,status,max_attempts,available_at) VALUES ($1,'approval.sla_scan','{}'::jsonb,'queued',4,NOW()) ON CONFLICT (id) DO UPDATE SET status='queued',attempts=0,max_attempts=4,available_at=NOW(),locked_at=NULL,locked_by=NULL,last_error=NULL,result=NULL,updated_at=NOW() WHERE ultron_jobs.status IN ('completed','failed') RETURNING id",[SCAN_JOB_ID]);
 return result.rowCount>0;
}
function createApprovalSlaScheduler({pool,intervalMs=60000,logger=console}){
 if(!pool)throw new Error("A PostgreSQL pool is required for the approval SLA scheduler");
 let timer=null,stopped=true,inFlight=false;
 async function tick(){if(stopped||inFlight)return;inFlight=true;try{await enqueueApprovalSlaScan(pool)}catch(error){logger.error?.("Approval SLA scheduler cycle failed:",error.message)}finally{inFlight=false}}
 return{start(){if(!stopped)return;stopped=false;void tick();timer=setInterval(()=>{void tick()},intervalMs);timer.unref?.()},async stop(){stopped=true;if(timer)clearInterval(timer);timer=null;while(inFlight)await new Promise(resolve=>setTimeout(resolve,10))}};
}
module.exports={SCAN_JOB_ID,enqueueApprovalSlaScan,createApprovalSlaScheduler};
