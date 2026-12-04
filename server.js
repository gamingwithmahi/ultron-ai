require("dotenv").config();
const express=require("express"),helmet=require("helmet"),rateLimit=require("express-rate-limit"),path=require("path"),fs=require("fs"),crypto=require("crypto");
const {generateAssistantReply}=require("./lib/ai-provider");
const multiAgentRuntime=require("./lib/multi-agent-runtime");
const agentJobQueue=require("./lib/agent-job-queue");
const agentMemory=require("./lib/agent-memory");
const adaptivePlanner=require("./lib/adaptive-planner");
const visionProvider=require("./lib/vision-provider");
const {synthesizeSpeech}=require("./lib/elevenlabs-provider");
const httpSafety=require("./lib/http-safety");
const {Pool}=require("pg");
const {runMigrations,syncProjection,MIGRATIONS}=require("./lib/db-migrations");
const {createJobWorker}=require("./lib/job-worker");
const {createApprovalSlaScheduler}=require("./lib/approval-sla-scheduler");
const googleOAuth=require("./lib/google-oauth");
const {buildIntelligenceSnapshot}=require("./lib/intelligence");
const {buildConfigurationReport}=require("./lib/configuration");
const approvalPolicy=require("./lib/approval-policy");
const approvalRepository=require("./lib/approval-repository");
const externalActionExecutor=require("./lib/external-action-executor");
const directMessageCommand=require("./lib/direct-message-command");
const directMessageIntent=require("./lib/direct-message-intent");
const whatsappCloud=require("./lib/whatsapp-cloud");
const whatsappOptIns=require("./lib/whatsapp-optin-repository");
const auditRepository=require("./lib/audit-repository");
const capabilityPolicy=require("./lib/capability-policy");
const capabilityGuard=require("./lib/capability-guard");
const systemControl=require("./lib/system-control");
const systemHealth=require("./lib/system-health");
const proactiveEngine=require("./lib/proactive-engine");
const securityEvents=require("./lib/security-events");
const agentOrchestrator=require("./lib/agent-orchestrator");
const memorySearch=require("./lib/memory-search");
const memoryRecords=require("./lib/memory-records");
const assistantContext=require("./lib/assistant-context");
const workspaceIntel=require("./lib/google-workspace-intelligence");
const workflowEngine=require("./lib/workflow-engine");
const taskIntel=require("./lib/task-intelligence");
const notificationIntel=require("./lib/notification-intelligence");
const focusEngine=require("./lib/focus-sessions");
const executiveBrain=require("./lib/executive-brain");
const researchEngine=require("./lib/research-engine");
const {createShutdownHandler}=require("./lib/lifecycle");
const telemetry=require("./lib/telemetry");
const auditLog=require("./lib/audit-log");
const dataExport=require("./lib/data-export");
const codingAgentPolicy=require("./lib/coding-agent-policy");
const codingProposalRepository=require("./lib/coding-proposal-repository");
const readiness=require("./lib/readiness");
const privacyPolicy=require("./lib/privacy-settings");
const {validateProductionEnvironment}=require("./lib/production-config");
const bootstrapAdmin=require("./lib/admin-bootstrap");
const devicePairing=require("./lib/device-pairing");
const whatsappWebhook=require("./lib/whatsapp-webhook");
const app=express(),PORT=Number(process.env.PORT||8080),HOST=process.env.HOST||(process.env.NODE_ENV==="production"?"0.0.0.0":"127.0.0.1");
const DATA_DIR=process.env.ULTRON_DATA_DIR?path.resolve(process.env.ULTRON_DATA_DIR):path.join(__dirname,"data"),STORE_FILE=path.join(DATA_DIR,"store.json"),SESSION_TTL=30*24*60*60*1000,SECURE=process.env.NODE_ENV==="production";
const sessions=new Map(),processStartedAt=process.hrtime.bigint();let lastSecurityAlertAt=0;let store={version:2,admin:null,approvals:[],audit:[],tasks:[],memories:[],notifications:[],focusSessions:[],reminders:[],workflows:[],codingProposals:[],proactivity:proactiveEngine.normalizeSettings(),privacySettings:privacyPolicy.normalizePrivacySettings(),systemControl:systemControl.normalizeControlState()},writeQueue=Promise.resolve();
const pgSslMode=String(process.env.PGSSLMODE||"require").toLowerCase();
if(!["verify-full","require","disable"].includes(pgSslMode))throw new Error("PGSSLMODE must be verify-full, require, or disable");
const pool=process.env.DATABASE_URL?new Pool({connectionString:process.env.DATABASE_URL,ssl:pgSslMode==="disable"?false:{rejectUnauthorized:pgSslMode==="verify-full"},max:5,idleTimeoutMillis:30000,connectionTimeoutMillis:10000}):null;
app.disable("x-powered-by");app.set("trust proxy",process.env.TRUST_PROXY==="true"?1:false);
app.use(helmet({contentSecurityPolicy:{directives:{defaultSrc:["'self'"],scriptSrc:["'self'"],styleSrc:["'self'","'unsafe-inline'","https://fonts.googleapis.com"],fontSrc:["'self'","https://fonts.gstatic.com","data:"],imgSrc:["'self'","data:","https:","blob:"],connectSrc:["'self'"],objectSrc:["'none'"],frameAncestors:["'none'"],upgradeInsecureRequests:null}}}));
app.use("/api/webhooks/whatsapp",express.raw({type:"application/json",limit:"1mb"}));
const requestBodyPolicy=require("./lib/request-body-policy");
const defaultJsonParser=express.json({limit:requestBodyPolicy.DEFAULT_JSON_LIMIT});
const codingProposalJsonParser=express.json({limit:requestBodyPolicy.CODING_PROPOSAL_JSON_LIMIT});
app.use((req,res,next)=>{
 const parser=requestBodyPolicy.isLargeCodingProposalRequest(req.method,req.path)?codingProposalJsonParser:defaultJsonParser;
 parser(req,res,next);
});app.use("/api",(req,res,next)=>{res.set("Cache-Control","no-store");next()});app.use("/api",rateLimit({windowMs:15*60*1000,limit:600,standardHeaders:"draft-7",legacyHeaders:false,handler:(_req,res)=>res.status(429).json({error:"API rate limit reached. Please wait briefly and retry.",code:"API_RATE_LIMITED"})}));
const whatsappWebhookLimiter=rateLimit({windowMs:15*60*1000,limit:120,standardHeaders:"draft-7",legacyHeaders:false,handler:(_req,res)=>res.status(429).json({error:"Webhook rate limit reached",code:"WEBHOOK_RATE_LIMITED"})});
app.get("/api/webhooks/whatsapp",whatsappWebhookLimiter,(req,res)=>{
 const challenge=whatsappWebhook.verifyChallenge({mode:req.query["hub.mode"],token:req.query["hub.verify_token"],challenge:req.query["hub.challenge"],expectedToken:process.env.WHATSAPP_VERIFY_TOKEN});
 if(challenge===null)return res.status(403).type("text").send("Webhook verification failed");
 return res.status(200).type("text").send(challenge);
});
app.post("/api/webhooks/whatsapp",whatsappWebhookLimiter,async(req,res)=>{
 const appSecret=process.env.WHATSAPP_APP_SECRET;
 if(!appSecret||!process.env.WHATSAPP_VERIFY_TOKEN)return res.status(503).json({error:"WhatsApp webhook is not configured",code:"WEBHOOK_NOT_CONFIGURED"});
 if(!pool)return res.status(503).json({error:"Durable webhook storage is unavailable",code:"WEBHOOK_STORAGE_UNAVAILABLE"});
 const rawBody=req.body;
 if(!whatsappWebhook.verifySignature(rawBody,req.get("x-hub-signature-256"),appSecret))return res.status(401).json({error:"Webhook signature invalid",code:"WEBHOOK_SIGNATURE_INVALID"});
 const parsed=whatsappWebhook.parseVerifiedPayload(rawBody);
 if(!parsed.ok)return res.status(400).json({error:parsed.error,code:"WEBHOOK_PAYLOAD_INVALID"});
 const digest=crypto.createHash("sha256").update(rawBody).digest("hex");
 try{
  const saved=await pool.query("INSERT INTO ultron_webhook_events (provider,payload_digest,event_count) VALUES ('whatsapp',$1,$2) ON CONFLICT (provider,payload_digest) DO NOTHING RETURNING payload_digest",[digest,parsed.messageIds.length]);
  const duplicate=!(saved.rows&&saved.rows.length);
  return res.status(200).json({received:true,duplicate,processed:false,executionEnabled:false,eventCount:parsed.messageIds.length});
 }catch(error){
  console.error("WhatsApp webhook persistence failed:",{errorName:String(error&&error.name||"Error"),errorCode:String(error&&error.code||"").slice(0,40)});
  return res.status(503).json({error:"Webhook persistence temporarily unavailable",code:"WEBHOOK_PERSISTENCE_FAILED"});
 }
});

const authLimiter=rateLimit({windowMs:15*60*1000,limit:8,standardHeaders:"draft-7",legacyHeaders:false,message:{error:"Too many authentication attempts. Try again later."}});
const chatLimiter=rateLimit({windowMs:15*60*1000,limit:25,standardHeaders:"draft-7",legacyHeaders:false});
const agentRunLimiter=rateLimit({windowMs:15*60*1000,limit:3,standardHeaders:"draft-7",legacyHeaders:false,handler:(_req,res)=>res.status(429).json({error:"Agent run limit reached. Try again later.",code:"AGENT_RUN_RATE_LIMITED"})});
const passwordChangeLimiter=rateLimit({windowMs:15*60*1000,limit:5,standardHeaders:"draft-7",legacyHeaders:false,handler:(_req,res)=>res.status(429).json({error:"Too many password change attempts. Try again later.",code:"PASSWORD_CHANGE_RATE_LIMITED"})});
const devicePairingLimiter=rateLimit({windowMs:15*60*1000,limit:8,standardHeaders:"draft-7",legacyHeaders:false,handler:(_req,res)=>res.status(429).json({error:"Device pairing rate limit reached. Try again later.",code:"DEVICE_PAIRING_RATE_LIMITED"})});
const codingProposalLimiter=rateLimit({windowMs:15*60*1000,limit:20,standardHeaders:"draft-7",legacyHeaders:false,handler:(_req,res)=>res.status(429).json({error:"Coding proposal rate limit reached. Try again later.",code:"CODING_PROPOSAL_RATE_LIMITED"})});
async function persist({revokeSessions=false}={}){const snapshot=JSON.stringify(store),data=JSON.parse(snapshot);writeQueue=writeQueue.catch(()=>{}).then(async()=>{if(pool){const client=await pool.connect();try{await client.query("BEGIN");await client.query("INSERT INTO ultron_state (id,payload,updated_at) VALUES (1,$1::jsonb,NOW()) ON CONFLICT (id) DO UPDATE SET payload=EXCLUDED.payload,updated_at=NOW()",[snapshot]);await syncProjection(client,data);if(revokeSessions)await client.query("DELETE FROM ultron_sessions");await client.query("COMMIT")}catch(e){await client.query("ROLLBACK");throw e}finally{client.release()}return}await fs.promises.mkdir(DATA_DIR,{recursive:true});const tmp=STORE_FILE+".tmp";await fs.promises.writeFile(tmp,JSON.stringify(data,null,2),{mode:0o600});await fs.promises.rename(tmp,STORE_FILE)});return writeQueue}
async function load(){if(pool){await runMigrations(pool);const result=await pool.query("SELECT payload FROM ultron_state WHERE id=1");if(result.rowCount){store={...store,...result.rows[0].payload};store.privacySettings=privacyPolicy.normalizePrivacySettings(store.privacySettings);store.proactivity=proactiveEngine.normalizeSettings(store.proactivity);store.notifications=Array.isArray(store.notifications)?store.notifications:[];store.focusSessions=Array.isArray(store.focusSessions)?store.focusSessions:[];store.reminders=Array.isArray(store.reminders)?store.reminders:[];store.workflows=Array.isArray(store.workflows)?store.workflows:[];store.codingProposals=Array.isArray(store.codingProposals)?store.codingProposals:[];store.approvals=(await pool.query("SELECT payload FROM ultron_approvals ORDER BY created_at DESC LIMIT 200")).rows.map(row=>row.payload);await persist()}else await persist()}else{await fs.promises.mkdir(DATA_DIR,{recursive:true});try{const x=JSON.parse(await fs.promises.readFile(STORE_FILE,"utf8"));store={...store,...x};store.privacySettings=privacyPolicy.normalizePrivacySettings(store.privacySettings);store.proactivity=proactiveEngine.normalizeSettings(store.proactivity);if(!Array.isArray(store.approvals)||!Array.isArray(store.audit))throw Error("Invalid data store");store.tasks=Array.isArray(store.tasks)?store.tasks:[];store.memories=Array.isArray(store.memories)?store.memories:[];store.notifications=Array.isArray(store.notifications)?store.notifications:[];store.focusSessions=Array.isArray(store.focusSessions)?store.focusSessions:[];store.reminders=Array.isArray(store.reminders)?store.reminders:[];store.workflows=Array.isArray(store.workflows)?store.workflows:[];store.codingProposals=Array.isArray(store.codingProposals)?store.codingProposals:[]}catch(e){if(e.code!=="ENOENT")throw e;await persist()}}}
function audit(event,detail){const head=store.audit[0];const previousHash=head&&head.version===1&&head.hash?head.hash:null;store.audit.unshift(auditLog.createAuditEvent({id:crypto.randomUUID(),event,detail,at:new Date().toISOString()},previousHash));store.audit=store.audit.slice(0,300)}
function notify(type,title,message){const item={id:crypto.randomUUID(),type:String(type).slice(0,32),title:String(title).slice(0,100),message:String(message||"").slice(0,240),createdAt:new Date().toISOString(),readAt:null};store.notifications.unshift(item);store.notifications=store.notifications.slice(0,150);return item}
function securityAlert(title,message,minimumIntervalMs=60000){const now=Date.now();if(now-lastSecurityAlertAt<minimumIntervalMs)return null;lastSecurityAlertAt=now;return notify("security",title,message)}
function equal(a,b){const x=Buffer.from(String(a||"")),y=Buffer.from(String(b||""));return x.length===y.length&&crypto.timingSafeEqual(x,y)}
function cookies(req){return httpSafety.parseCookies(req.headers.cookie||"")}
function opts(httpOnly){return{httpOnly,secure:SECURE,sameSite:"Strict",path:"/",maxAge:httpOnly?SESSION_TTL:86400000}}
function csrf(res){const token=crypto.randomBytes(24).toString("hex");res.cookie("ultron_csrf",token,opts(false));return token}
function signature(id){return crypto.createHmac("sha256",process.env.ULTRON_SESSION_SECRET||process.env.ULTRON_SETUP_KEY||"development-only-change-me").update(id).digest("hex")}
async function newSession(req,res){const id=crypto.randomBytes(32).toString("hex"),expires=Date.now()+SESSION_TTL,createdAt=new Date().toISOString(),userAgent=String(req.get("user-agent")||"").replace(/[\u0000-\u001f\u007f]/g,"").slice(0,200);if(pool){await pool.query("DELETE FROM ultron_sessions WHERE expires_at<=NOW()");await pool.query("INSERT INTO ultron_sessions (session_hash,expires_at,user_agent) VALUES ($1,to_timestamp($2/1000.0),$3)",[crypto.createHash("sha256").update(id).digest("hex"),expires,userAgent])}else{for(const [sessionId,record] of sessions){if(record.expires<=Date.now())sessions.delete(sessionId)}if(sessions.size>=1000)sessions.delete(sessions.keys().next().value);sessions.set(id,{expires,createdAt,userAgent})}res.cookie("ultron_session",id+"."+signature(id),opts(true));csrf(res)}
async function session(req){const token=cookies(req).ultron_session||"",i=token.lastIndexOf(".");if(i<1)return null;const id=token.slice(0,i);if(!equal(token.slice(i+1),signature(id)))return null;if(pool){const result=await pool.query("SELECT 1 FROM ultron_sessions WHERE session_hash=$1 AND expires_at>NOW()",[crypto.createHash("sha256").update(id).digest("hex")]);return result.rowCount?{id}:null}const s=sessions.get(id);if(!s||s.expires<Date.now()){sessions.delete(id);return null}return{id}}
async function auth(req,res,next){try{const s=await session(req);if(!s)return res.status(401).json({error:"Authentication required"});req.sessionId=s.id;next()}catch(e){next(e)}}
function checkCsrf(req,res,next){const c=cookies(req).ultron_csrf;if(!c||!equal(c,req.get("x-csrf-token")))return res.status(403).json({error:"CSRF validation failed"});next()}
function hashPassword(password,salt=crypto.randomBytes(16).toString("hex")){return new Promise((resolve,reject)=>crypto.scrypt(password,salt,64,(e,k)=>e?reject(e):resolve({salt,hash:k.toString("hex")})))}
async function verifyPassword(password,saved){const h=await hashPassword(password,saved.salt);return equal(h.hash,saved.hash)}

const googleOAuthLimiter=rateLimit({windowMs:15*60*1000,limit:12,standardHeaders:"draft-7",legacyHeaders:false});
function googleStateHash(value){return crypto.createHash("sha256").update(String(value)).digest("hex")}

async function googleAccessToken(service){
 const result=await pool.query("SELECT encrypted_tokens FROM ultron_google_connections WHERE service=$1",[service]);
 if(!result.rowCount)throw Object.assign(new Error("Google service is not connected"),{status:404});
 const token=await googleOAuth.readTokens(result.rows[0].encrypted_tokens);
 if(service==="gmail"&&(!token.scopes.includes(googleOAuth.SCOPES.gmail[0])||token.scopes.includes("https://www.googleapis.com/auth/gmail.readonly")))throw Object.assign(new Error("Gmail connection uses an outdated or broader permission. Disconnect ULTRON, revoke its access in your Google Account, then reconnect for metadata-only access."),{status:403});
 if(service==="gmail_send"&&(!token.scopes.includes(googleOAuth.SCOPES.gmail_send[0])||token.scopes.includes("https://www.googleapis.com/auth/gmail.readonly")))throw Object.assign(new Error("Gmail Send connection is missing the exact gmail.send scope or has an overly broad scope."),{status:403});
 if(token.encrypted!==result.rows[0].encrypted_tokens)await pool.query("UPDATE ultron_google_connections SET encrypted_tokens=$2,updated_at=NOW() WHERE service=$1",[service,token.encrypted]);
 return token.accessToken;
}

async function fetchGoogleJson(url,accessToken){
 const response=await fetch(url,{headers:{Authorization:"Bearer "+accessToken},signal:AbortSignal.timeout(10000)});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error("Google provider request failed ("+response.status+")");
 return data;
}
async function collectBriefingService(service){
 const capabilityId=service==="gmail"?"gmail.read_metadata":service==="calendar"?"calendar.read_events":"";
 const authorization=capabilityGuard.authorizeCapability(capabilityId,{privacySettings:privacyPolicy.normalizePrivacySettings(store.privacySettings)});
 if(!authorization.allowed)return{connected:false,items:[],disabled:true,error:authorization.reason,capability:authorization.id};
 try{
  if(service==="gmail"){
   const accessToken=await googleAccessToken("gmail");
   const list=await fetchGoogleJson("https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=5",accessToken);
   const messages=await Promise.all((list.messages||[]).slice(0,5).map(async item=>{
    const message=await fetchGoogleJson("https://gmail.googleapis.com/gmail/v1/users/me/messages/"+encodeURIComponent(item.id)+"?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date",accessToken);
    const headers=message.payload&&message.payload.headers||[];
    const header=name=>(headers.find(x=>String(x.name).toLowerCase()===name.toLowerCase())||{}).value||"";
    return{id:message.id,subject:String(header("Subject")||"(No subject)").slice(0,140),from:String(header("From")).slice(0,140),date:String(header("Date")).slice(0,80),unread:(message.labelIds||[]).includes("UNREAD")};
   }));
   return{connected:true,items:messages};
  }
  const accessToken=await googleAccessToken("calendar");
  const params=new URLSearchParams({maxResults:"8",orderBy:"startTime",singleEvents:"true",timeMin:new Date().toISOString()});
  const data=await fetchGoogleJson("https://www.googleapis.com/calendar/v3/calendars/primary/events?"+params.toString(),accessToken);
  return{connected:true,items:(data.items||[]).map(event=>({id:event.id,summary:String(event.summary||"Untitled event").slice(0,140),start:event.start&&(event.start.dateTime||event.start.date)||"",end:event.end&&(event.end.dateTime||event.end.date)||"",location:String(event.location||"").slice(0,140)}))};
 }catch(error){return{connected:false,items:[],error:error.status===404?"Not connected":error.name==="TimeoutError"?"Google request timed out":"Google service temporarily unavailable"}}
}
app.get("/api/briefing",auth,googleOAuthLimiter,async(_q,r)=>{
 const [gmail,calendar]=await Promise.all([collectBriefingService("gmail"),collectBriefingService("calendar")]);
 const pendingApprovals=store.approvals.filter(item=>item.status==="pending").length;
 const activeTasks=store.tasks.filter(item=>["queued","in_progress"].includes(item.status)).length;
 const unread=gmail.items.filter(item=>item.unread).length;
 const briefing={
  generatedAt:new Date().toISOString(),
  headline:"Your ULTRON daily briefing",
  summary:[calendar.items.length+" upcoming calendar events",gmail.connected?unread+" unread messages in the latest inbox sample":"Gmail not connected",pendingApprovals+" pending approvals",activeTasks+" active tasks"].join(" · "),
  gmail,calendar,pendingApprovals,activeTasks,
  notices:[...(!gmail.connected?[{type:"integration",text:"Connect Gmail to include inbox highlights."}]:[]),...(!calendar.connected?[{type:"integration",text:"Connect Calendar to include upcoming events."}]:[]),...(pendingApprovals?[{type:"approval",text:pendingApprovals+" action(s) are waiting for your review."}]:[])]
 };
 r.set("Cache-Control","no-store");r.json({briefing});
});

app.get("/api/intelligence/workspace",auth,googleOAuthLimiter,async(_q,r)=>{
 const [gmail,calendar]=await Promise.all([collectBriefingService("gmail"),collectBriefingService("calendar")]);
 const privacy=privacyPolicy.normalizePrivacySettings(store.privacySettings);const snapshot=buildIntelligenceSnapshot({gmail,calendar,tasks:privacy.taskAndApprovalContextEnabled?store.tasks:[],approvals:privacy.taskAndApprovalContextEnabled?store.approvals:[],now:new Date()});
 r.set("Cache-Control","no-store");r.json({intelligence:snapshot});
});

app.get("/api/workspace/command-plan",auth,googleOAuthLimiter,async(q,r)=>{
 const duration=Number(q.query.duration||60);
 if(!Number.isInteger(duration)||duration<15||duration>240)return r.status(400).json({error:"Duration must be between 15 and 240 minutes"});
 const [gmail,calendar]=await Promise.all([collectBriefingService("gmail"),collectBriefingService("calendar")]);
 const privacy=privacyPolicy.normalizePrivacySettings(store.privacySettings);const inbox=workspaceIntel.classifyInbox(gmail.items);
 const slots=workspaceIntel.findFocusSlots(calendar.items,{now:new Date(),durationMinutes:duration,days:5,maxSlots:8});
 const meetings=workspaceIntel.meetingPrep({events:calendar.items,emails:gmail.items,memories:privacy.assistantMemoryContextEnabled?store.memories:[],tasks:privacy.taskAndApprovalContextEnabled?store.tasks:[],now:new Date(),limit:6});
 const drafts=inbox.items.filter(item=>item.needsAttention).slice(0,3).map(item=>({email:{id:item.id,subject:item.subject,from:item.from,category:item.category,priority:item.priorityLabel},draft:workspaceIntel.prepareReplyDraft(item)}));
 const plan={generatedAt:new Date().toISOString(),timezone:workspaceIntel.TZ,integrations:{gmail:gmail.connected,calendar:calendar.connected},inbox,focusSlots:slots,meetings,draftSuggestions:drafts,limits:{emailBodiesRead:false,linksOpened:false,attachmentsOpened:false,emailSending:false,calendarWrites:false},notes:[...(!gmail.connected?["Connect Gmail to enable inbox analysis."]:[]),...(!calendar.connected?["Connect Calendar to generate focus slots and meeting packets."]:[])]};
 r.set("Cache-Control","no-store");r.json({plan});
});

app.get("/api/integrations/google/gmail/messages",auth,googleOAuthLimiter,async(_q,r)=>{
 if(!privacyPolicy.normalizePrivacySettings(store.privacySettings).googleWorkspaceReadAccessEnabled)return r.status(403).json({error:"Google Workspace read access is disabled in Privacy Controls",code:"PRIVACY_ACCESS_DISABLED"});
 if(!pool)return r.status(503).json({error:"PostgreSQL is required"});
 try{
  const accessToken=await googleAccessToken("gmail");
  const headers={Authorization:"Bearer "+accessToken};
  const listResponse=await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=10",{headers,signal:AbortSignal.timeout(10000)});
  const list=await listResponse.json();
  if(!listResponse.ok)throw new Error("Gmail API request failed");
  const messages=await Promise.all((list.messages||[]).slice(0,10).map(async item=>{
   const response=await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/"+encodeURIComponent(item.id)+"?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date",{headers,signal:AbortSignal.timeout(10000)});
   if(!response.ok)return null;
   const message=await response.json(),headersList=message.payload&&message.payload.headers||[];
   const header=name=>(headersList.find(x=>String(x.name).toLowerCase()===name.toLowerCase())||{}).value||"";
   return{id:message.id,threadId:message.threadId,subject:header("Subject").slice(0,180),from:header("From").slice(0,180),date:header("Date").slice(0,80),unread:(message.labelIds||[]).includes("UNREAD")};
  }));
  r.set("Cache-Control","no-store");r.json({messages:messages.filter(Boolean)});
 }catch(error){r.status(error.name==="TimeoutError"?504:502).json({error:error.name==="TimeoutError"?"Gmail request timed out":"Unable to read Gmail"})}
});
app.get("/api/integrations/google/calendar/events",auth,googleOAuthLimiter,async(_q,r)=>{
 if(!privacyPolicy.normalizePrivacySettings(store.privacySettings).googleWorkspaceReadAccessEnabled)return r.status(403).json({error:"Google Workspace read access is disabled in Privacy Controls",code:"PRIVACY_ACCESS_DISABLED"});
 if(!pool)return r.status(503).json({error:"PostgreSQL is required"});
 try{
  const accessToken=await googleAccessToken("calendar");
  const params=new URLSearchParams({maxResults:"15",orderBy:"startTime",singleEvents:"true",timeMin:new Date().toISOString()});
  const response=await fetch("https://www.googleapis.com/calendar/v3/calendars/primary/events?"+params.toString(),{headers:{Authorization:"Bearer "+accessToken},signal:AbortSignal.timeout(10000)});
  const data=await response.json();
  if(!response.ok)throw new Error("Google Calendar API request failed");
  const events=(data.items||[]).map(item=>({id:item.id,summary:String(item.summary||"Untitled event").slice(0,180),start:item.start&& (item.start.dateTime||item.start.date)||"",end:item.end&&(item.end.dateTime||item.end.date)||"",location:String(item.location||"").slice(0,180),status:item.status}));
  r.set("Cache-Control","no-store");r.json({events});
 }catch(error){r.status(error.name==="TimeoutError"?504:502).json({error:error.name==="TimeoutError"?"Calendar request timed out":"Unable to read Calendar"})}
});

app.get("/api/integrations/google/status",auth,async(_q,r)=>{
 const configured=!!googleOAuth.config();
 if(!pool)return r.json({configured,storageReady:false,connections:[],message:"Google OAuth requires PostgreSQL"});
 const result=await pool.query("SELECT service,email,scopes,connected_at FROM ultron_google_connections ORDER BY service");
 r.set("Cache-Control","no-store");
 r.json({configured,storageReady:true,connections:result.rows,message:configured?"Google OAuth is ready":"Add Google OAuth secrets to the hosting environment"});
});
app.get("/api/integrations/google/:service/connect",auth,googleOAuthLimiter,async(q,r)=>{
 const service=q.params.service;
 const googlePrivacy=privacyPolicy.normalizePrivacySettings(store.privacySettings);
 if(service==="gmail_send"?!googlePrivacy.googleWorkspaceSendAccessEnabled:!googlePrivacy.googleWorkspaceReadAccessEnabled)return r.status(403).json({error:service==="gmail_send"?"Enable Gmail Send connection permission in Privacy Controls before connecting":"Enable Google Workspace read access in Privacy Controls before connecting",code:"PRIVACY_ACCESS_DISABLED"});
 if(!["gmail","gmail_send","calendar"].includes(service))return r.status(404).send("Unknown Google service");
 if(!pool)return r.status(503).send("Google connection requires PostgreSQL.");
 if(!googleOAuth.config())return r.status(503).send("Google OAuth is not configured. See docs/GOOGLE_OAUTH.md.");
 const state=crypto.randomBytes(32).toString("hex");
 await pool.query("DELETE FROM ultron_google_oauth_states WHERE expires_at<=NOW()");
 await pool.query("INSERT INTO ultron_google_oauth_states (state_hash,service,expires_at) VALUES ($1,$2,NOW()+INTERVAL '10 minutes')",[googleStateHash(state),service]);
 r.cookie("ultron_google_oauth",state,{httpOnly:true,secure:SECURE,sameSite:"Lax",path:"/api/integrations/google/callback",maxAge:10*60*1000});
 r.redirect(302,googleOAuth.buildAuthUrl(service,state));
});
app.get("/api/integrations/google/callback",googleOAuthLimiter,async(q,r)=>{
 const state=typeof q.query.state==="string"?q.query.state:"";
 const code=typeof q.query.code==="string"?q.query.code:"";
 const cookie=cookies(q).ultron_google_oauth;
 r.clearCookie("ultron_google_oauth",{httpOnly:true,secure:SECURE,sameSite:"Lax",path:"/api/integrations/google/callback"});
 if(q.query.error)return r.redirect(302,"/admin?google=denied");
 if(!pool||!state||!cookie||!equal(state,cookie))return r.redirect(302,"/admin?google=invalid_state");
 const stateResult=await pool.query("DELETE FROM ultron_google_oauth_states WHERE state_hash=$1 AND expires_at>NOW() RETURNING service",[googleStateHash(state)]);
 if(!stateResult.rowCount)return r.redirect(302,"/admin?google=expired_state");
 const service=stateResult.rows[0].service;
 const googlePrivacy=privacyPolicy.normalizePrivacySettings(store.privacySettings);
 if(service==="gmail_send"?!googlePrivacy.googleWorkspaceSendAccessEnabled:!googlePrivacy.googleWorkspaceReadAccessEnabled)return r.redirect(302,"/admin?google=privacy_disabled");
 try{
  if(!code||code.length>4096)throw new Error("Invalid Google authorization code");
  const token=await googleOAuth.exchangeCode(code,service);
  const tokenData=await googleOAuth.readTokens(token.encrypted);
  const profile=await googleOAuth.fetchUserInfo(tokenData.accessToken);
  if(!profile.sub||!profile.email||profile.email_verified!==true)throw new Error("Google account identity could not be verified");
  await pool.query("INSERT INTO ultron_google_connections (service,encrypted_tokens,email,scopes,connected_at,updated_at) VALUES ($1,$2,$3,$4,NOW(),NOW()) ON CONFLICT (service) DO UPDATE SET encrypted_tokens=EXCLUDED.encrypted_tokens,email=EXCLUDED.email,scopes=EXCLUDED.scopes,connected_at=NOW(),updated_at=NOW()",[service,token.encrypted,profile.email,token.scopes]);
  audit("integration.google.connected",service+" connected with verified Google identity and "+(service==="gmail_send"?"send-only permission":"read-only access"));await persist();
  r.redirect(302,"/admin?google=connected");
 }catch(error){audit("integration.google.failed",service+" OAuth callback failed");await persist();r.redirect(302,"/admin?google=failed")}
});
app.get("/api/integrations/google/gmail-send/verify",auth,googleOAuthLimiter,async(_q,r)=>{
 if(!pool)return r.status(503).json({ok:false,verified:false,code:"POSTGRES_REQUIRED"});
 if(!googleOAuth.config())return r.status(503).json({ok:false,verified:false,code:"GOOGLE_OAUTH_NOT_CONFIGURED"});
 try{
  const connection=await pool.query("SELECT encrypted_tokens,email,scopes FROM ultron_google_connections WHERE service='gmail_send'");
  if(!connection.rowCount)return r.status(404).json({ok:false,verified:false,code:"GMAIL_SEND_NOT_CONNECTED"});
  const token=await googleOAuth.readTokens(connection.rows[0].encrypted_tokens);
  if(!token.scopes.includes(googleOAuth.SCOPES.gmail_send[0])||token.scopes.includes("https://www.googleapis.com/auth/gmail.readonly"))return r.status(403).json({ok:false,verified:false,code:"GMAIL_SEND_SCOPE_MISMATCH"});
  const response=await fetch("https://oauth2.googleapis.com/tokeninfo",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({access_token:token.accessToken}),signal:AbortSignal.timeout(8000)});
  const raw=await response.text().catch(()=>"");
  if(Buffer.byteLength(raw,"utf8")>16*1024)return r.status(502).json({ok:false,verified:false,code:"TOKENINFO_RESPONSE_TOO_LARGE"});
  let info={};try{info=JSON.parse(raw)}catch{return r.status(502).json({ok:false,verified:false,code:"TOKENINFO_INVALID_RESPONSE"})}
  const granted=typeof info.scope==="string"?info.scope.split(" ").filter(Boolean):[];
  const verified=response.ok&&granted.includes(googleOAuth.SCOPES.gmail_send[0])&&(!info.email||info.email===connection.rows[0].email);
  if(!verified)return r.status(403).json({ok:false,verified:false,code:"GMAIL_SEND_CREDENTIAL_REJECTED"});
  if(token.encrypted!==connection.rows[0].encrypted_tokens)await pool.query("UPDATE ultron_google_connections SET encrypted_tokens=$2,updated_at=NOW() WHERE service='gmail_send'",[token.encrypted]);
  return r.json({ok:true,verified:true,service:"gmail_send",email:connection.rows[0].email,scope:"gmail.send",sendExecutionEnabled:true,approvalRequired:false,authorizationMode:"explicit_operator_command"});
 }catch(error){
  console.error("Gmail Send credential verification failed:",{errorName:String(error&&error.name||"Error").slice(0,60),errorCode:String(error&&error.code||"").slice(0,40)});
  return r.status(503).json({ok:false,verified:false,code:"GMAIL_SEND_VERIFICATION_FAILED"});
 }
});
app.post("/api/integrations/google/:service/disconnect",auth,checkCsrf,async(q,r)=>{
 const service=q.params.service;
 if(!["gmail","gmail_send","calendar"].includes(service))return r.status(404).json({error:"Unknown Google service"});
 if(!pool)return r.status(503).json({error:"PostgreSQL is required"});
 const result=await pool.query("SELECT encrypted_tokens FROM ultron_google_connections WHERE service=$1",[service]);
 if(!result.rowCount)return r.status(404).json({error:"Google service is not connected"});
 try{
  const cfg=googleOAuth.config();
  if(cfg){const tokens=googleOAuth.decrypt(result.rows[0].encrypted_tokens,cfg.key);const revoke=tokens.refresh_token||tokens.access_token;if(revoke)await googleOAuth.revokeToken(revoke)}
 }catch{}
 await pool.query("DELETE FROM ultron_google_connections WHERE service=$1",[service]);
 audit("integration.google.disconnected",service+" disconnected and local tokens deleted");await persist();
 r.json({ok:true});
});

// Device pairing registers a public key only. It does not issue an API token or enable device actions.
app.post("/api/devices/pairing/challenges",auth,checkCsrf,devicePairingLimiter,async(q,r)=>{
 if(!pool)return r.status(503).json({error:"Secure device pairing requires PostgreSQL.",code:"DEVICE_PAIRING_REQUIRES_POSTGRES"});
 const challenge=devicePairing.createPairingChallenge();
 if(!challenge.ok)return r.status(400).json({error:challenge.error});
 const id=crypto.randomUUID(),ownerId=String(store.admin&&store.admin.username||"");
 if(!ownerId)return r.status(401).json({error:"Administrator session required."});
 try{
  await pool.query("DELETE FROM ultron_device_pairing_challenges WHERE expires_at<NOW()-INTERVAL '1 day' OR (consumed_at IS NOT NULL AND created_at<NOW()-INTERVAL '7 days')");
  await pool.query("INSERT INTO ultron_device_pairing_challenges (id,challenge_hash,owner_id,expires_at) VALUES ($1,$2,$3,to_timestamp($4/1000.0))",[id,challenge.challengeHash,ownerId,challenge.expiresAt]);
  audit("device_pairing.challenge_created","Short-lived Android device pairing challenge created");
  await persist();
  r.status(201).json({challengeId:id,challenge:challenge.challenge,expiresAt:new Date(challenge.expiresAt).toISOString(),algorithm:"ECDSA_P256_SHA256",apiAccessGranted:false});
 }catch(error){r.status(503).json({error:"Unable to create a durable device pairing challenge."})}
});
app.post("/api/devices/pairing/complete",devicePairingLimiter,async(q,r)=>{
 const body=q.body||{},challengeId=typeof body.challengeId==="string"?body.challengeId:"";
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(challengeId))return r.status(400).json({error:"Invalid pairing request."});
 if(!pool)return r.status(503).json({error:"Secure device pairing requires PostgreSQL.",code:"DEVICE_PAIRING_REQUIRES_POSTGRES"});
 const client=await pool.connect();
 try{
  await client.query("BEGIN");
  const selected=await client.query("SELECT id,challenge_hash,owner_id,expires_at,attempts,consumed_at FROM ultron_device_pairing_challenges WHERE id=$1 FOR UPDATE",[challengeId]);
  if(!selected.rowCount){await client.query("ROLLBACK");return r.status(404).json({error:"Pairing challenge not found or expired."})}
  const row=selected.rows[0];
  if(row.consumed_at||new Date(row.expires_at).getTime()<=Date.now()||Number(row.attempts)>=5){await client.query("ROLLBACK");return r.status(410).json({error:"Pairing challenge is no longer valid."})}
  const suppliedHash=devicePairing.hashChallenge(body.challenge);
  if(!suppliedHash||!equal(suppliedHash,row.challenge_hash)){
   await client.query("UPDATE ultron_device_pairing_challenges SET attempts=attempts+1,consumed_at=CASE WHEN attempts+1>=5 THEN NOW() ELSE consumed_at END WHERE id=$1",[challengeId]);
   await client.query("COMMIT");return r.status(403).json({error:"Pairing proof was rejected."});
  }
  const proof=devicePairing.verifyPairingProof({challenge:body.challenge,deviceId:body.deviceId,publicKeyDer:body.publicKeyDer,signature:body.signature,expiresAt:new Date(row.expires_at).getTime(),nowMs:Date.now()});
  if(!proof.ok){
   await client.query("UPDATE ultron_device_pairing_challenges SET attempts=attempts+1,consumed_at=CASE WHEN attempts+1>=5 THEN NOW() ELSE consumed_at END WHERE id=$1",[challengeId]);
   await client.query("COMMIT");return r.status(403).json({error:"Pairing proof was rejected.",code:proof.reason});
  }
  const deviceName=typeof body.deviceName==="string"?body.deviceName.replace(/[\x00-\x1f\x7f]/g," ").replace(/\s+/g," ").trim().slice(0,64):"Android companion";
  const consumed=await client.query("UPDATE ultron_device_pairing_challenges SET consumed_at=NOW() WHERE id=$1 AND consumed_at IS NULL RETURNING id",[challengeId]);
  if(!consumed.rowCount)throw new Error("Pairing challenge was already consumed");
  const inserted=await client.query("INSERT INTO ultron_devices (device_id,owner_id,public_key_der,public_key_fingerprint,device_name,status) VALUES ($1,$2,$3,$4,$5,'registered') ON CONFLICT DO NOTHING RETURNING device_id",[proof.deviceId,String(row.owner_id),body.publicKeyDer,proof.publicKeyFingerprint,deviceName||"Android companion"]);
  if(!inserted.rowCount)throw new Error("Device identity already registered");
  await client.query("COMMIT");
  audit("device_pairing.device_registered","Android companion public key registered: "+proof.deviceId);
  try{await persist()}catch{console.error("Device registration committed; audit projection persistence needs attention.")}
  r.status(201).json({paired:true,deviceId:proof.deviceId,fingerprint:proof.publicKeyFingerprint,status:"registered",apiAccessGranted:false,externalActionsEnabled:false});
 }catch(error){
  try{await client.query("ROLLBACK")}catch{}
  r.status(409).json({error:"Device pairing could not be completed safely."});
 }finally{client.release()}
});
app.get("/api/devices",auth,async(q,r)=>{
 if(!pool)return r.status(503).json({error:"Device registry requires PostgreSQL."});
 const ownerId=String(store.admin&&store.admin.username||"");
 const result=await pool.query("SELECT device_id,device_name,public_key_fingerprint,status,created_at,last_seen_at,revoked_at FROM ultron_devices WHERE owner_id=$1 ORDER BY created_at DESC",[ownerId]);
 r.set("Cache-Control","no-store");r.json({devices:result.rows,executionEnabled:false});
});
app.post("/api/devices/:id/revoke",auth,checkCsrf,async(q,r)=>{
 if(!pool)return r.status(503).json({error:"Device registry requires PostgreSQL."});
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(q.params.id||"")))return r.status(400).json({error:"Invalid device ID."});
 const ownerId=String(store.admin&&store.admin.username||"");
 const result=await pool.query("UPDATE ultron_devices SET status='revoked',revoked_at=NOW() WHERE device_id=$1 AND owner_id=$2 AND status<>'revoked' RETURNING device_id",[q.params.id,ownerId]);
 if(!result.rowCount)return r.status(404).json({error:"Active device not found."});
 audit("device_pairing.device_revoked","Registered Android companion revoked: "+q.params.id);
 await persist();r.json({revoked:true,deviceId:q.params.id,apiAccessGranted:false});
});

app.get("/api/health",async(_q,r)=>{let database="file";if(pool){try{await pool.query("SELECT 1");database="postgres"}catch{database="unavailable"}}const cpuTemperature=await telemetry.readCpuTemperature();const uptimeSeconds=Number(process.hrtime.bigint()-processStartedAt)/1e9;r.set("Cache-Control","no-store");r.status(database==="unavailable"?503:200).json({ok:database!=="unavailable",name:"ULTRON",status:database==="unavailable"?"degraded":"operational",database,uptimeSeconds,cpuTemperature,timestamp:new Date().toISOString(),integrations:{gmail:"not_connected",calendar:"not_connected",youtube:"not_connected",whatsapp:"not_connected",trading:"simulation_only"}})});
app.get("/api/auth/bootstrap",(_q,r)=>r.json({configured:!!store.admin,csrfToken:csrf(r)}));
app.post("/api/auth/setup",authLimiter,checkCsrf,async(q,r)=>{if(store.admin)return r.status(409).json({error:"Administrator already configured"});const{setupKey,username,password}=q.body||{};if(!process.env.ULTRON_SETUP_KEY)return r.status(503).json({error:"Initial setup is disabled. Configure ULTRON_SETUP_KEY on the server."});if(!equal(setupKey,process.env.ULTRON_SETUP_KEY))return r.status(403).json({error:"Invalid setup key"});if(typeof username!=="string"||!/^[a-zA-Z0-9_.-]{3,32}$/.test(username))return r.status(400).json({error:"Username must be 3–32 valid characters"});if(typeof password!=="string"||password.length<12||password.length>128)return r.status(400).json({error:"Password must be 12–128 characters"});store.admin={username,password:await hashPassword(password),createdAt:new Date().toISOString()};audit("admin.created","Initial administrator created");await persist();await newSession(q,r);r.status(201).json({ok:true,user:{username}})});
app.post("/api/auth/login",authLimiter,checkCsrf,async(q,r)=>{const{username,password}=q.body||{};if(!store.admin||typeof username!=="string"||typeof password!=="string"||username!==store.admin.username||!(await verifyPassword(password,store.admin.password))){audit("auth.failed","Rejected administrator sign-in");securityAlert("Failed sign-in attempt","An administrator sign-in attempt was rejected. No username, password, or IP address is stored in this alert.");await persist();return r.status(401).json({error:"Invalid username or password"})}await newSession(q,r);audit("auth.login","Administrator signed in");await persist();r.json({ok:true,user:{username:store.admin.username}})});
app.get("/api/auth/me",async(q,r)=>{const s=await session(q);r.set("Cache-Control","no-store");r.json({authenticated:!!s,user:s&&store.admin?{username:store.admin.username}:null,configured:!!store.admin})});
app.post("/api/auth/logout",auth,checkCsrf,async(q,r)=>{sessions.delete(q.sessionId);if(pool)await pool.query("DELETE FROM ultron_sessions WHERE session_hash=$1",[crypto.createHash("sha256").update(q.sessionId).digest("hex")]);r.clearCookie("ultron_session",{path:"/",sameSite:"Strict",secure:SECURE});r.clearCookie("ultron_csrf",{path:"/",sameSite:"Strict",secure:SECURE});r.json({ok:true})});
app.post("/api/auth/password",auth,checkCsrf,passwordChangeLimiter,async(q,r)=>{const{currentPassword,newPassword,confirmPassword}=q.body||{};if(typeof currentPassword!=="string"||typeof newPassword!=="string"||typeof confirmPassword!=="string")return r.status(400).json({error:"Provide your current password and confirm the new password."});if(newPassword.length<12||newPassword.length>128)return r.status(400).json({error:"New password must be 12–128 characters."});if(newPassword!==confirmPassword)return r.status(400).json({error:"New password confirmation does not match."});if(equal(currentPassword,newPassword))return r.status(400).json({error:"Choose a new password different from the current password."});if(!store.admin||!(await verifyPassword(currentPassword,store.admin.password))){audit("auth.password_change_failed","Rejected password change with invalid current password");securityAlert("Password change rejected","A password change was rejected because the current password did not verify.");await persist();return r.status(401).json({error:"Current password is incorrect."})}const previousHash=store.admin.password;store.admin.password=await hashPassword(newPassword);audit("auth.password_changed","Administrator password changed; all previous sessions revoked");try{await persist({revokeSessions:true})}catch(error){store.admin.password=previousHash;store.audit.shift();throw error}sessions.clear();await newSession(q,r);r.set("Cache-Control","no-store");r.json({ok:true,sessionsRevoked:true,message:"Password updated. Other active sessions have been revoked."})});
app.get("/api/overview",auth,(_q,r)=>r.json({assistant:"ULTRON",mode:"SECURE FOUNDATION",security:"approval_required",agents:[{id:"personal",name:"Personal Assistant",state:"standby"},{id:"research",name:"Research Agent",state:"standby"},{id:"memory",name:"Memory Engine",state:"planned"},{id:"communications",name:"Communications",state:"planned"},{id:"market",name:"Market Intelligence",state:"simulation"}],activity:store.audit.slice(0,8).map(x=>({time:x.at,label:x.detail,kind:x.event}))}));

app.get("/api/proactivity",auth,(_q,r)=>{
 const settings=proactiveEngine.normalizeSettings(store.proactivity);
 const latest=store.notifications.filter(item=>String(item.type||"").startsWith("proactive")).slice(0,20);
 r.set("Cache-Control","no-store");r.json({settings,monitor:{mode:"server_health_only",intervalSeconds:settings.intervalSeconds,externalSensors:false,externalActions:false},recentAlerts:latest});
});
app.patch("/api/proactivity",auth,checkCsrf,async(q,r)=>{
 const current=proactiveEngine.normalizeSettings(store.proactivity),input=q.body||{};
 if(input.enabled!==undefined&&typeof input.enabled!=="boolean")return r.status(400).json({error:"enabled must be a boolean"});
 store.proactivity=proactiveEngine.normalizeSettings({...current,...input});
 audit("proactivity.settings_updated","Proactive monitoring settings updated");
 await persist();r.set("Cache-Control","no-store");r.json({settings:store.proactivity,executionEnabled:false});
});
app.post("/api/agents/plan",auth,checkCsrf,async(q,r)=>{
 const ownerSessionHash=crypto.createHash("sha256").update(String(q.sessionId||"")).digest("hex");
 let history={};
 if(pool){try{const result=await pool.query("SELECT COUNT(*) FILTER (WHERE status='completed' AND COALESCE(result->>'status','completed')='completed') AS completed,COUNT(*) FILTER (WHERE status='completed' AND result->>'status'='partial') AS partial,COUNT(*) FILTER (WHERE status='failed') AS failed FROM ultron_jobs WHERE job_type='agent.multi_run' AND payload->>'ownerSessionHash'=$1 AND created_at>=NOW()-INTERVAL '30 days'",[ownerSessionHash]);history=result.rows[0]||{};}catch{return r.status(503).json({error:"Unable to load private Agent planning history."})}}
 const plan=adaptivePlanner.createAdaptivePlan({goal:q.body&&q.body.goal,maxSteps:q.body&&q.body.maxSteps,history});
 if(plan.error)return r.status(400).json({error:plan.error});
 audit("agents.plan_created","Adaptive multi-agent plan proposal created: "+plan.goal.slice(0,100));
 r.status(201).json({plan});
});
app.get("/api/agents/analytics",auth,async(q,r)=>{
 if(!pool)return r.status(503).json({error:"Agent analytics require PostgreSQL."});
 const ownerSessionHash=crypto.createHash("sha256").update(String(q.sessionId||"")).digest("hex");
 try{
 const result=await pool.query("SELECT COUNT(*) AS total_runs,COUNT(*) FILTER (WHERE status='completed' AND COALESCE(result->>'status','completed')='completed') AS completed_runs,COUNT(*) FILTER (WHERE status='completed' AND result->>'status'='partial') AS partial_runs,COUNT(*) FILTER (WHERE status='failed') AS failed_runs,COUNT(*) FILTER (WHERE status='queued') AS queued_runs,COUNT(*) FILTER (WHERE status='running') AS running_runs,AVG(EXTRACT(EPOCH FROM (updated_at-created_at))) FILTER (WHERE status='completed') AS average_duration_seconds,COALESCE(SUM((SELECT COUNT(*) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(result->'peerReviews')='array' THEN result->'peerReviews' ELSE '[]'::jsonb END) review WHERE review->>'status'='failed')),0) AS peer_review_failures FROM ultron_jobs WHERE job_type='agent.multi_run' AND payload->>'ownerSessionHash'=$1 AND created_at>=NOW()-INTERVAL '30 days'",[ownerSessionHash]);
 r.set("Cache-Control","no-store");r.json({analytics:adaptivePlanner.normalizeAnalytics(result.rows[0]||{})});
 }catch{return r.status(503).json({error:"Agent analytics are temporarily unavailable."})}
});


app.get("/api/agents/memory",auth,async(q,r)=>{
 if(!pool)return r.status(503).json({error:"Agent Learning Memory requires PostgreSQL."});
 const owner=crypto.createHash("sha256").update(String(q.sessionId||"")).digest("hex");
 const status=["pending_review","approved","rejected"].includes(q.query.status)?q.query.status:"pending_review";
 const result=await pool.query("SELECT id,source_run_id,title,content,review_status,review_completeness,created_at,updated_at,reviewed_at,expires_at FROM ultron_agent_memories WHERE owner_session_hash=$1 AND review_status=$2 ORDER BY created_at DESC LIMIT 30",[owner,status]);
 r.set("Cache-Control","no-store");r.json({memories:result.rows,status});
});
app.patch("/api/agents/memory/:id",auth,checkCsrf,async(q,r)=>{
 if(!pool)return r.status(503).json({error:"Agent Learning Memory requires PostgreSQL."});
 const owner=crypto.createHash("sha256").update(String(q.sessionId||"")).digest("hex"),validated=agentMemory.validateEdit(q.body||{});
 if(validated.error)return r.status(400).json({error:validated.error});
 const values=validated.value,updated=await pool.query("UPDATE ultron_agent_memories SET title=COALESCE($3,title),content=COALESCE($4,content),updated_at=NOW() WHERE id=$1 AND owner_session_hash=$2 AND review_status='pending_review' RETURNING id,title,content,review_status,source_run_id,review_completeness,created_at,updated_at",[q.params.id,owner,values.title||null,values.content||null]);
 if(!updated.rowCount)return r.status(404).json({error:"Pending Agent memory not found."});
 audit("agent_memory.edited","Pending Agent learning memory edited");await persist();r.json({memory:updated.rows[0]});
});
app.post("/api/agents/memory/:id/approve",auth,checkCsrf,async(q,r)=>{
 if(!pool)return r.status(503).json({error:"Agent Learning Memory requires PostgreSQL."});
 const owner=crypto.createHash("sha256").update(String(q.sessionId||"")).digest("hex");
 const updated=await pool.query("UPDATE ultron_agent_memories SET review_status='approved',reviewed_at=NOW(),updated_at=NOW(),expires_at=NOW()+INTERVAL '90 days' WHERE id=$1 AND owner_session_hash=$2 AND review_status='pending_review' RETURNING id,title,review_status,reviewed_at,expires_at",[q.params.id,owner]);
 if(!updated.rowCount)return r.status(409).json({error:"Only your pending Agent memory can be approved."});
 audit("agent_memory.approved","Operator approved an Agent learning memory");await persist();r.json({memory:updated.rows[0],retrievalEnabled:true});
});
app.post("/api/agents/memory/:id/reject",auth,checkCsrf,async(q,r)=>{
 if(!pool)return r.status(503).json({error:"Agent Learning Memory requires PostgreSQL."});
 const owner=crypto.createHash("sha256").update(String(q.sessionId||"")).digest("hex");
 const updated=await pool.query("UPDATE ultron_agent_memories SET review_status='rejected',reviewed_at=NOW(),updated_at=NOW() WHERE id=$1 AND owner_session_hash=$2 AND review_status='pending_review' RETURNING id,review_status",[q.params.id,owner]);
 if(!updated.rowCount)return r.status(409).json({error:"Only your pending Agent memory can be rejected."});
 audit("agent_memory.rejected","Operator rejected an Agent learning memory");await persist();r.json({memory:updated.rows[0]});
});
app.delete("/api/agents/memory/:id",auth,checkCsrf,async(q,r)=>{
 if(!pool)return r.status(503).json({error:"Agent Learning Memory requires PostgreSQL."});
 const owner=crypto.createHash("sha256").update(String(q.sessionId||"")).digest("hex");
 const removed=await pool.query("DELETE FROM ultron_agent_memories WHERE id=$1 AND owner_session_hash=$2 RETURNING id",[q.params.id,owner]);
 if(!removed.rowCount)return r.status(404).json({error:"Agent memory not found."});
 audit("agent_memory.deleted","Agent learning memory permanently deleted by operator");await persist();r.json({deleted:true});
});

app.get("/api/agents/runs",auth,async(q,r)=>{
 if(!pool)return r.status(503).json({error:"Durable Agent Runs require PostgreSQL.",code:"AGENT_RUNS_REQUIRE_POSTGRES"});
 const ownerSessionHash=crypto.createHash("sha256").update(String(q.sessionId||"")).digest("hex");
 const runs=await agentJobQueue.listAgentRuns(pool,{ownerSessionHash,limit:q.query.limit});
 r.set("Cache-Control","no-store");r.json({runs});
});
app.get("/api/agents/runs/:id",auth,async(q,r)=>{
 if(!pool)return r.status(503).json({error:"Durable Agent Runs require PostgreSQL.",code:"AGENT_RUNS_REQUIRE_POSTGRES"});
 const ownerSessionHash=crypto.createHash("sha256").update(String(q.sessionId||"")).digest("hex");
 const run=await agentJobQueue.getAgentRun(pool,{id:q.params.id,ownerSessionHash});
 if(!run)return r.status(404).json({error:"Agent run not found."});
 r.set("Cache-Control","no-store");r.json({run});
});
app.post("/api/agents/run",auth,checkCsrf,agentRunLimiter,async(q,r)=>{
 const validated=multiAgentRuntime.validateGoal(q.body&&q.body.goal);
 if(!validated.ok)return r.status(400).json({error:validated.error,code:"AGENT_GOAL_INVALID"});
 const selectedProvider=String(process.env.AI_PROVIDER||(process.env.GEMINI_API_KEY?"gemini":"openai")).toLowerCase();
 const providerConfigured=selectedProvider==="gemini"?!!process.env.GEMINI_API_KEY:selectedProvider==="openai"?!!process.env.OPENAI_API_KEY:false;
 if(!providerConfigured)return r.status(503).json({error:"The selected AI provider is not configured. Add its key privately in Render Environment.",code:"AGENT_PROVIDER_NOT_CONFIGURED"});
 if(!pool)return r.status(503).json({error:"Durable Agent Runs require PostgreSQL. No in-memory fallback is used.",code:"AGENT_RUNS_REQUIRE_POSTGRES"});
 const ownerSessionHash=crypto.createHash("sha256").update(String(q.sessionId||"")).digest("hex");
 try{
  const learningMemoryEnabled=privacyPolicy.normalizePrivacySettings(store.privacySettings).agentLearningMemoryEnabled===true;
  const queued=await agentJobQueue.enqueueAgentRun(pool,{goal:validated.goal,ownerSessionHash,idempotencyKey:q.get("Idempotency-Key"),learningMemoryEnabled});
  if(!queued.ok)return r.status(queued.status).json({error:queued.error,code:queued.status===409?"AGENT_IDEMPOTENCY_CONFLICT":"AGENT_QUEUE_REJECTED"});
  if(!queued.replayed){audit("agents.run_queued","Durable internal Agent run queued ("+queued.job.id+")");notify("agent_job","Specialist analysis queued","ULTRON will process this internal analysis in the background.");await persist()}
  r.set("Cache-Control","no-store");r.status(queued.replayed?200:202).json({job:queued.job,replayed:queued.replayed===true,executionEnabled:false,externalActionsEnabled:false});
 }catch(error){
  console.warn(JSON.stringify({event:"ultron_agent_queue_failure",category:"database_queue_error"}));
  r.status(503).json({error:"The Agent task could not be queued. Please retry with a new request key.",code:"AGENT_QUEUE_UNAVAILABLE"});
 }
});

app.get("/api/coding-agent/capabilities",auth,async(_q,r)=>{
 r.set("Cache-Control","no-store");
 r.json({capabilities:codingAgentPolicy.getCodingAgentCapabilities(),workspace:{mode:"proposal_only",executionEnabled:false,approvalRequired:true}});
});
app.get("/api/coding-agent/proposals",auth,async(q,r)=>{
 const operatorId=store.admin&&store.admin.username||"operator";
 const proposals=codingProposalRepository.listForOwner(store.codingProposals,{operatorId,sessionId:q.sessionId,limit:50});
 r.set("Cache-Control","no-store");r.json({proposals,total:proposals.length,executionEnabled:false});
});
app.get("/api/coding-agent/proposals/:id",auth,async(q,r)=>{
 const operatorId=store.admin&&store.admin.username||"operator";
 const proposal=codingProposalRepository.getForOwner(store.codingProposals,q.params.id,{operatorId,sessionId:q.sessionId});
 if(!proposal)return r.status(404).json({error:"Coding proposal not found"});
 r.set("Cache-Control","no-store");r.json({proposal,executionEnabled:false});
});
app.post("/api/coding-agent/proposals",auth,checkCsrf,codingProposalLimiter,async(q,r)=>{
 const operatorId=store.admin&&store.admin.username||"operator";
 const existing=codingProposalRepository.listForOwner(store.codingProposals,{operatorId,sessionId:q.sessionId,limit:50});
 if(existing.length>=codingProposalRepository.MAX_PROPOSALS_PER_SESSION)return r.status(429).json({error:"Proposal limit reached. Review existing proposals before creating more.",code:"CODING_PROPOSAL_QUEUE_LIMIT"});
 const created=codingProposalRepository.createProposal(q.body||{},{operatorId,sessionId:q.sessionId,policy:codingAgentPolicy});
 if(!created.ok)return r.status(400).json({error:created.error,code:"INVALID_CODING_PROPOSAL"});
 const proposal=created.value;
 const duplicate=codingProposalRepository.findDuplicateForOwner(store.codingProposals,proposal.digest,{operatorId,sessionId:q.sessionId});
 if(duplicate){r.set("Cache-Control","no-store");return r.status(200).json({proposal:{...duplicate,files:undefined,fileCount:duplicate.files.length},replayed:true,executionEnabled:false,workspaceWritesEnabled:false})}
 const previousAudit=store.audit.slice();
 store.codingProposals=codingProposalRepository.appendBounded(store.codingProposals,proposal);
 audit("coding.proposal_created","A proposal-only coding change was submitted: "+proposal.id);
 try{await persist()}catch(error){store.codingProposals=store.codingProposals.filter(item=>item.id!==proposal.id);store.audit=previousAudit;throw error}
 r.set("Cache-Control","no-store");r.status(201).json({proposal,executionEnabled:false,workspaceWritesEnabled:false});
});

app.get("/api/agents",auth,async(_q,r)=>{
 const connectedServices=[];
 const googleWorkspaceReadAccessEnabled=privacyPolicy.normalizePrivacySettings(store.privacySettings).googleWorkspaceReadAccessEnabled;
 if(pool&&googleWorkspaceReadAccessEnabled){try{const result=await pool.query("SELECT service FROM ultron_google_connections");for(const row of result.rows)connectedServices.push(row.service)}catch{return r.status(503).json({error:"Unable to inspect integration registry"})}}
 const registry=agentOrchestrator.buildAgentRegistry({connectedServices,googleWorkspaceReadAccessEnabled,openAiConfigured:!!process.env.OPENAI_API_KEY});
 r.set("Cache-Control","no-store");r.json(registry);
});
app.get("/api/agents/:id",auth,async(q,r)=>{
 const connectedServices=[];
 const googleWorkspaceReadAccessEnabled=privacyPolicy.normalizePrivacySettings(store.privacySettings).googleWorkspaceReadAccessEnabled;
 if(pool&&googleWorkspaceReadAccessEnabled){try{const result=await pool.query("SELECT service FROM ultron_google_connections");for(const row of result.rows)connectedServices.push(row.service)}catch{return r.status(503).json({error:"Unable to inspect integration registry"})}}
 const agent=agentOrchestrator.getAgent(q.params.id,{connectedServices,googleWorkspaceReadAccessEnabled,openAiConfigured:!!process.env.OPENAI_API_KEY});
 if(!agent)return r.status(404).json({error:"Agent not found"});
 r.set("Cache-Control","no-store");r.json({agent,executionEnabled:false});
});
app.get("/api/executive/brain",auth,googleOAuthLimiter,async(q,r)=>{
 const [gmail,calendar]=await Promise.all([collectBriefingService("gmail"),collectBriefingService("calendar")]);
 const connectedServices=[];
 if(gmail.connected)connectedServices.push("gmail");
 if(calendar.connected)connectedServices.push("calendar");
 const privacy=privacyPolicy.normalizePrivacySettings(store.privacySettings);
 const registry=agentOrchestrator.buildAgentRegistry({connectedServices,googleWorkspaceReadAccessEnabled:privacy.googleWorkspaceReadAccessEnabled,openAiConfigured:!!process.env.OPENAI_API_KEY});
 const tasks=privacy.taskAndApprovalContextEnabled?taskIntel.summarizeTasks(store.tasks).tasks:[];
 const approvals=privacy.taskAndApprovalContextEnabled?store.approvals:[];
 const operations=workflowEngine.buildOperationsSnapshot({
  reminders:store.reminders,workflows:store.workflows,tasks:privacy.taskAndApprovalContextEnabled?store.tasks:[],
  approvals,notifications:store.notifications,focusSessions:store.focusSessions
 });
 const brain=executiveBrain.buildExecutiveBrain({
  tasks,reminders:store.reminders,workflows:store.workflows,approvals,
  notifications:store.notifications,focusSessions:store.focusSessions,
  agents:registry.agents,calendar,gmail,operations,
  question:String(q.query.question||"").slice(0,500),now:new Date()
 });
 brain.dataSources.taskAndApprovalContext=privacy.taskAndApprovalContextEnabled;
 brain.dataSources.memoryContext=privacy.assistantMemoryContextEnabled;
 r.set("Cache-Control","no-store");r.json({brain});
});
app.get("/api/research",auth,rateLimit({windowMs:15*60*1000,limit:12,standardHeaders:"draft-7",legacyHeaders:false}),async(q,r)=>{
 const validation=researchEngine.validateQuery(q.query.q||"");
 if(!validation.ok)return r.status(400).json({error:validation.error,code:"RESEARCH_QUERY_INVALID"});
 const apiKey=String(process.env.BRAVE_SEARCH_API_KEY||"").trim();
 if(!apiKey)return r.status(503).json({error:"Live research provider is not configured. Add BRAVE_SEARCH_API_KEY in the private server environment.",code:"RESEARCH_PROVIDER_NOT_CONFIGURED",researchEnabled:false});
 try{
  const response=await fetch(researchEngine.buildSearchUrl(validation.query),{
   headers:{"Accept":"application/json","X-Subscription-Token":apiKey},
   signal:AbortSignal.timeout(10000)
  });
  if(!response.ok)return r.status(502).json({error:"Search provider temporarily unavailable.",code:"RESEARCH_PROVIDER_ERROR"});
  const raw=await response.text();
  if(raw.length>256000)return r.status(502).json({error:"Search provider response exceeded the safe size limit.",code:"RESEARCH_RESPONSE_TOO_LARGE"});
  let payload;try{payload=JSON.parse(raw)}catch{return r.status(502).json({error:"Search provider returned invalid data.",code:"RESEARCH_INVALID_RESPONSE"})}
  const pack=researchEngine.buildResearchPack({query:validation.query,results:payload&&payload.web&&payload.web.results||[],now:new Date()});
  r.set("Cache-Control","no-store");r.json({research:pack,provider:"Brave Search",providerConfigured:true});
 }catch(error){
  const timeout=error&&error.name==="TimeoutError";
  r.status(502).json({error:timeout?"Research provider timed out.":"Research request failed safely; retry later.",code:timeout?"RESEARCH_TIMEOUT":"RESEARCH_FAILED"});
 }
});
app.get("/api/notifications",auth,(_q,r)=>{const data=notificationIntel.summarizeNotifications(store.notifications);r.set("Cache-Control","no-store");r.json({...data,unread:data.summary.unread})});
app.patch("/api/notifications/:id",auth,checkCsrf,async(q,r)=>{const item=store.notifications.find(x=>x.id===q.params.id);if(!item)return r.status(404).json({error:"Notification not found"});item.readAt=item.readAt||new Date().toISOString();await persist();r.json({notification:item})});
app.delete("/api/notifications/:id",auth,checkCsrf,async(q,r)=>{const before=store.notifications.length;store.notifications=store.notifications.filter(x=>x.id!==q.params.id);if(before===store.notifications.length)return r.status(404).json({error:"Notification not found"});await persist();r.json({ok:true})});
app.post("/api/notifications/read-all",auth,checkCsrf,async(_q,r)=>{const at=new Date().toISOString();for(const item of store.notifications)if(!item.readAt)item.readAt=at;await persist();r.json({ok:true})});

app.get("/api/whatsapp/recipient-opt-ins",auth,async(q,r)=>{
 if(!pool)return r.status(503).json({error:"PostgreSQL is required",code:"POSTGRES_REQUIRED"});
 const records=await whatsappOptIns.listOptIns(pool,{ownerId:String(store.admin&&store.admin.username||""),sessionId:q.sessionId});
 r.set("Cache-Control","no-store");r.json({records,phoneNumbersStored:false,verification:"operator_attested"});
});
app.post("/api/whatsapp/recipient-opt-ins",auth,checkCsrf,googleOAuthLimiter,async(q,r)=>{
 if(!pool)return r.status(503).json({error:"PostgreSQL is required",code:"POSTGRES_REQUIRED"});
 const body=q.body||{};
 const result=await whatsappOptIns.recordOptIn(pool,{ownerId:String(store.admin&&store.admin.username||""),sessionId:q.sessionId,recipient:body.recipient,method:body.method,evidenceRef:body.evidenceRef,operatorConfirmed:body.operatorConfirmed});
 if(!result.ok)return r.status(result.status||400).json({error:result.error});
 audit("whatsapp.recipient_opt_in_recorded","Operator recorded documented WhatsApp recipient opt-in: "+result.value.id);await persist();
 r.status(201).json({record:result.value,phoneNumbersStored:false,verification:"operator_attested"});
});
app.post("/api/whatsapp/recipient-opt-ins/:id/revoke",auth,checkCsrf,googleOAuthLimiter,async(q,r)=>{
 if(!pool)return r.status(503).json({error:"PostgreSQL is required",code:"POSTGRES_REQUIRED"});
 const result=await whatsappOptIns.revokeOptIn(pool,{id:q.params.id,ownerId:String(store.admin&&store.admin.username||""),sessionId:q.sessionId});
 if(!result.ok)return r.status(result.status||404).json({error:result.error});
 audit("whatsapp.recipient_opt_in_revoked","Operator revoked WhatsApp recipient opt-in: "+q.params.id);await persist();
 r.json({ok:true,revokedAt:result.revokedAt});
});
app.get("/api/integrations/whatsapp/verify",auth,googleOAuthLimiter,async(_q,r)=>{
 const result=await whatsappCloud.verifyCredentials();
 r.set("Cache-Control","no-store");
 if(!result.ok)return r.status(result.code==="WHATSAPP_CREDENTIALS_MISSING"?503:502).json(result);
 return r.json(result);
});

app.post("/api/communications/send",auth,checkCsrf,googleOAuthLimiter,async(q,r)=>{
 if(!pool)return r.status(503).json({ok:false,code:"DURABLE_MESSAGE_STORE_REQUIRED"});
 const operatorId=String(store.admin&&store.admin.username||"");
 const body=q.body||{};
 if(body.channel==="gmail"&&!privacyPolicy.normalizePrivacySettings(store.privacySettings).googleWorkspaceSendAccessEnabled)return r.status(403).json({ok:false,code:"PRIVACY_ACCESS_DISABLED"});
 let recipientOptInEvidence=null;
 if(body.channel==="whatsapp"){
  try{
   const message=whatsappCloud.validateTextMessage({to:body.to,body:body.body});
   recipientOptInEvidence=await whatsappOptIns.findActiveOptIn(pool,{ownerId:operatorId,sessionId:q.sessionId,recipient:message.to});
  }catch{return r.status(400).json({ok:false,code:"WHATSAPP_MESSAGE_INVALID"});}
  if(!recipientOptInEvidence)return r.status(403).json({ok:false,code:"WHATSAPP_RECIPIENT_OPT_IN_REQUIRED"});
 }
 const result=await directMessageCommand.sendDirectOperatorMessage({
  pool,input:body,idempotencyKey:q.get("Idempotency-Key"),operatorId,sessionId:q.sessionId,
  getGmailAccessToken:()=>googleAccessToken("gmail_send"),
  whatsappCredentials:whatsappCloud.config(),recipientOptInEvidence
 });
 if(result.ok){
  audit("communication.direct_send_succeeded","Direct "+result.channel+" message sent after an explicit operator command; provider message reference "+String(result.providerMessageId||"").slice(0,80));
  await persist();
 }else if(result.outcome==="uncertain"){
  audit("communication.direct_send_uncertain","Direct "+String(body.channel||"unknown")+" send result is uncertain; automatic retry is prohibited.");
  await persist();
 }
 r.set("Cache-Control","no-store");
 return r.status(result.status||200).json(result);
});

app.post("/api/approvals/:id/execute",auth,checkCsrf,googleOAuthLimiter,async(q,r)=>{
 if(!pool)return r.status(503).json({ok:false,code:"DURABLE_APPROVAL_STORE_REQUIRED"});
 const operatorId=String(store.admin&&store.admin.username||"");
 if(!operatorId||typeof q.params.id!=="string"||q.params.id.length>128)return r.status(400).json({ok:false,code:"INVALID_EXECUTION_CONTEXT"});
 const sessionHash=crypto.createHash("sha256").update(String(q.sessionId||"")).digest("hex");
 const approval=await pool.query("SELECT payload FROM ultron_approvals WHERE id=$1 AND owner_id=$2 AND owner_session_hash=$3",[q.params.id,operatorId,sessionHash]);
 let recipientOptInEvidence=null;
 if(approval.rowCount&&approval.rows[0].payload&&approval.rows[0].payload.capabilityId==="gmail.send"&&!privacyPolicy.normalizePrivacySettings(store.privacySettings).googleWorkspaceSendAccessEnabled)return r.status(403).json({ok:false,code:"PRIVACY_ACCESS_DISABLED"});
 if(approval.rowCount&&approval.rows[0].payload&&approval.rows[0].payload.capabilityId==="whatsapp.send"){
  try{
   const message=whatsappCloud.validateTextMessage(approval.rows[0].payload.actionPayload||{});
   recipientOptInEvidence=await whatsappOptIns.findActiveOptIn(pool,{ownerId:operatorId,sessionId:q.sessionId,recipient:message.to});
  }catch{return r.status(400).json({ok:false,code:"APPROVED_PAYLOAD_INVALID"});}
 }
 const result=await externalActionExecutor.executeApprovedExternalAction({
  pool,approvalId:q.params.id,operatorId,sessionId:q.sessionId,
  getGmailAccessToken:()=>googleAccessToken("gmail_send"),
  whatsappCredentials:whatsappCloud.config(),recipientOptInEvidence
 });
 if(result.ok){
  audit("approval.external_execution_succeeded","Approved external action completed: "+q.params.id);
  await persist();
 }else if(result.outcome==="uncertain"){
  audit("approval.external_execution_uncertain","Provider result is uncertain; automatic retry is prohibited: "+q.params.id);
  await persist();
 }
 r.set("Cache-Control","no-store");
 return r.status(result.status||200).json(result);
});

app.get("/api/approvals",auth,async(q,r)=>{
 const operatorId=store.admin&&store.admin.username||"operator";
 const sessionHash=crypto.createHash("sha256").update(String(q.sessionId||"")).digest("hex");
 let visible;
 if(pool){
  const expired=await approvalRepository.expirePending(pool);
  for(const record of expired){
   const item=record.item;
   const cacheIndex=store.approvals.findIndex(entry=>entry.id===item.id);
   if(cacheIndex>=0)store.approvals[cacheIndex]=item;
   if(record.auditEvent){store.audit.unshift(record.auditEvent);store.audit=store.audit.slice(0,300)}
   notify("approval","Approval request expired",item.title);
  }
  if(expired.length)await persist();
  visible=await approvalRepository.listForSession(pool,operatorId,sessionHash);
 }else{
  const expired=approvalPolicy.expirePendingApprovals(store.approvals);
  if(expired.length){for(const item of expired){audit("approval.expired","Approval expired: "+item.title);notify("approval","Approval request expired",item.title)}await persist()}
  visible=store.approvals.filter(item=>approvalPolicy.canAccessApproval(item,operatorId,q.sessionId));
 }
 r.set("Cache-Control","no-store");r.json({approvals:visible});
});
app.post("/api/approvals",auth,checkCsrf,async(q,r)=>{
 const validation=approvalPolicy.validateApprovalRequest(q.body||{});
 if(!validation.ok)return r.status(400).json({error:validation.error});
 const created=approvalPolicy.createApprovalRecord(validation.value,new Date(),store.admin&&store.admin.username,q.sessionId);
 if(!created.ok)return r.status(400).json({error:created.error});
 const item=created.value;
 const idempotencyKey=String(q.get("Idempotency-Key")||"").trim();
 if(idempotencyKey && !/^[A-Za-z0-9._~-]{16,128}$/.test(idempotencyKey))return r.status(400).json({error:"Idempotency-Key must be 16–128 URL-safe characters."});
 const ownerScope=crypto.createHash("sha256").update(String(store.admin&&store.admin.username||"operator")+":"+String(q.sessionId||"")).digest("hex");
 const idempotency={key:idempotencyKey,scope:"approval-create:"+ownerScope,requestHash:item.requestDigest};
 let committedAudit=null;
 if(pool){
  const saved=await approvalRepository.createApproval(pool,item,idempotency);
  if(!saved.ok)return r.status(saved.status||409).json({error:saved.error});
  if(saved.replayed){r.set("Cache-Control","no-store");return r.status(200).json({approval:saved.value,replayed:true,executionEnabled:false,executionStatus:"not_executed"});}
  committedAudit=saved.auditEvent||null;
  store.approvals.unshift(item);store.approvals=store.approvals.slice(0,200);
 }else{
  const duplicate=store.approvals.find(x=>x.status==="pending"&&x.ownerId===item.ownerId&&x.ownerSessionId===item.ownerSessionId&&x.requestDigest===item.requestDigest&&!approvalPolicy.isExpired(x));
  if(duplicate){r.set("Cache-Control","no-store");return r.status(200).json({approval:duplicate,replayed:true,duplicate:true,executionEnabled:false,executionStatus:"not_executed"});}
  const pending=store.approvals.filter(x=>x.status==="pending"&&!approvalPolicy.isExpired(x)).length;
  if(pending>=50)return r.status(429).json({error:"Approval queue limit reached. Review pending requests first."});
  store.approvals.unshift(item);store.approvals=store.approvals.slice(0,200);
 }
 if(committedAudit){store.audit.unshift(committedAudit);store.audit=store.audit.slice(0,300)}else audit("approval.created","Approval requested: "+item.title+" ["+item.actionType+"/"+item.risk+"]");
 notify("approval","Approval awaiting review",item.title);await persist();r.status(201).json({approval:item});
});
app.get("/api/approval-events",auth,async(q,r)=>{
 if(!pool)return r.status(503).json({error:"Durable SLA event history requires PostgreSQL.",code:"APPROVAL_EVENTS_REQUIRE_POSTGRES"});
 const ownerHash=crypto.createHash("sha256").update(String(q.sessionId||"")).digest("hex");
 const result=await pool.query("SELECT id,approval_id,event_type,title,risk,occurred_at,acknowledged_at FROM ultron_approval_events WHERE owner_session_hash=$1 ORDER BY occurred_at DESC LIMIT 50",[ownerHash]);
 r.set("Cache-Control","no-store");r.json({events:result.rows,delivery:{mode:"in_app_only",externalNotifications:false}});
});
app.patch("/api/approval-events/:id/acknowledge",auth,checkCsrf,async(q,r)=>{
 if(!pool)return r.status(503).json({error:"Durable SLA event history requires PostgreSQL."});
 const ownerHash=crypto.createHash("sha256").update(String(q.sessionId||"")).digest("hex");
 const result=await pool.query("UPDATE ultron_approval_events SET acknowledged_at=COALESCE(acknowledged_at,NOW()) WHERE id=$1 AND owner_session_hash=$2 RETURNING id,acknowledged_at",[q.params.id,ownerHash]);
 if(!result.rowCount)return r.status(404).json({error:"Approval event not found"});
 audit("approval.sla_event_acknowledged","Approval SLA event acknowledged: "+q.params.id);
 await persist();
 r.set("Cache-Control","no-store");r.json({event:result.rows[0]});
});
app.patch("/api/approvals/:id",auth,checkCsrf,async(q,r)=>{
 const{decision}=q.body||{};
 if(!["approved","rejected"].includes(decision))return r.status(400).json({error:"Decision must be approved or rejected"});
 const operatorId=store.admin&&store.admin.username||"operator";
 if(pool){
  const reviewed=await approvalRepository.reviewApproval(pool,{id:q.params.id,decision,operatorId,sessionId:q.sessionId});
  if(!reviewed.ok){
   if(reviewed.value&&reviewed.value.status==="expired"){
    const cacheIndex=store.approvals.findIndex(entry=>entry.id===reviewed.value.id);
    if(cacheIndex>=0)store.approvals[cacheIndex]=reviewed.value;
    if(reviewed.auditEvent){store.audit.unshift(reviewed.auditEvent);store.audit=store.audit.slice(0,300)}
    await persist();
   }
   return r.status(reviewed.status||409).json({error:reviewed.error});
  }
  const item=reviewed.value;
  const cacheIndex=store.approvals.findIndex(entry=>entry.id===item.id);if(cacheIndex>=0)store.approvals[cacheIndex]=item;
  if(reviewed.auditEvent){store.audit.unshift(reviewed.auditEvent);store.audit=store.audit.slice(0,300)}else audit("approval."+decision,item.title+" was "+decision+"; external execution remains disabled");
  notify("approval","Approval "+decision,item.title);await persist();
  r.json({approval:item,revision:reviewed.revision,executionEnabled:false,executionStatus:"not_executed"});
  return;
 }
 const item=store.approvals.find(x=>x.id===q.params.id);
 if(!item)return r.status(404).json({error:"Request not found"});
 const reviewed=approvalPolicy.reviewApproval(item,decision,new Date(),operatorId,operatorId,q.sessionId);
 if(!reviewed.ok){
  if(item.status==="expired"){audit("approval.expired","Approval expired: "+item.title);await persist()}
  return r.status(reviewed.conflict?409:400).json({error:reviewed.error});
 }
 audit("approval."+decision,item.title+" was "+decision+"; external execution remains disabled");
 notify("approval","Approval "+decision,item.title);
 await persist();
 r.json({approval:item,executionEnabled:false,executionStatus:"not_executed"});
});

app.get("/api/tasks",auth,(q,r)=>{const data=taskIntel.summarizeTasks(store.tasks);const status=q.query.status;if(status&&status!=="all")data.tasks=data.tasks.filter(t=>t.status===status);r.set("Cache-Control","no-store");r.json(data)});
app.get("/api/tasks/insights",auth,(_q,r)=>{const data=taskIntel.summarizeTasks(store.tasks);r.set("Cache-Control","no-store");r.json({summary:data.summary,topTasks:data.tasks.slice(0,5),categories:taskIntel.CATEGORIES.map(category=>({category,count:store.tasks.filter(t=>t.category===category&&["queued","in_progress"].includes(t.status)).length}))})});
app.post("/api/tasks",auth,checkCsrf,async(q,r)=>{if(store.tasks.length>=200)return r.status(409).json({error:"Task limit reached (200)"});const result=taskIntel.createTask(q.body||{},store.tasks);if(result.error)return r.status(400).json({error:result.error});const task=result.value;store.tasks.unshift(task);audit("task.created","Task queued: "+task.title);notify("task","Task added to queue",task.title);await persist();r.status(201).json({task:{...task,...taskIntel.scoreTask(task,store.tasks)}})});
app.patch("/api/tasks/:id",auth,checkCsrf,async(q,r)=>{const index=store.tasks.findIndex(x=>x.id===q.params.id);if(index<0)return r.status(404).json({error:"Task not found"});const result=taskIntel.validateTaskUpdate(store.tasks[index],q.body||{},store.tasks);if(result.error)return r.status(409).json({error:result.error});store.tasks[index]=result.value;audit("task.updated","Task updated: "+result.value.title);if(result.value.status==="completed")notify("task","Task completed",result.value.title);await persist();r.json({task:{...result.value,...taskIntel.scoreTask(result.value,store.tasks)}})});
app.get("/api/focus",auth,(_q,r)=>{const data=focusEngine.summarizeSessions(store.focusSessions);r.set("Cache-Control","no-store");r.json(data)});
app.post("/api/focus",auth,checkCsrf,async(q,r)=>{if(store.focusSessions.some(x=>x.status==="running"))return r.status(409).json({error:"Pause or complete the running focus session first"});if(store.focusSessions.length>=300)store.focusSessions=store.focusSessions.filter(x=>["running","paused"].includes(x.status)).concat(store.focusSessions.filter(x=>["completed","cancelled"].includes(x.status)).slice(-250));const result=focusEngine.createSession(q.body||{},store.tasks);if(result.error)return r.status(400).json({error:result.error});store.focusSessions.unshift(result.value);audit("focus.started","Focus session started: "+result.value.title);notify("focus","Focus session started",result.value.title);await persist();r.status(201).json({session:focusEngine.presentSession(result.value)})});
app.patch("/api/focus/:id",auth,checkCsrf,async(q,r)=>{const index=store.focusSessions.findIndex(x=>x.id===q.params.id);if(index<0)return r.status(404).json({error:"Focus session not found"});if(q.body&&q.body.action==="resume"&&store.focusSessions.some((x,i)=>i!==index&&x.status==="running"))return r.status(409).json({error:"Another focus session is already running"});const result=focusEngine.transitionSession(store.focusSessions[index],q.body&&q.body.action);if(result.error)return r.status(409).json({error:result.error});store.focusSessions[index]=result.value;const action=q.body.action;audit("focus."+action,"Focus session "+action+": "+result.value.title);if(action==="complete")notify("focus","Focus session completed",result.value.title);await persist();r.json({session:focusEngine.presentSession(result.value)})});
app.get("/api/focus/insights",auth,(_q,r)=>{const data=focusEngine.summarizeSessions(store.focusSessions);r.set("Cache-Control","no-store");r.json({summary:data.summary,daily:data.daily})});
app.get("/api/operations/snapshot",auth,(_q,r)=>{const snapshot=workflowEngine.buildOperationsSnapshot({reminders:store.reminders,workflows:store.workflows,tasks:store.tasks,approvals:store.approvals,notifications:store.notifications,focusSessions:store.focusSessions});r.set("Cache-Control","no-store");r.json({snapshot})});
app.get("/api/reminders",auth,(_q,r)=>{const result=workflowEngine.summarizeReminders(store.reminders);r.set("Cache-Control","no-store");r.json(result)});
app.post("/api/reminders",auth,checkCsrf,async(q,r)=>{if(store.reminders.length>=300)return r.status(409).json({error:"Reminder limit reached (300)"});const result=workflowEngine.createReminder(q.body||{});if(result.error)return r.status(400).json({error:result.error});store.reminders.unshift(result.value);audit("reminder.created","Reminder created: "+result.value.title);notify("reminder","Reminder scheduled",result.value.title);await persist();r.status(201).json({reminder:result.value})});
app.patch("/api/reminders/:id",auth,checkCsrf,async(q,r)=>{const item=store.reminders.find(x=>x.id===q.params.id);if(!item)return r.status(404).json({error:"Reminder not found"});if(item.status!=="active")return r.status(409).json({error:"Only active reminders can be updated"});const action=q.body&&q.body.action;if(action==="complete"){item.status="completed";item.completedAt=new Date().toISOString();item.updatedAt=item.completedAt;if(item.recurrence==="daily"||item.recurrence==="weekly"){const nextDue=new Date(Date.parse(item.dueAt)+(item.recurrence==="daily"?86400000:604800000));store.reminders.unshift({...item,id:crypto.randomUUID(),dueAt:nextDue.toISOString(),status:"active",createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),completedAt:null,snoozeCount:0,parentId:item.id})}audit("reminder.completed","Reminder completed: "+item.title);notify("reminder","Reminder completed",item.title)}else if(action==="snooze"){const minutes=Number(q.body.minutes);if(!Number.isInteger(minutes)||minutes<5||minutes>10080)return r.status(400).json({error:"Snooze must be 5–10080 minutes"});item.dueAt=new Date(Date.now()+minutes*60000).toISOString();item.updatedAt=new Date().toISOString();item.snoozeCount=(item.snoozeCount||0)+1;audit("reminder.snoozed","Reminder snoozed: "+item.title)}else return r.status(400).json({error:"Unsupported reminder action"});await persist();r.json({reminder:item})});
app.delete("/api/reminders/:id",auth,checkCsrf,async(q,r)=>{const n=store.reminders.length;store.reminders=store.reminders.filter(x=>x.id!==q.params.id);if(n===store.reminders.length)return r.status(404).json({error:"Reminder not found"});audit("reminder.deleted","Reminder deleted");await persist();r.json({ok:true})});
app.get("/api/workflows",auth,(_q,r)=>{r.set("Cache-Control","no-store");r.json({templates:Object.entries(workflowEngine.TEMPLATES).map(([id,x])=>({id,title:x.title,description:x.description,steps:x.steps.length})),workflows:store.workflows.slice(0,50)})});
app.post("/api/workflows",auth,checkCsrf,async(q,r)=>{if(store.workflows.filter(x=>["active","paused"].includes(x.status)).length>=20)return r.status(409).json({error:"Active workflow limit reached (20)"});const result=workflowEngine.createWorkflow(q.body||{});if(result.error)return r.status(400).json({error:result.error});store.workflows.unshift(result.value);audit("workflow.created","Workflow created: "+result.value.title);notify("workflow","Workflow created",result.value.title);await persist();r.status(201).json({workflow:result.value})});
app.patch("/api/workflows/:id/steps/:stepId",auth,checkCsrf,async(q,r)=>{const item=store.workflows.find(x=>x.id===q.params.id);if(!item)return r.status(404).json({error:"Workflow not found"});const result=workflowEngine.updateWorkflowStep(item,q.params.stepId,q.body&&q.body.status);if(result.error)return r.status(409).json({error:result.error});audit("workflow.step_updated","Workflow step updated: "+item.title);if(item.status==="completed")notify("workflow","Workflow completed",item.title);await persist();r.json({workflow:item})});
app.patch("/api/workflows/:id",auth,checkCsrf,async(q,r)=>{const item=store.workflows.find(x=>x.id===q.params.id);if(!item)return r.status(404).json({error:"Workflow not found"});const result=workflowEngine.setWorkflowStatus(item,q.body&&q.body.status);if(result.error)return r.status(409).json({error:result.error});audit("workflow."+item.status,"Workflow "+item.status+": "+item.title);await persist();r.json({workflow:item})});
app.get("/api/jobs",auth,async(_q,r)=>{
 if(!pool)return r.status(503).json({error:"Background jobs require PostgreSQL. Configure DATABASE_URL."});
 const limit=Math.min(Math.max(Number(_q.query.limit)||30,1),100);
 const result=await pool.query("SELECT id,job_type,status,payload,result,attempts,max_attempts,last_error,created_at,updated_at FROM ultron_jobs ORDER BY created_at DESC LIMIT $1",[limit]);
 const counts=await pool.query("SELECT status,COUNT(*)::int AS count FROM ultron_jobs GROUP BY status");
 r.set("Cache-Control","no-store");r.json({jobs:result.rows,counts:counts.rows});
});
app.post("/api/jobs",auth,checkCsrf,async(q,r)=>{
 if(!pool)return r.status(503).json({error:"Background jobs require PostgreSQL. Configure DATABASE_URL."});
 const{type}=q.body||{};
 const allowed=["maintenance.session_cleanup","maintenance.database_health"];
 if(!allowed.includes(type))return r.status(400).json({error:"Unsupported job type"});
 const id=crypto.randomUUID();
 const result=await pool.query("INSERT INTO ultron_jobs (id,job_type,payload,status,max_attempts) VALUES ($1,$2,'{}'::jsonb,'queued',4) RETURNING id,job_type,status,attempts,max_attempts,created_at",[id,type]);
 audit("job.queued","Maintenance job queued: "+type);notify("job","Maintenance job queued",type);await persist();
 r.status(201).json({job:result.rows[0]});
});
app.get("/api/memory",auth,(q,r)=>{
 const result=memorySearch.searchMemories(store.memories,{query:q.query.query||q.query.q||"",category:q.query.category||"all",limit:q.query.limit||100,offset:q.query.offset||0,from:q.query.from,to:q.query.to,pinned:q.query.pinned,includeArchived:q.query.includeArchived==="true"});
 if(result.error)return r.status(400).json({error:result.error});
 r.set("Cache-Control","no-store");r.json(result);
});
app.get("/api/memory/stats",auth,(_q,r)=>{
 r.set("Cache-Control","no-store");r.json({stats:memoryRecords.buildMemoryStats(store.memories)});
});
app.get("/api/memory/duplicates",auth,(_q,r)=>{
 r.set("Cache-Control","no-store");r.json({candidates:memoryRecords.duplicateCandidates(store.memories),automaticChanges:false});
});
app.get("/api/memory/search",auth,(q,r)=>{
 const result=memorySearch.searchMemories(store.memories,{query:q.query.query||q.query.q||"",category:q.query.category||"all",limit:q.query.limit||20,offset:q.query.offset||0,from:q.query.from,to:q.query.to,pinned:q.query.pinned,includeArchived:q.query.includeArchived==="true"});
 if(result.error)return r.status(400).json({error:result.error});
 r.set("Cache-Control","no-store");r.json(result);
});
app.post("/api/memory",auth,checkCsrf,async(q,r)=>{
 if(!privacyPolicy.normalizePrivacySettings(store.privacySettings).memoryStorageEnabled)return r.status(403).json({error:"New memory storage is disabled in Privacy Controls",code:"PRIVACY_MEMORY_STORAGE_DISABLED"});
 const validated=memoryRecords.validateMemoryInput(q.body||{});
 if(validated.error)return r.status(400).json({error:validated.error});
 const now=new Date().toISOString(),item={id:crypto.randomUUID(),...validated.value,createdAt:now,updatedAt:now,createdBy:"operator"};
 store.memories.unshift(item);store.memories=store.memories.slice(0,200);
 audit("memory.created","Knowledge record saved ("+item.category+", "+item.importance+")");notify("memory","Knowledge saved",item.title||item.category+" record added to your vault");
 await persist();r.status(201).json({memory:item});
});
app.patch("/api/memory/:id",auth,checkCsrf,async(q,r)=>{
 const item=store.memories.find(x=>x.id===q.params.id);if(!item)return r.status(404).json({error:"Memory not found"});
 if(item.archivedAt)return r.status(409).json({error:"Restore this memory before editing it"});
 const validated=memoryRecords.validateMemoryInput(q.body||{},{partial:true});
 if(validated.error)return r.status(400).json({error:validated.error});
 Object.assign(item,validated.value,{updatedAt:new Date().toISOString()});
 audit("memory.updated","Knowledge record updated ("+item.id+")");await persist();r.json({memory:item});
});
app.post("/api/memory/:id/archive",auth,checkCsrf,async(q,r)=>{
 const item=store.memories.find(x=>x.id===q.params.id);if(!item)return r.status(404).json({error:"Memory not found"});
 if(item.archivedAt)return r.status(409).json({error:"Memory is already archived"});
 const at=new Date().toISOString();item.archivedAt=at;item.updatedAt=at;
 audit("memory.archived","Knowledge record archived ("+item.id+")");await persist();r.json({memory:item});
});
app.post("/api/memory/:id/restore",auth,checkCsrf,async(q,r)=>{
 const item=store.memories.find(x=>x.id===q.params.id);if(!item)return r.status(404).json({error:"Memory not found"});
 if(!item.archivedAt)return r.status(409).json({error:"Memory is not archived"});
 delete item.archivedAt;item.updatedAt=new Date().toISOString();
 audit("memory.restored","Knowledge record restored ("+item.id+")");await persist();r.json({memory:item});
});
app.delete("/api/memory/:id",auth,checkCsrf,async(q,r)=>{
 const before=store.memories.length;store.memories=store.memories.filter(x=>x.id!==q.params.id);
 if(before===store.memories.length)return r.status(404).json({error:"Memory not found"});
 audit("memory.deleted","A knowledge record was deleted");notify("memory","Memory deleted","A knowledge record was removed");
 await persist();r.json({ok:true});
});
app.get("/api/audit",auth,async(q,r)=>{
 const limit=auditRepository.normalizeLimit(q.query.limit);
 const events=pool?await auditRepository.list(pool,limit):store.audit.slice(0,limit);
 r.set("Cache-Control","no-store");
 r.json({events,source:pool?"postgresql_authoritative":"local_json",retentionLimit:pool?null:300});
});
app.get("/api/audit/integrity",auth,async(_q,r)=>{
 const integrity=pool?await auditRepository.verify(pool):{...auditLog.verifyAuditChain(store.audit),totalEvents:store.audit.length,source:"local_json",verifiedAt:new Date().toISOString()};
 r.set("Cache-Control","no-store");
 r.json({integrity,retentionLimit:pool?null:300,checkedAt:new Date().toISOString()});
});
app.get("/api/system/configuration",auth,(_q,r)=>{r.set("Cache-Control","no-store");r.json({configuration:buildConfigurationReport(process.env)});});
app.get("/api/privacy/settings",auth,(_q,r)=>{r.set("Cache-Control","no-store");r.json({settings:privacyPolicy.normalizePrivacySettings(store.privacySettings)});});
app.put("/api/privacy/settings",auth,checkCsrf,rateLimit({windowMs:15*60*1000,limit:20,standardHeaders:"draft-7",legacyHeaders:false}),async(q,r)=>{const result=privacyPolicy.validatePrivacySettings(q.body&&q.body.settings);if(result.error)return r.status(400).json({error:result.error,code:"INVALID_PRIVACY_SETTINGS"});const previous=store.privacySettings;store.privacySettings=result.value;audit("privacy.settings_updated","Operator updated privacy and data-access controls");try{await persist()}catch(error){store.privacySettings=previous;store.audit.shift();throw error}r.set("Cache-Control","no-store");r.json({ok:true,settings:store.privacySettings});});
app.get("/api/security/sessions",auth,async(q,r)=>{
 const currentHash=crypto.createHash("sha256").update(q.sessionId).digest("hex");
 let rows;
 if(pool){const result=await pool.query("SELECT session_hash,created_at,expires_at,user_agent FROM ultron_sessions WHERE expires_at>NOW() ORDER BY created_at DESC LIMIT 50");rows=result.rows.map(row=>({id:String(row.session_hash).trim(),createdAt:new Date(row.created_at).toISOString(),expiresAt:new Date(row.expires_at).toISOString(),userAgent:String(row.user_agent||"")}))}
 else{rows=[...sessions.entries()].filter(([,item])=>item.expires>Date.now()).map(([id,item])=>({id:crypto.createHash("sha256").update(id).digest("hex"),createdAt:item.createdAt||new Date().toISOString(),expiresAt:new Date(item.expires).toISOString(),userAgent:String(item.userAgent||"")})).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,50)}
 r.set("Cache-Control","no-store");r.json({sessions:rows.map(item=>({id:item.id,current:item.id===currentHash,createdAt:item.createdAt,expiresAt:item.expiresAt,deviceLabel:item.userAgent||"Unknown browser or device"})),currentSessionId:currentHash});
});
app.post("/api/security/sessions/revoke-others",auth,checkCsrf,async(q,r)=>{
 const currentHash=crypto.createHash("sha256").update(q.sessionId).digest("hex");
 audit("session.revoke_others","Operator revoked all other active login sessions");
 await persist();
 let revokedCount=0;
 if(pool){const result=await pool.query("DELETE FROM ultron_sessions WHERE session_hash<>$1",[currentHash]);revokedCount=result.rowCount||0}
 else{for(const [id,item] of sessions){if(id!==q.sessionId){sessions.delete(id);revokedCount++}}}
 r.set("Cache-Control","no-store");r.json({ok:true,revokedCount,message:"Other active sessions have been revoked. This session remains active."});
});
app.get("/api/security/capabilities",auth,(_q,r)=>{
 const matrix=capabilityPolicy.buildCapabilityMatrix({privacySettings:store.privacySettings});
 r.set("Cache-Control","no-store");r.json({matrix});
});

app.get("/api/system-control",auth,(_q,r)=>{
 const control=systemControl.buildControlSnapshot(store.systemControl);
 r.set("Cache-Control","no-store");r.json({control});
});
app.post("/api/system-control/request",auth,checkCsrf,rateLimit({windowMs:15*60*1000,limit:20,standardHeaders:"draft-7",legacyHeaders:false}),async(q,r)=>{
 const result=systemControl.evaluateRequest({action:q.body&&q.body.action,target:q.body&&q.body.target,args:q.body&&q.body.args,state:store.systemControl});
 audit("system_control.request", "Device-control request reviewed by policy: "+result.action+" ("+result.status+")");
 await persist();
 r.status(result.status==="blocked_unknown"||result.status==="hard_blocked"||result.status==="emergency_stopped"?403:202).json({request:result,recorded:true});
});
app.post("/api/system-control/emergency-stop",auth,checkCsrf,rateLimit({windowMs:15*60*1000,limit:10,standardHeaders:"draft-7",legacyHeaders:false}),async(q,r)=>{
 if(typeof (q.body&&q.body.enabled)!=="boolean")return r.status(400).json({error:"enabled must be a boolean"});
 const previous=store.systemControl;
 store.systemControl=systemControl.normalizeControlState({emergencyStop:q.body.enabled,changedAt:new Date().toISOString(),changedBy:"authenticated_operator",reason:q.body.enabled?"Operator activated Emergency Stop":"Operator manually resumed device-control proposals"});
 audit(q.body.enabled?"system_control.emergency_stop":"system_control.emergency_resume",q.body.enabled?"Operator activated Emergency Stop":"Operator manually resumed device-control proposals");
 try{await persist()}catch(error){store.systemControl=previous;store.audit.shift();throw error}
 r.set("Cache-Control","no-store");r.json({ok:true,control:systemControl.buildControlSnapshot(store.systemControl)});
});

app.get("/api/security/center",auth,async(_q,r)=>{
 const expired=approvalPolicy.expirePendingApprovals(store.approvals);
 if(expired.length){for(const item of expired)audit("approval.expired","Approval expired: "+item.title);await persist()}
 const approvalQueue={pending:store.approvals.filter(x=>x.status==="pending").length,approved:store.approvals.filter(x=>x.status==="approved").length,rejected:store.approvals.filter(x=>x.status==="rejected").length,expired:store.approvals.filter(x=>x.status==="expired").length};
 const auditEvents=pool?await auditRepository.list(pool,300):store.audit;
 const recentSecurityEvents=auditEvents.filter(x=>/auth|approval|session|security|oauth/i.test(x.event)).slice(0,12);
 r.set("Cache-Control","no-store");r.json({generatedAt:new Date().toISOString(),posture:"operator_controlled",externalExecution:"disabled",approvalTtlHours:approvalPolicy.DEFAULT_TTL_MS/3600000,approvalQueue,limits:{maxPendingApprovals:50,maxStoredApprovals:200,sessionHours:SESSION_TTL/3600000},controls:{csrf:"enabled",httpOnlySession:"enabled",sameSite:"strict",passwordHash:"scrypt",externalWrites:"disabled",trading:"simulation_only"},recentSecurityEvents});
});
app.get("/api/system/health",auth,async(_q,r)=>{
 const cpuStart=process.cpuUsage(),wallStart=process.hrtime.bigint();
 await new Promise(resolve=>setTimeout(resolve,100));
 const cpu=process.cpuUsage(cpuStart),elapsedMicros=Number(process.hrtime.bigint()-wallStart)/1000;
 const cpuPercent=systemHealth.calculateProcessCpuPercent(cpu,elapsedMicros,require("node:os").cpus().length);
 let database={status:pool?"checking":"local_json",latencyMs:null,durable:!!pool};
 if(pool){const started=process.hrtime.bigint();try{await pool.query("SELECT 1");database={status:"connected",latencyMs:Number(process.hrtime.bigint()-started)/1e6,durable:true}}catch{database={status:"unavailable",latencyMs:Number(process.hrtime.bigint()-started)/1e6,durable:false}}}
 const snapshot=systemHealth.buildHealthSnapshot({processMemory:process.memoryUsage(),systemTotalMemory:require("node:os").totalmem(),systemFreeMemory:require("node:os").freemem(),cpuPercent,uptimeSeconds:Number(process.hrtime.bigint()-processStartedAt)/1e9,database,nodeVersion:process.version,now:new Date().toISOString()});
 r.set("Cache-Control","no-store");r.status(database.status==="unavailable"?503:200).json(snapshot);
});
app.get("/api/security/events",auth,async(_q,r)=>{
 const events=pool?await auditRepository.list(pool,300):store.audit;
 const summary=securityEvents.summarizeSecurityEvents(events,store.notifications);
 r.set("Cache-Control","no-store");r.json({...summary,auditSource:pool?"postgresql_authoritative":"local_json"});
});
app.get("/api/system/diagnostics",auth,async(_q,r)=>{
 let database={status:"local_json",durable:false};
 const latestMigrationVersion=MIGRATIONS.reduce((maximum,item)=>Math.max(maximum,Number(item.version)||0),0);
 let migration={status:"not_available",currentVersion:0,latestVersion:latestMigrationVersion};
 let auditIntegrity={status:"not_available",totalEvents:null};
 if(pool){
  try{
   await pool.query("SELECT 1");
   database={status:"connected",durable:true};
   const migrationResult=await pool.query("SELECT COALESCE(MAX(version),0)::integer AS current_version FROM ultron_schema_migrations");
   migration.currentVersion=Number(migrationResult.rows[0]?.current_version||0);
   migration.status=migration.currentVersion===migration.latestVersion?"current":migration.currentVersion>migration.latestVersion?"ahead":"behind";
   try{
    const integrity=await auditRepository.verify(pool);
    auditIntegrity={status:integrity.ok?"verified":"failed",totalEvents:integrity.totalEvents,checked:integrity.checked,failures:Array.isArray(integrity.failures)?integrity.failures.length:0,verifiedAt:integrity.verifiedAt};
   }catch{
    auditIntegrity={status:"unavailable",totalEvents:null};
   }
  }catch{
   database={status:"unavailable",durable:false};
   migration={...migration,status:"unavailable"};
   auditIntegrity={status:"unavailable",totalEvents:null};
  }
 }
 const checks=[
  {id:"database",label:"Primary storage",status:database.status,detail:database.durable?"PostgreSQL connection verified":"Local JSON fallback is not durable on ephemeral hosting"},
  {id:"sessions",label:"Login sessions",status:pool?"postgres_persistent":"memory_only",detail:pool?"Session hashes and expiry are stored in PostgreSQL":"Sessions are process-local in development mode"},
  {id:"ai",label:"AI provider",status:(String(process.env.AI_PROVIDER||(process.env.GEMINI_API_KEY?"gemini":"openai")).toLowerCase()==="gemini"?!!process.env.GEMINI_API_KEY:!!process.env.OPENAI_API_KEY)?"configured":"not_configured",detail:"Active provider key presence is checked without exposing its value"},
  {id:"gmail",label:"Gmail",status:googleOAuth.config()?"oauth_ready":"not_configured",detail:"Read-only Gmail OAuth; email sending is not enabled"},
  {id:"calendar",label:"Google Calendar",status:googleOAuth.config()?"oauth_ready":"not_configured",detail:"Read-only Calendar OAuth; event changes are not enabled"},
  {id:"worker",label:"Background job worker",status:pool?"active":"postgres_required",detail:pool?"PostgreSQL-backed worker processes allowlisted internal maintenance jobs":"Configure PostgreSQL to enable durable background jobs"},
  {id:"execution",label:"External action execution",status:"disabled",detail:"Approval records do not execute external actions"},
  {id:"migrations",label:"Database schema migrations",status:migration.status,detail:"Applied schema version "+migration.currentVersion+" of "+migration.latestVersion},
  {id:"auditIntegrity",label:"Authoritative audit integrity",status:auditIntegrity.status,detail:auditIntegrity.totalEvents===null?"Full database audit verification is unavailable":auditIntegrity.totalEvents+" database audit event(s) checked; "+auditIntegrity.failures+" integrity failure(s)"}
 ];
 const secureMode=SECURE;const report=readiness.buildReadinessReport({checks,secureMode});r.set("Cache-Control","no-store");r.json({name:"ULTRON",checkedAt:new Date().toISOString(),checks,secureMode,migration,auditIntegrity,readiness:report});
});
app.get("/api/export",auth,async(_q,r)=>{
 if(!privacyPolicy.normalizePrivacySettings(store.privacySettings).dataExportEnabled)return r.status(403).json({error:"Data export is disabled in Privacy Controls",code:"PRIVACY_EXPORT_DISABLED"});
 const exportedAt=new Date();
 const backup=pool?await dataExport.createPostgresExport(pool,store,exportedAt):dataExport.createLocalExport(store,exportedAt);
 const stamp=exportedAt.toISOString().replace(/[:.]/g,"-");
 r.set("Cache-Control","no-store");r.set("Content-Type","application/json; charset=utf-8");r.set("Content-Disposition",'attachment; filename="ultron-export-'+stamp+'.json"');r.send(JSON.stringify(backup,null,2));
});

app.get("/api/assistant/status",auth,(_q,r)=>{const provider=String(process.env.AI_PROVIDER||(process.env.GEMINI_API_KEY?"gemini":"openai")).toLowerCase();const model=provider==="gemini"?(process.env.GEMINI_MODEL||"gemini-3.8-flash"):(process.env.OPENAI_MODEL||"gpt-6.2-astra");const configured=provider==="gemini"?!!process.env.GEMINI_API_KEY:provider==="openai"?!!process.env.OPENAI_API_KEY:false;r.json({configured,provider,model,voiceConfigured:!!(String(process.env.ELEVENLABS_API_KEY||"").trim()&&String(process.env.ELEVENLABS_VOICE_ID||"").trim()),voiceApiKeyConfigured:!!String(process.env.ELEVENLABS_API_KEY||"").trim(),voiceIdConfigured:!!String(process.env.ELEVENLABS_VOICE_ID||"").trim(),toolsEnabled:false,conversationStorage:"client-session-only"});});
app.get("/api/assistant/context-preview",auth,(q,r)=>{
 const query=String(q.query||"").slice(0,2000);
 const inputs=privacyPolicy.buildAssistantInputs({settings:store.privacySettings,messages:[{role:"user",content:query}],memories:store.memories,tasks:store.tasks,approvals:store.approvals});
 const context=assistantContext.buildAssistantContext(inputs);
 const privacy=privacyPolicy.normalizePrivacySettings(store.privacySettings);const preview={...context.summary,relevantMemoryTitles:privacy.assistantMemoryContextEnabled?(store.memories||[]).filter(item=>context.retrievedMemoryIds.includes(item.id)).map(item=>String(item.title||item.category).slice(0,100)):[],activeTasks:privacy.taskAndApprovalContextEnabled?(store.tasks||[]).filter(item=>["queued","in_progress"].includes(item.status)).length:0};
 r.set("Cache-Control","no-store");r.json({context:preview});
});
app.post("/api/assistant/chat",auth,checkCsrf,chatLimiter,async(q,r)=>{
 const messages=q.body&&q.body.messages;
 if(!Array.isArray(messages)||messages.length<1||messages.length>12)return r.status(400).json({error:"Send between 1 and 12 recent messages"});
 const valid=messages.every(m=>m&&["user","assistant"].includes(m.role)&&typeof m.content==="string"&&m.content.trim().length>0&&m.content.length<=4000);
 if(!valid||messages[messages.length-1].role!=="user")return r.status(400).json({error:"Invalid message history"});
 const directIntent=directMessageIntent.resolveDirectSendIntent(messages);
 if(directIntent.detected){
  if(!directIntent.ok)return r.json({reply:directIntent.reply,directCommand:true,sendStatus:"needs_details"});
  const directInput={operatorCommand:"send_now",...directIntent.value};
  if(directInput.channel==="gmail"&&!privacyPolicy.normalizePrivacySettings(store.privacySettings).googleWorkspaceSendAccessEnabled)return r.json({reply:"Gmail Send permission is disabled in ULTRON Privacy Settings. No message was sent.",directCommand:true,sendStatus:"permission_disabled"});
  let recipientOptInEvidence=null;
  if(directInput.channel==="whatsapp"){
   try{recipientOptInEvidence=await whatsappOptIns.findActiveOptIn(pool,{ownerId:String(store.admin&&store.admin.username||""),sessionId:q.sessionId,recipient:directInput.to});}
   catch{return r.json({reply:"I could not verify WhatsApp recipient consent. No message was sent.",directCommand:true,sendStatus:"consent_check_failed"});}
   if(!recipientOptInEvidence)return r.json({reply:"This WhatsApp recipient has no active opt-in record in ULTRON. Record the recipient's consent first. No message was sent.",directCommand:true,sendStatus:"recipient_opt_in_required"});
  }
  const commandKey=crypto.createHash("sha256").update("ultron-chat-direct-send-v1:").update(String(q.sessionId||"")).update(":").update(messages[messages.length-1].content).update(":").update(JSON.stringify(directIntent.value)).digest("hex");
  const sendResult=await directMessageCommand.sendDirectOperatorMessage({
   pool,input:directInput,idempotencyKey:commandKey,operatorId:String(store.admin&&store.admin.username||""),sessionId:q.sessionId,
   getGmailAccessToken:()=>googleAccessToken("gmail_send"),whatsappCredentials:whatsappCloud.config(),recipientOptInEvidence
  });
  if(sendResult.ok){
   audit("communication.direct_send_succeeded","Direct "+sendResult.channel+" message sent from an explicit chat command; provider message reference "+String(sendResult.providerMessageId||"").slice(0,80));
   await persist();
   return r.json({reply:"Sent successfully. Your "+(sendResult.channel==="gmail"?"Gmail":"WhatsApp")+" message has been accepted by the provider.",directCommand:true,sendStatus:"succeeded",providerMessageId:sendResult.providerMessageId});
  }
  if(sendResult.outcome==="uncertain"){
   audit("communication.direct_send_uncertain","Direct "+String(directInput.channel)+" send result is uncertain; automatic retry is prohibited.");
   await persist();
   return r.status(sendResult.status||503).json({reply:"The provider result is uncertain. ULTRON will not retry automatically, to avoid sending a duplicate. Check the sent folder or recipient status.",directCommand:true,sendStatus:"uncertain"});
  }
  const reply=sendResult.code==="DUPLICATE_SEND_COMMAND_BLOCKED"?"This exact send command was already submitted. ULTRON did not send it again.":"I could not send the message ("+String(sendResult.code||"SEND_FAILED")+"). No automatic retry will be attempted.";
  return r.status(sendResult.status||502).json({reply,directCommand:true,sendStatus:"failed",code:sendResult.code});
 }
 try{
  const inputs=privacyPolicy.buildAssistantInputs({settings:store.privacySettings,messages,memories:store.memories,tasks:store.tasks,approvals:store.approvals});
  const context=assistantContext.buildAssistantContext(inputs);
  const result=await generateAssistantReply(inputs.messages,context.prompt);
  r.set("Cache-Control","no-store");r.json({reply:result.text,model:result.model,contextSummary:context.summary});
 }
 catch(e){r.status(e.status||502).json({error:e.message||"Assistant provider unavailable"})}
});
const visionLimiter=rateLimit({windowMs:15*60*1000,limit:8,standardHeaders:"draft-7",legacyHeaders:false});
app.post("/api/vision/analyze",auth,checkCsrf,visionLimiter,express.raw({type:["image/jpeg","image/png","image/webp"],limit:"3mb"}),async(q,r)=>{
 if(!privacyPolicy.normalizePrivacySettings(store.privacySettings).computerVisionEnabled)return r.status(403).json({error:"Computer Vision is disabled in Privacy Controls. Enable it before sending an image.",code:"PRIVACY_VISION_DISABLED"});
 const mime=String(q.get("Content-Type")||"").split(";")[0].toLowerCase(),validation=visionProvider.validateImage(q.body,mime);
 if(!validation.ok)return r.status(400).json({error:validation.error,code:"VISION_IMAGE_INVALID"});
 const prompt=String(q.get("X-Vision-Task")||"Describe the image").slice(0,500);
 try{const result=await visionProvider.analyzeImage({mimeType:mime,base64:q.body.toString("base64"),prompt});r.set("Cache-Control","no-store");r.json({analysis:result.text,provider:"Gemini",model:result.model,stored:false,biometricIdentification:false,externalActionsEnabled:false})}
 catch(error){r.status(error.status||502).json({error:error.message||"Visual analysis failed safely."})}
});

app.post("/api/assistant/speech",auth,checkCsrf,chatLimiter,async(q,r)=>{
 if(!privacyPolicy.normalizePrivacySettings(store.privacySettings).voiceFeaturesEnabled)return r.status(403).json({error:"Voice features are disabled in Privacy Controls",code:"PRIVACY_VOICE_DISABLED"});
 const text=typeof (q.body&&q.body.text)==="string"?q.body.text.trim():"";
 if(!text||text.length>1500)return r.status(400).json({error:"Voice text must contain between 1 and 1500 characters."});
 try{
  const result=await synthesizeSpeech(text);
  r.set("Cache-Control","no-store");
  r.set("Content-Type",result.contentType);
  r.set("X-Content-Type-Options","nosniff");
  r.set("Content-Length",String(result.audio.length));
  r.status(200).send(result.audio);
 }catch(error){r.status(error.status||502).json({error:error.message||"Voice generation unavailable"});}
});
app.get("/api/status",(_q,r)=>r.json({status:"online",name:"ULTRON"}));
app.get("/",(_q,r)=>r.sendFile(path.join(__dirname,"public","landing.html")));
app.get("/admin",(_q,r)=>r.sendFile(path.join(__dirname,"public","index.html")));
app.get("/admin/",(_q,r)=>r.redirect(308,"/admin"));
app.use(express.static(path.join(__dirname,"public"),{extensions:["html"],maxAge:process.env.NODE_ENV==="production"?"1h":0,setHeaders(res,filePath){if(/\.(html|js|css)$/i.test(filePath))res.setHeader("Cache-Control","no-cache")}}));
app.use((q,r)=>q.path.startsWith("/api/")?r.status(404).json({error:"API route not found"}):r.status(404).type("text").send("Not found"));
app.use((e,q,r,_n)=>{const status=httpSafety.errorStatus(e);console.error("Request error:",{method:q.method,path:q.path,status,errorName:String(e&&e.name||"Error").slice(0,80),errorCode:String(e&&e.code||"").slice(0,40)});if(r.headersSent)return; r.status(status).json({error:httpSafety.publicError(status)})});
const productionConfigErrors=validateProductionEnvironment(process.env);
if(productionConfigErrors.length){console.error("ULTRON startup blocked: invalid production configuration:",productionConfigErrors);process.exit(1)}
load().then(async()=>{
const seeded=await bootstrapAdmin({store,persist,audit,hashPassword,env:process.env});if(seeded)console.info("ULTRON initial administrator provisioned");
const worker=pool?createJobWorker({pool,concurrency:2,pollMs:2000}):null;if(worker)worker.start();
const approvalSlaScheduler=pool?createApprovalSlaScheduler({pool}):null;if(approvalSlaScheduler)approvalSlaScheduler.start();

const proactiveMonitor=proactiveEngine.createProactiveMonitor({
 getSettings:()=>store.proactivity,
 getSnapshot:async()=>{
  const cpuStart=process.cpuUsage(),wallStart=process.hrtime.bigint();
  await new Promise(resolve=>setTimeout(resolve,100));
  const cpu=process.cpuUsage(cpuStart),elapsed=Number(process.hrtime.bigint()-wallStart)/1000;
  const cpuPercent=systemHealth.calculateProcessCpuPercent(cpu,elapsed,require("node:os").cpus().length);
  const memory=process.memoryUsage(),heapUsedPercent=memory.heapTotal?memory.heapUsed/memory.heapTotal*100:0;
  let databaseStatus=pool?"connected":"local_json",databaseLatencyMs=null;
  if(pool){const started=process.hrtime.bigint();try{await pool.query("SELECT 1");databaseLatencyMs=Number(process.hrtime.bigint()-started)/1e6}catch{databaseStatus="unavailable";databaseLatencyMs=Number(process.hrtime.bigint()-started)/1e6}}
  return{cpuPercent,heapUsedPercent,databaseStatus,databaseLatencyMs};
 },
 onAlert:async(alert,meta)=>{
  notify(meta.recovered?"proactive_recovery":"proactive_alert",alert.title,alert.message);
  audit("proactivity."+(meta.recovered?"recovered":"alert"),alert.title+": "+alert.message);
  await persist();
 },
 intervalMs:store.proactivity.intervalSeconds*1000
});
await proactiveMonitor.start();

const server=app.listen(PORT,HOST,()=>console.info("ULTRON v2.2 running on "+HOST+":"+PORT+" | storage: "+(pool?"PostgreSQL":"local JSON")+" | worker: "+(worker?"active":"disabled")));
const shutdown=createShutdownHandler({server,worker:{stop:async()=>{await proactiveMonitor.stop();if(approvalSlaScheduler)await approvalSlaScheduler.stop();if(worker)await worker.stop()}},pool});process.on("SIGTERM",()=>{void shutdown("SIGTERM")});process.on("SIGINT",()=>{void shutdown("SIGINT")})}).catch(e=>{console.error("ULTRON startup failed:",{errorName:String(e&&e.name||"Error"),errorCode:String(e&&e.code||"STARTUP_FAILURE")});process.exit(1)});
