"use strict";
const GROUPS=[
{id:"core",label:"Core security & storage",items:[
{key:"ULTRON_SETUP_KEY",label:"First-run setup key",purpose:"One-time administrator initialization",required:true,secret:true},
{key:"ULTRON_SESSION_SECRET",label:"Session signing secret",purpose:"Signs secure operator sessions",required:true,secret:true},
{key:"DATABASE_URL",label:"PostgreSQL connection",purpose:"Durable state, sessions, approvals and OAuth storage",required:true,secret:true},
{key:"ULTRON_TOKEN_ENCRYPTION_KEY",label:"Token encryption key",purpose:"Encrypts Google OAuth tokens at rest",required:true,secret:true}]},
{id:"ai",label:"AI provider",items:[
{key:"AI_MODE",label:"AI runtime mode",purpose:"Selects cloud providers or loopback-only local Ollama; defaults to cloud",required:false,secret:false,defaultValue:"cloud"},
{key:"ULTRON_OLLAMA_URL",label:"Local Ollama endpoint",purpose:"Loopback-only endpoint used only when AI_MODE=offline",required:false,secret:false,defaultValue:"http://127.0.0.1:11434"},
{key:"ULTRON_LOCAL_MODEL",label:"Local AI model",purpose:"Installed Ollama model used only when AI_MODE=offline",required:false,secret:false,defaultValue:"qwen2.5:3b"},
{key:"AI_PROVIDER",label:"Cloud AI provider",purpose:"Selects Gemini or OpenAI when AI_MODE=cloud",required:false,secret:false,defaultValue:"gemini"},
{key:"GEMINI_RELAY_URL",label:"ULTRON Gemini relay URL",purpose:"Pinned HTTPS Oregon relay used to reach Google from an eligible egress region",required:false,secret:false},
{key:"GEMINI_RELAY_TOKEN",label:"ULTRON Gemini relay token",purpose:"Authenticates the primary ULTRON service to its private Gemini relay",required:false,secret:true},
{key:"GEMINI_API_KEY",label:"Google Gemini API key",purpose:"Server-side authentication for Gemini Chat",required:false,secret:true},
{key:"GEMINI_MODEL",label:"Gemini model",purpose:"Optional Gemini model override; default is gemini-3.8-flash",required:false,secret:false,defaultValue:"gemini-3.8-flash"},
{key:"OPENAI_API_KEY",label:"OpenAI API key",purpose:"Optional legacy/fallback provider when AI_PROVIDER=openai",required:false,secret:true},
{key:"OPENAI_MODEL",label:"OpenAI model",purpose:"Optional model override; default is gpt-6.2-astra",required:false,secret:false,defaultValue:"gpt-6.2-astra"}]},
{id:"voice",label:"ElevenLabs voice",items:[
{key:"ELEVENLABS_API_KEY",label:"ElevenLabs API key",purpose:"Server-side text-to-speech authentication",required:false,secret:true},
{key:"ELEVENLABS_VOICE_ID",label:"ElevenLabs voice ID",purpose:"Voice used for ULTRON speech output",required:false,secret:false},
{key:"ELEVENLABS_MODEL_ID",label:"ElevenLabs model",purpose:"Text-to-speech model; defaults to multilingual v2",required:false,secret:false,defaultValue:"eleven_multilingual_v2"}]},
{id:"google",label:"Google OAuth — read-only and send-only connectors",items:[
{key:"GOOGLE_CLIENT_ID",label:"Google OAuth client ID",purpose:"Google consent and OAuth client identification",required:true,secret:false},
{key:"GOOGLE_CLIENT_SECRET",label:"Google OAuth client secret",purpose:"Server-side OAuth code exchange",required:true,secret:true},
{key:"GOOGLE_REDIRECT_URI",label:"Google OAuth redirect URI",purpose:"Must exactly match the Google Cloud OAuth client",required:true,secret:false}]},
{id:"youtube",label:"YouTube — planned connector",items:[
{key:"YOUTUBE_REDIRECT_URI",label:"YouTube OAuth redirect URI",purpose:"Future YouTube-specific callback; not consumed yet",required:false,secret:false}]},
{id:"whatsapp",label:"WhatsApp Business Cloud API",items:[
{key:"WHATSAPP_ACCESS_TOKEN",label:"WhatsApp access token",purpose:"Official Cloud API authorization for credential verification and approved sending",required:false,secret:true},
{key:"WHATSAPP_PHONE_NUMBER_ID",label:"WhatsApp phone number ID",purpose:"Cloud API sender identifier",required:false,secret:false},
{key:"WHATSAPP_BUSINESS_ACCOUNT_ID",label:"WhatsApp business account ID",purpose:"WhatsApp Business Account identifier",required:false,secret:false},
{key:"WHATSAPP_APP_SECRET",label:"Meta app secret",purpose:"Webhook signature verification",required:false,secret:true},

{key:"WHATSAPP_VERIFY_TOKEN",label:"Webhook verify token",purpose:"Meta webhook challenge verification",required:false,secret:true},
{key:"WHATSAPP_GRAPH_API_VERSION",label:"Meta Graph API version",purpose:"Optional version override; defaults to v23.0",required:false,secret:false,defaultValue:"v23.0"}]}
];
function buildConfigurationReport(env=process.env){
 const groups=GROUPS.map(group=>{const items=group.items.map(item=>{
  const value=typeof env[item.key]==="string"?env[item.key].trim():"";
  const configured=value.length>0&&!/^replace-with-|^YOUR-/i.test(value);
  return{key:item.key,label:item.label,purpose:item.purpose,configured:configured||(!value&&!!item.defaultValue),required:item.required,secret:item.secret,status:configured?"configured":item.defaultValue?"defaulted":"missing",...(item.defaultValue?{defaultValue:item.defaultValue}:{})};
 });return{id:group.id,label:group.label,total:items.length,configured:items.filter(x=>x.configured).length,items};});
 const items=groups.flatMap(group=>group.items);
 return{generatedAt:new Date().toISOString(),groups,total:items.length,configured:items.filter(x=>x.configured).length,requiredMissing:items.filter(x=>x.required&&!x.configured).map(x=>x.key),secretValuesExposed:false};
}
module.exports={buildConfigurationReport};
