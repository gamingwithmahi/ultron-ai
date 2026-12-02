"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {buildReadinessReport,WEIGHTS}=require("../lib/readiness");
const healthy=[{id:"database",status:"connected"},{id:"sessions",status:"postgres_persistent"},{id:"ai",status:"configured"},{id:"worker",status:"active"},{id:"execution",status:"disabled"},{id:"migrations",status:"current"},{id:"auditIntegrity",status:"verified"}];
test("readiness requires durable services, current migrations, verified audit and disabled external execution",()=>{
 const report=buildReadinessReport({secureMode:true,checks:[...healthy,{id:"gmail",status:"not_configured"}],now:new Date("2026-11-28T12:00:00.000Z")});
 assert.equal(report.score,100);assert.equal(report.status,"ready");assert.equal(report.externalActionsEnabled,false);assert.equal(report.optionalIntegrations[0].configured,false);assert.ok(report.caveats.some(x=>/not a penetration test/i.test(x)));assert.ok(report.caveats.some(x=>/privileged database operator/i.test(x)));assert.equal(report.total,8);
});
test("readiness degrades when durable services, migrations or audit verification are missing",()=>{
 const report=buildReadinessReport({secureMode:false,checks:[{id:"database",status:"local_json"},{id:"sessions",status:"memory_only"},{id:"ai",status:"not_configured"},{id:"worker",status:"postgres_required"},{id:"execution",status:"disabled"},{id:"migrations",status:"behind"},{id:"auditIntegrity",status:"failed"}]});
 assert.equal(report.score,15);assert.equal(report.status,"critical");assert.equal(report.recommendations.length,7);assert.equal(report.recommendations[0].id,"database");
});
test("optional integrations do not change core readiness score",()=>{
 assert.equal(buildReadinessReport({checks:healthy,secureMode:true}).score,buildReadinessReport({checks:[...healthy,{id:"gmail",status:"oauth_ready"},{id:"calendar",status:"not_configured"}],secureMode:true}).score);
});
test("readiness weights total exactly one hundred and audit/migration controls are mandatory",()=>{
 assert.equal(Object.values(WEIGHTS).reduce((a,b)=>a+b,0),100);
 const report=buildReadinessReport({checks:healthy.filter(x=>x.id!=="migrations"),secureMode:true});
 assert.equal(report.score,90);assert.equal(report.status,"critical");assert.ok(report.recommendations.some(x=>x.id==="migrations"));
 const broken=buildReadinessReport({checks:healthy.map(x=>x.id==="auditIntegrity"?{...x,status:"failed"}:x),secureMode:true});
 assert.equal(broken.score,85);assert.equal(broken.status,"degraded");
});
test("a high numeric score never overrides a failed mandatory production control",()=>{
 const {BLOCKING_CONTROLS}=require("../lib/readiness");
 assert.deepEqual(BLOCKING_CONTROLS,["database","sessions","secureMode","execution","migrations","auditIntegrity"]);
 for(const id of BLOCKING_CONTROLS){
  const checks=healthy.map(item=>item.id===id?{...item,status:id==="execution"?"enabled":"failed"}:item);
  const report=buildReadinessReport({checks,secureMode:id==="secureMode"?false:true});
  assert.notEqual(report.status,"ready",id+" must block production readiness");
 }
});
test("non-blocking AI and worker configuration gaps produce degraded rather than ready",()=>{
 const checks=healthy.map(item=>["ai","worker"].includes(item.id)?{...item,status:"not_configured"}:item);
 const report=buildReadinessReport({checks,secureMode:true});
 assert.equal(report.status,"degraded");
 assert.equal(report.score,80);
});
