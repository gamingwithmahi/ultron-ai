"use strict";
const WEIGHTS=Object.freeze({database:30,sessions:15,ai:15,worker:10,secureMode:15,execution:15});
function buildReadinessReport({checks=[],secureMode=false,now=new Date()}={}){
 const byId=new Map(checks.map(item=>[item.id,item]));
 const rules=[
  {id:"database",label:"Durable primary storage",weight:30,ok:byId.get("database")?.status==="connected",remediation:"Restore PostgreSQL connectivity and verify network access."},
  {id:"sessions",label:"Persistent login sessions",weight:15,ok:byId.get("sessions")?.status==="postgres_persistent",remediation:"Enable PostgreSQL-backed sessions; process-local sessions are not durable."},
  {id:"ai",label:"AI provider configured",weight:15,ok:byId.get("ai")?.status==="configured",remediation:"Configure the selected AI provider key. Key presence does not prove provider connectivity."},
  {id:"worker",label:"Background worker",weight:10,ok:byId.get("worker")?.status==="active",remediation:"Restore PostgreSQL and verify the background worker starts."},
  {id:"secureMode",label:"Production secure mode",weight:15,ok:secureMode===true,remediation:"Run with production security settings and validated secrets."},
  {id:"execution",label:"External execution safety gate",weight:15,ok:byId.get("execution")?.status==="disabled",remediation:"Keep external actions disabled until a reviewed, approval-bound executor exists."}
 ];
 const score=rules.reduce((sum,item)=>sum+(item.ok?item.weight:0),0),failed=rules.filter(item=>!item.ok);
 const optional=["gmail","calendar"].map(id=>byId.get(id)).filter(Boolean).map(item=>({id:item.id,status:item.status,configured:["oauth_ready","connected"].includes(item.status)}));
 return{generatedAt:now.toISOString(),score,maximum:100,status:score>=90?"ready":score>=65?"degraded":"critical",passed:rules.length-failed.length,total:rules.length,checks:rules.map(({remediation,...item})=>({...item,status:item.ok?"pass":"needs_attention"})),recommendations:failed.map(item=>({id:item.id,priority:item.weight>=20?"high":"normal",message:item.remediation})),optionalIntegrations:optional,caveats:["This is a configuration and control-posture score, not a penetration test or uptime guarantee.","AI key presence does not verify provider API connectivity.","Optional Google integrations do not reduce the core readiness score.","External write actions remain disabled."],externalActionsEnabled:false};
}
module.exports={WEIGHTS,buildReadinessReport};
