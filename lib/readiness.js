"use strict";
const WEIGHTS=Object.freeze({database:20,sessions:10,ai:10,worker:10,secureMode:10,execution:15,migrations:10,auditIntegrity:15});
const BLOCKING_CONTROLS=Object.freeze(["database","sessions","secureMode","execution","migrations","auditIntegrity"]);
function buildReadinessReport({checks=[],secureMode=false,now=new Date()}={}){
 const byId=new Map(checks.map(item=>[item.id,item]));
 const rules=[
  {id:"database",label:"Durable primary storage",weight:WEIGHTS.database,ok:byId.get("database")?.status==="connected",remediation:"Restore PostgreSQL connectivity and verify network access."},
  {id:"sessions",label:"Persistent login sessions",weight:WEIGHTS.sessions,ok:byId.get("sessions")?.status==="postgres_persistent",remediation:"Enable PostgreSQL-backed sessions; process-local sessions are not durable."},
  {id:"ai",label:"AI provider configured",weight:WEIGHTS.ai,ok:byId.get("ai")?.status==="configured",remediation:"Configure the selected AI provider key. Key presence does not prove provider connectivity."},
  {id:"worker",label:"Background worker",weight:WEIGHTS.worker,ok:byId.get("worker")?.status==="active",remediation:"Restore PostgreSQL and verify the background worker starts."},
  {id:"secureMode",label:"Production secure mode",weight:WEIGHTS.secureMode,ok:secureMode===true,remediation:"Run with production security settings and validated secrets."},
  {id:"execution",label:"External execution safety gate",weight:WEIGHTS.execution,ok:byId.get("execution")?.status==="disabled",remediation:"Keep external actions disabled until a reviewed, approval-bound executor exists."},
  {id:"migrations",label:"Database schema current",weight:WEIGHTS.migrations,ok:byId.get("migrations")?.status==="current",remediation:"Apply and verify all versioned PostgreSQL migrations before accepting production traffic."},
  {id:"auditIntegrity",label:"Authoritative audit integrity",weight:WEIGHTS.auditIntegrity,ok:byId.get("auditIntegrity")?.status==="verified",remediation:"Investigate audit verification failures or restore PostgreSQL audit-stream availability before treating the system as ready."}
 ];
 const score=rules.reduce((sum,item)=>sum+(item.ok?item.weight:0),0),failed=rules.filter(item=>!item.ok);
 const blockingFailures=failed.filter(item=>BLOCKING_CONTROLS.includes(item.id));
 const status=blockingFailures.length?"critical":failed.length?"degraded":"ready";
 const optional=["gmail","calendar"].map(id=>byId.get(id)).filter(Boolean).map(item=>({id:item.id,status:item.status,configured:["oauth_ready","connected"].includes(item.status)}));
 return{generatedAt:now.toISOString(),score,maximum:100,status,passed:rules.length-failed.length,total:rules.length,checks:rules.map(({remediation,...item})=>({...item,status:item.ok?"pass":"needs_attention"})),recommendations:failed.map(item=>({id:item.id,priority:item.weight>=20?"high":"normal",message:item.remediation})),optionalIntegrations:optional,caveats:["This is a configuration and control-posture score, not a penetration test or uptime guarantee.","AI key presence does not verify provider API connectivity.","A valid hash chain is tamper-evident but cannot by itself prevent a privileged database operator from rewriting the entire chain or deleting its tail.","Optional Google integrations do not reduce the core readiness score.","External write actions remain disabled."],externalActionsEnabled:false};
}
module.exports={WEIGHTS,BLOCKING_CONTROLS,buildReadinessReport};