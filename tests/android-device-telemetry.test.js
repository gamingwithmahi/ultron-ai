"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const source=relative=>fs.readFileSync(path.join(__dirname,"..",relative),"utf8");

test("Android telemetry reports only a fixed HTTPS health probe and keeps device metrics local",()=>{
 const activity=source("android-companion/app/src/main/java/com/ultron/companion/DeviceTelemetryActivity.kt");
 assert.ok(activity.includes("https://ultron-ai-5ivx.onrender.com/api/health"));
 assert.ok(activity.includes("HttpsURLConnection"));
 assert.ok(activity.includes("requestMethod = \"GET\""));
 assert.ok(activity.includes("connectTimeout = 6000"));
 assert.ok(activity.includes("readTimeout = 6000"));
 assert.ok(activity.includes("connection.disconnect()"));
 assert.doesNotMatch(activity,/setDoOutput\\s*\\(\\s*true\\s*\\)/);
 assert.doesNotMatch(activity,/Build\\.(?:MANUFACTURER|MODEL|SERIAL)|ANDROID_ID|TelephonyManager|LocationManager/);
 assert.match(activity,/local metrics stay on this screen/);
});

test("device telemetry network worker is bounded and lifecycle-cancelled",()=>{
 const activity=source("android-companion/app/src/main/java/com/ultron/companion/DeviceTelemetryActivity.kt");
 assert.ok(activity.includes("Executors.newSingleThreadExecutor()"));
 assert.ok(activity.includes("if (!isFinishing && generation == refreshGeneration)"));
 assert.ok(activity.includes("networkExecutor.shutdownNow()"));
});
