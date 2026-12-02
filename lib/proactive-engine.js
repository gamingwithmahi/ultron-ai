"use strict";

const DEFAULT_SETTINGS = Object.freeze({
  enabled: true, intervalSeconds: 60, cpuThresholdPercent: 85,
  heapThresholdPercent: 85, databaseLatencyThresholdMs: 1500, cooldownMinutes: 15
});
function normalizeSettings(input = {}) {
  const number = (key, min, max) => {
    const value = Number(input[key] ?? DEFAULT_SETTINGS[key]);
    return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : DEFAULT_SETTINGS[key];
  };
  return {
    enabled: input.enabled === undefined ? DEFAULT_SETTINGS.enabled : input.enabled === true,
    intervalSeconds: number("intervalSeconds", 30, 300),
    cpuThresholdPercent: number("cpuThresholdPercent", 50, 99),
    heapThresholdPercent: number("heapThresholdPercent", 50, 99),
    databaseLatencyThresholdMs: number("databaseLatencyThresholdMs", 250, 10000),
    cooldownMinutes: number("cooldownMinutes", 5, 240)
  };
}
function evaluateHealthTriggers(snapshot = {}, settings = DEFAULT_SETTINGS) {
  const config = normalizeSettings(settings); if (!config.enabled) return [];
  const alerts = [], cpu = Number(snapshot.cpuPercent), heap = Number(snapshot.heapUsedPercent), latency = Number(snapshot.databaseLatencyMs);
  if (Number.isFinite(cpu) && cpu >= config.cpuThresholdPercent) alerts.push({ key:"cpu_high", severity:"high", title:"High CPU usage", message:"ULTRON process CPU usage is "+cpu.toFixed(1)+"%." });
  if (Number.isFinite(heap) && heap >= config.heapThresholdPercent) alerts.push({ key:"heap_high", severity:"high", title:"High Node.js heap usage", message:"ULTRON heap usage is "+heap.toFixed(1)+"%." });
  if (snapshot.databaseStatus === "unavailable") alerts.push({ key:"database_down", severity:"critical", title:"Database health check failed", message:"ULTRON could not verify its configured database." });
  else if (Number.isFinite(latency) && latency >= config.databaseLatencyThresholdMs) alerts.push({ key:"database_slow", severity:"high", title:"Database response is slow", message:"Database health check took "+Math.round(latency)+" ms." });
  return alerts;
}
const AGENT_ROLES = Object.freeze({
  coding:{id:"coding",name:"Coding Agent",responsibility:"Inspect code, propose a scoped implementation, and define tests."},
  research:{id:"research",name:"Research Agent",responsibility:"Identify evidence, assumptions, and source-verification needs."},
  security:{id:"security",name:"Security & Monitoring Agent",responsibility:"Review risks, privacy boundaries, permissions, and operational health."},
  coordinator:{id:"coordinator",name:"Coordinator Agent",responsibility:"Combine specialist outputs and prepare an operator review summary."}
});
function createAgentPlan({ goal, maxSteps = 8 } = {}) {
  const clean=String(goal||"").replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim().slice(0,1000);
  if(clean.length<8)return{error:"Describe the goal in at least 8 characters."};
  const limit=Math.min(8,Math.max(4,Number(maxSteps)||8));
  const steps=[
    {id:"research",agent:"research",title:"Gather context and requirements",dependsOn:[],output:"Evidence and assumptions"},
    {id:"coding",agent:"coding",title:"Prepare implementation proposal",dependsOn:["research"],output:"Scoped change proposal and test plan"},
    {id:"security",agent:"security",title:"Review safety, privacy, and failure modes",dependsOn:["research","coding"],output:"Risk findings and required safeguards"},
    {id:"synthesis",agent:"coordinator",title:"Synthesize plan for operator review",dependsOn:["coding","security"],output:"Prioritized plan and approval checkpoints"}
  ].slice(0,limit);
  return{id:require("node:crypto").randomUUID(),goal:clean,createdAt:new Date().toISOString(),status:"proposal_only",steps,executionEnabled:false,externalActionsEnabled:false,safety:{approvalRequiredForSensitiveActions:true,approvalUnlocksExecution:false,realMoneyTradingEnabled:false},note:"This is a planning proposal. Agents do not execute code changes, external actions, or transactions."};
}
function createProactiveMonitor({getSnapshot,getSettings,onAlert,now=Date.now}={}) {
  if(typeof getSnapshot!=="function"||typeof onAlert!=="function")throw new Error("Snapshot and alert callbacks are required");
  let timer=null,lastTickAt=0;const lastSent=new Map(),active=new Set();
  async function safeAlert(alert,meta){try{await onAlert(alert,meta)}catch(error){/* Alert persistence must never prevent application startup or monitoring. */}}
  async function tick(){
    const settings=normalizeSettings(typeof getSettings==="function"?getSettings():{});if(!settings.enabled)return;
    try{
      const alerts=evaluateHealthTriggers(await getSnapshot(),settings),current=new Set(alerts.map(alert=>alert.key));
      for(const alert of alerts){const last=lastSent.get(alert.key)||0;if(!active.has(alert.key)||now()-last>=settings.cooldownMinutes*60000){await safeAlert(alert,{recovered:false});lastSent.set(alert.key,now())}}
      for(const key of active)if(!current.has(key))await safeAlert({key,title:"System condition recovered",message:"The monitored condition "+key+" is no longer above its alert threshold.",severity:"normal"},{recovered:true});
      active.clear();for(const key of current)active.add(key);
    }catch(error){const key="monitor_error";if(!lastSent.has(key)||now()-lastSent.get(key)>=settings.cooldownMinutes*60000){await safeAlert({key,title:"Proactive monitor unavailable",message:"ULTRON could not complete a health monitoring cycle.",severity:"high"},{recovered:false});lastSent.set(key,now())}}
  }
  return{
    async start(){if(timer)return;lastTickAt=now();await tick();timer=setInterval(()=>{const settings=normalizeSettings(typeof getSettings==="function"?getSettings():{});if(now()-lastTickAt>=settings.intervalSeconds*1000){lastTickAt=now();void tick()}},30000);if(timer.unref)timer.unref()},
    async stop(){if(timer)clearInterval(timer);timer=null},
    tick
  };
}
module.exports={DEFAULT_SETTINGS,normalizeSettings,evaluateHealthTriggers,AGENT_ROLES,createAgentPlan,createProactiveMonitor};
