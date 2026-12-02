"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const source=relative=>fs.readFileSync(path.join(__dirname,"..",relative),"utf8");

test("screen context share revalidates current allowlist and preview consent at both confirmation boundaries",()=>{
 const activity=source("android-companion/app/src/main/java/com/ultron/companion/ScreenContextReviewActivity.kt");
 const policy=source("android-companion/app/src/main/java/com/ultron/companion/ScreenContextRelayPolicy.kt");
 assert.ok(activity.includes("private fun isCurrentShareAuthorized()"));
 assert.ok(activity.includes("ScreenAssistAccessibilityService.allowedPackages(prefs)"));
 assert.ok(activity.includes("ScreenAssistAccessibilityService.KEY_PREVIEW_ENABLED"));
 assert.ok(activity.includes("if (isCurrentShareAuthorized()) openWebChatDraft()"));
 assert.ok(activity.includes("ScreenAssistTransientBuffer.clear()"));
 assert.ok(policy.includes("now - capturedAt <= 60_000L"));
 assert.ok(policy.includes("ScreenAssistPolicy.mayRead(packageName, allowedPackages)"));
});
