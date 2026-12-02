"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const source=relative=>fs.readFileSync(path.join(__dirname,"..",relative),"utf8");

test("Android push-to-talk uses only the on-device speech recognizer",()=>{
 const voice=source("android-companion/app/src/main/java/com/ultron/companion/VoiceSessionActivity.kt");
 assert.ok(voice.includes("SpeechRecognizer.createOnDeviceSpeechRecognizer(this)"));
 assert.ok(!voice.includes("SpeechRecognizer.createSpeechRecognizer(this)"));
 assert.ok(voice.includes("Manifest.permission.RECORD_AUDIO"));
 assert.ok(voice.includes("requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO)"));
});

test("wake phrase stops its recognizer and requires a notification tap before the next voice capture",()=>{
 const wake=source("android-companion/app/src/main/java/com/ultron/companion/WakeWordForegroundService.kt");
 const voice=source("android-companion/app/src/main/java/com/ultron/companion/VoiceSessionActivity.kt");
 assert.ok(wake.includes("SpeechRecognizer.createOnDeviceSpeechRecognizer(this)"));
 assert.ok(wake.includes("recognizer?.destroy()"));
 assert.ok(wake.includes("startVoiceSession = true"));
 assert.ok(voice.includes("EXTRA_START_LISTENING"));
 assert.ok(voice.includes("intent.getBooleanExtra(EXTRA_START_LISTENING, false)"));
});

test("Android Gemini voice handoff requires confirmation and web draft review",()=>{
 const voice=source("android-companion/app/src/main/java/com/ultron/companion/VoiceSessionActivity.kt");
 const web=source("public/app.js");
 assert.ok(voice.includes("AlertDialog.Builder(this)"));
 assert.ok(voice.includes("#voice-draft="));
 assert.ok(web.includes("privacySettings.voiceFeaturesEnabled!==true"));
 assert.ok(web.includes("Review it, then press SEND COMMAND"));
 assert.ok(web.includes("nextChatSendFromVoice=true"));
});

test("local TTS selector filters out network-required voices",()=>{
 const voice=source("android-companion/app/src/main/java/com/ultron/companion/VoiceSessionActivity.kt");
 assert.ok(voice.includes("filter { !it.isNetworkConnectionRequired && it.locale.language == selectedLanguage }"));
 assert.ok(voice.includes("Selected offline voice"));
});
