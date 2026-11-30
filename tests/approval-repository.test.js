"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const repository=require("../lib/approval-repository");
const policy=require("../lib/approval-policy");

function poolWith(handler){
 const calls=[];
 const client={query:async(sql,params)=>{calls.push({sql,params});return handler(sql,params,calls)},release(){calls.push({sql:"RELEASE"})}};
 return{calls,pool:{connect:async()=>client,query:async(sql,params)=>handler(sql,params,calls)}};
}

test("approval create takes a transaction-scoped queue lock before enforcing the pending limit",async()=>{
 const {pool,calls}=poolWith(async sql=>{
  if(sql.includes("COUNT(*)"))return{rows:[{count:0}]};
  return{rowCount:1,rows:[]};
 });
 const item=policy.createApprovalRecord({title:"Review draft",details:"Review exact draft before any external action.",actionType:"send_message",risk:"medium"},new Date(),"operator","session").value;
 const result=await repository.createApproval(pool,item);
 assert.equal(result.ok,true);
 assert.ok(calls.findIndex(x=>x.sql==="BEGIN")<calls.findIndex(x=>x.sql.includes("pg_advisory_xact_lock")));
 assert.ok(calls.some(x=>x.sql.includes("INSERT INTO ultron_approvals")));
 assert.ok(calls.some(x=>x.sql==="COMMIT"));
});

test("approval queue limit is checked inside the same serialized transaction",async()=>{
 const {pool,calls}=poolWith(async sql=>sql.includes("COUNT(*)")?{rows:[{count:50}]}:{rowCount:1,rows:[]});
 const item=policy.createApprovalRecord({title:"Review draft",details:"Review exact draft before any external action.",actionType:"send_message",risk:"medium"}).value;
 const result=await repository.createApproval(pool,item);
 assert.equal(result.ok,false);
 assert.equal(result.status,429);
 assert.ok(calls.some(x=>x.sql==="ROLLBACK"));
 assert.equal(calls.some(x=>x.sql.includes("INSERT INTO ultron_approvals")),false);
});

test("approval review locks the authoritative row and performs a revision-checked update",async()=>{
 const now=new Date("2026-11-30T12:00:00.000Z");
 const item=policy.createApprovalRecord({title:"Review draft",details:"Review exact draft before any external action.",actionType:"send_message",risk:"medium"},now,"operator","session-alpha").value;
 const {pool,calls}=poolWith(async(sql)=> {
  if(sql.includes("SELECT payload,revision"))return{rowCount:1,rows:[{payload:structuredClone(item),revision:3}]};
  if(sql.includes("UPDATE ultron_approvals"))return{rowCount:1,rows:[{revision:4}]};
  return{rowCount:1,rows:[]};
 });
 const result=await repository.reviewApproval(pool,{id:item.id,decision:"approved",operatorId:"operator",sessionId:"session-alpha",now});
 assert.equal(result.ok,true);
 assert.equal(result.value.status,"approved");
 assert.equal(result.value.executionEnabled,false);
 assert.equal(result.value.executionStatus,"not_executed");
 assert.ok(calls.some(x=>/FOR UPDATE/.test(x.sql)));
 assert.ok(calls.some(x=>/revision=revision\+1/.test(x.sql)));
});

test("approval review rejects a different authenticated session without updating the row",async()=>{
 const item=policy.createApprovalRecord({title:"Review draft",details:"Review exact draft before any external action.",actionType:"send_message",risk:"medium"},new Date(),"operator","session-alpha").value;
 const {pool,calls}=poolWith(async(sql)=>sql.includes("SELECT payload,revision")?{rowCount:1,rows:[{payload:structuredClone(item),revision:1}]}:{rowCount:1,rows:[]});
 const result=await repository.reviewApproval(pool,{id:item.id,decision:"approved",operatorId:"operator",sessionId:"session-beta"});
 assert.equal(result.ok,false);
 assert.equal(result.status,409);
 assert.match(result.error,/different authenticated session/i);
 assert.equal(calls.some(x=>x.sql.includes("UPDATE ultron_approvals")),false);
});

test("approval review returns conflict if revision-checked update affects no row",async()=>{
 const item=policy.createApprovalRecord({title:"Review draft",details:"Review exact draft before any external action.",actionType:"send_message",risk:"medium"}).value;
 const {pool}=poolWith(async(sql)=> {
  if(sql.includes("SELECT payload,revision"))return{rowCount:1,rows:[{payload:structuredClone(item),revision:8}]};
  if(sql.includes("UPDATE ultron_approvals"))return{rowCount:0,rows:[]};
  return{rowCount:1,rows:[]};
 });
 const result=await repository.reviewApproval(pool,{id:item.id,decision:"rejected",operatorId:"operator",sessionId:""});
 assert.equal(result.ok,false);
 assert.equal(result.status,409);
});
