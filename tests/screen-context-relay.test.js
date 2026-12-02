"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const privacy=require("../lib/privacy-settings");

test("Android screen context relay is opt-in by default",()=>{
 assert.equal(privacy.DEFAULT_PRIVACY_SETTINGS.screenContextRelayEnabled,false);
 assert.equal(privacy.normalizePrivacySettings().screenContextRelayEnabled,false);
});
test("screen context import is validated, privacy-gated and never auto-submitted",()=>{
 const html=fs.readFileSync(require.resolve("../public/index.html"),"utf8");
 const client=fs.readFileSync(require.resolve("../public/app.js"),"utf8");
 const activity=fs.readFileSync(require.resolve("../android-companion/app/src/main/java/com/ultron/companion/ScreenContextReviewActivity.kt"),"utf8");
 assert.ok(html.includes('name="screenContextRelayEnabled"'));
 assert.ok(client.includes("privacySettings.screenContextRelayEnabled!==true"));
 assert.ok(client.includes("Review it, then press SEND COMMAND"));
 assert.ok(activity.includes("AlertDialog.Builder(this)"));
 assert.ok(activity.includes("Intent(Intent.ACTION_VIEW, target)"));
 assert.ok(!activity.includes("HttpURLConnection"));
});
test("screen context payload is read from a URL fragment and removed from browser history",()=>{
 const client=fs.readFileSync(require.resolve("../public/app.js"),"utf8");
 assert.ok(client.includes('const prefix="#screen-context="'));
 assert.ok(client.includes('history.replaceState(null,"",window.location.pathname+window.location.search+"#assistant-chat")'));
});

test("voice transcript handoff is privacy-gated and never auto-submits",()=>{
 const client=fs.readFileSync(require.resolve("../public/app.js"),"utf8");
 const activity=fs.readFileSync(require.resolve("../android-companion/app/src/main/java/com/ultron/companion/VoiceSessionActivity.kt"),"utf8");
 const privacy=fs.readFileSync(require.resolve("../android-companion/app/src/main/java/com/ultron/companion/PrivacyCenterActivity.kt"),"utf8");
 assert.ok(client.includes('const prefix="#voice-draft="'));
 assert.ok(client.includes("privacySettings.voiceFeaturesEnabled!==true"));
 assert.ok(client.includes("Review it, then press SEND COMMAND"));
 assert.ok(activity.includes("AlertDialog.Builder(this)"));
 assert.ok(activity.includes("Intent(Intent.ACTION_VIEW, target)"));
 assert.ok(!activity.includes("HttpURLConnection"));
 assert.ok(privacy.includes("Review Transcript in Gemini Chat"));
});

test("voice transcript reply uses the existing opt-in voice response path after manual Send",()=>{
 const client=fs.readFileSync(require.resolve("../public/app.js"),"utf8");
 assert.ok(client.includes("nextChatSendFromVoice=true"));
 assert.ok(client.includes("const fromVoice=nextChatSendFromVoice;nextChatSendFromVoice=false"));
 assert.ok(client.includes("if(privacySettings.voiceFeaturesEnabled&&(voiceReady||browserVoiceReady))await speakAssistantReply(result.reply)"));
});
