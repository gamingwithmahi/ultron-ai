"use strict";
const crypto=require("node:crypto");
const MAX_GOAL=1000;
const RULES=[
 {id:"security",patterns:/security|privacy|permission|auth|login|csrf|token|secret|vulnerab|audit|protect|সুরক্ষা|নিরাপত্তা/i,agents:["security","coding"],reason:"Security-sensitive scope"},
 {id:"engineering",patterns:/code|build|develop|implement|bug|error|deploy|api|database|server|app|website|software|কোড|তৈরি|ডেভেলপ/i,agents:["coding","security","research"],reason:"Engineering and validation work"},
 {id:"research",patterns:/research|compare|analysis|market|competitor|source|verify|investigate|trend|গবেষণা|বিশ্লেষণ/i,agents:["research","security"],reason:"Evidence and source verification"},
 {id:"finance",patterns:/money|transfer|payment|bank|trade|trading|stock|crypto|investment|টাকা|লেনদেন|ট্রেড/i,agents:["research","security"],reason:"Financial-risk review required"},
 {id:"communication",patterns:/email|gmail|whatsapp|message|send|publish|post|calendar|meeting|ইমেইল|মেসেজ/i,agents:["research","security"],reason:"External communication boundary review"},
 {id:"productivity",patterns:/plan|schedule|task|workflow|organize|priority|productivity|পরিকল্পনা|কাজ|সময়/i,agents:["research","coordinator"],reason:"Sequencing and dependency planning"}
];
function sanitizeGoal(input){
 if(typeof input!=="string")return{ok:false,error:"A task description is required."};
 const goal=input.replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim();
 if(goal.length<8)return{ok:false,error:"Describe the goal in at least 8 characters."};
 if(goal.length>MAX_GOAL)return{ok:false,error:"Goal must be 1000 characters or fewer."};
 return{ok:true,goal};
}
function classify(goal){
 const matched=RULES.filter(rule=>rule.patterns.test(goal));
 const ids=[...new Set(matched.map(x=>x.id))];
 const sensitive=/money|transfer|payment|bank|trade|trading|stock|crypto|investment|email|gmail|whatsapp|message|send|publish|post|calendar|লেনদেন|ট্রেড/i.test(goal);
 const high=/delete|remove|wipe|credential|password|secret|security|privacy|payment|bank|transfer|trading|real[- ]?money|send|publish|লেনদেন|ট্রেড/i.test(goal);
 return{domains:ids.length?ids:["general"],riskLevel:high?"high":sensitive?"elevated":"standard",sensitiveBoundary:sensitive,matchedRules:matched.map(x=>x.reason)};
}
function createAdaptivePlan({goal,maxSteps=8,history={}}={}){
 const valid=sanitizeGoal(goal);if(!valid.ok)return{error:valid.error};
 const clean=valid.goal,profile=classify(clean),limit=Math.min(8,Math.max(4,Number(maxSteps)||8));
 const steps=[
 {id:"scope",agent:"research",title:"Clarify requirements and assumptions",dependsOn:[],output:"Scope, constraints, evidence gaps",acceptance:"Goal, assumptions, and exclusions are explicit."},
 {id:"design",agent:profile.domains.includes("engineering")?"coding":"research",title:profile.domains.includes("engineering")?"Prepare technical approach and validation plan":"Develop domain-specific options and evidence plan",dependsOn:["scope"],output:"Options, dependencies, and measurable outcomes",acceptance:"Each recommendation is linked to a requirement or stated assumption."},
 {id:"risk",agent:"security",title:"Review risks, privacy, and failure modes",dependsOn:["scope","design"],output:"Risk register and safeguards",acceptance:"Sensitive boundaries, data exposure, and failure recovery are identified."},
 {id:"review",agent:"research",title:"Independently challenge assumptions and coverage",dependsOn:["design","risk"],output:"Gaps, contradictions, and corrections",acceptance:"Material claims and unresolved issues are clearly labelled."},
 {id:"synthesis",agent:"coordinator",title:"Prioritize deliverables and operator checkpoints",dependsOn:["review"],output:"Ordered roadmap and acceptance checklist",acceptance:"Every stage has an owner, dependency, and verification condition."}
 ];
 if(profile.sensitiveBoundary)steps.splice(4,0,{id:"approval-gate",agent:"security",title:"Define explicit operator approval checkpoints",dependsOn:["risk"],output:"Approval-only action boundary",acceptance:"No external write or financial action is executable from this plan."});
 const completed=Number(history.completed)||0,partial=Number(history.partial)||0,failed=Number(history.failed)||0,total=completed+partial+failed;
 let adaptation={applied:false,reason:"Not enough completed run history to adapt planning."};
 if(total>=3&&completed/total<0.7){steps.splice(steps.length-1,0,{id:"recovery-validation",agent:"security",title:"Add a recovery and pre-completion validation checkpoint",dependsOn:["review"],output:"Failure recovery and validation checklist",acceptance:"Known failure patterns have a retry-safe recovery or manual escalation path."});adaptation={applied:true,reason:"Recent run completion ratio is below 70%; adding an explicit recovery validation stage.",sampleSize:total,completionRatio:Number((completed/total).toFixed(2))};}
 const selected=steps.slice(0,limit);
 const routing=[...new Set(selected.map(x=>x.agent))];
 return{id:crypto.randomUUID(),goal:clean,createdAt:new Date().toISOString(),status:"proposal_only",strategy:"risk_aware_adaptive",complexity:profile.domains.length>=3?"high":profile.domains.length===2?"medium":"standard",riskLevel:profile.riskLevel,domains:profile.domains,matchedRules:profile.matchedRules,agentRouting:routing,adaptation,steps:selected,acceptanceCriteria:selected.map(x=>x.acceptance),approvalCheckpoints:profile.sensitiveBoundary?["Operator review before any external communication, publishing, calendar mutation, file deletion, payment, or trade.","Approval does not unlock execution."]:["Operator reviews the proposed plan before implementation."],executionEnabled:false,externalActionsEnabled:false,safety:{noToolExecution:true,noCodeMutation:true,noExternalWrites:true,approvalRequiredForSensitiveActions:true,approvalUnlocksExecution:false,moneyTransferEnabled:false,realTradingEnabled:false},note:"Adaptive planning is a deterministic proposal. Historical outcomes adjust validation depth only; no task or external action is executed."};
}
function normalizeAnalytics(row={}){
 const total=Number(row.total_runs)||0,completed=Number(row.completed_runs)||0,partial=Number(row.partial_runs)||0,failed=Number(row.failed_runs)||0;
 const ratio=total?completed/total:0;
 return{windowDays:30,total,completed,partial,failed,queued:Number(row.queued_runs)||0,running:Number(row.running_runs)||0,averageDurationSeconds:row.average_duration_seconds===null||row.average_duration_seconds===undefined?null:Number(Number(row.average_duration_seconds).toFixed(1)),completionRate:total?Number((ratio*100).toFixed(1)):null,peerReviewFailures:Number(row.peer_review_failures)||0,planningSignal:total<3?"collecting_baseline":ratio<0.7?"add_validation_checkpoints":"standard_validation",safety:{externalActionsEnabled:false,executionEnabled:false}};
}
module.exports={MAX_GOAL,sanitizeGoal,classify,createAdaptivePlan,normalizeAnalytics};
