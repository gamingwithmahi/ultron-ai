"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {buildReadinessReport}=require("../lib/readiness");
test("readiness score rewards durable core services and disabled external executor",()=>{
 const report=buildReadinessReport({secureMode:true,checks:[{id:"database",status:"connected"},{id:"sessions",status:"postgres_persistent"},{id:"ai",status:"configured"},{id:"worker",status:"active"},{id:"execution",status:"disabled"},{id:"gmail",status:"not_configured"}],now:new Date("2026-11-28T12:00:00.000Z")});
 assert.equal(report.score,100);assert.equal(report.status,"ready");assert.equal(report.externalActionsEnabled,false);assert.equal(report.optionalIntegrations[0].configured,false);assert.ok(report.caveats.some(x=>/not a penetration test/i.test(x)));
});
test("readiness degrades when durable services or security controls are missing",()=>{
 const report=buildReadinessReport({secureMode:false,checks:[{id:"database",status:"local_json"},{id:"sessions",status:"memory_only"},{id:"ai",status:"not_configured"},{id:"worker",status:"postgres_required"},{id:"execution",status:"disabled"}]});
 assert.equal(report.score,15);assert.equal(report.status,"critical");assert.equal(report.recommendations.length,5);assert.equal(report.recommendations[0].id,"database");
});
test("optional integrations do not change core readiness score",()=>{
 const base=[{id:"database",status:"connected"},{id:"sessions",status:"postgres_persistent"},{id:"ai",status:"configured"},{id:"worker",status:"active"},{id:"execution",status:"disabled"}];
 assert.equal(buildReadinessReport({checks:base,secureMode:true}).score,buildReadinessReport({checks:[...base,{id:"gmail",status:"oauth_ready"},{id:"calendar",status:"not_configured"}],secureMode:true}).score);
});
