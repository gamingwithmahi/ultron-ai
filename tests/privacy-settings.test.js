"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const privacy = require("../lib/privacy-settings");

test("privacy defaults deny optional personal-data and external access", () => {
  const settings = privacy.normalizePrivacySettings();
  for (const key of Object.keys(settings)) assert.equal(settings[key], false, key + " should default off");
  assert.equal(settings.googleWorkspaceSendAccessEnabled,false);
});

test("privacy settings accept a complete boolean policy and reject unknown or incomplete fields", () => {
  const valid = { ...privacy.DEFAULT_PRIVACY_SETTINGS, assistantMemoryContextEnabled: true };
  assert.deepEqual(privacy.validatePrivacySettings(valid).value, valid);
  assert.match(privacy.validatePrivacySettings({ ...valid, adminBypass: true }).error, /Unknown/);
  assert.match(privacy.validatePrivacySettings({ assistantMemoryContextEnabled: true }).error, /explicitly/);
  assert.match(privacy.validatePrivacySettings({ ...valid, voiceFeaturesEnabled: "yes" }).error, /explicitly/);
});

test("assistant context is restricted to explicitly enabled categories", () => {
  const messages = [{ role: "user", content: "old" }, { role: "assistant", content: "prior" }, { role: "user", content: "latest" }];
  const input = privacy.buildAssistantInputs({
    settings: privacy.DEFAULT_PRIVACY_SETTINGS,
    messages,
    memories: [{ title: "private" }],
    tasks: [{ title: "private task" }],
    approvals: [{ title: "private approval" }]
  });
  assert.deepEqual(input.messages, [messages[2]]);
  assert.deepEqual(input.memories, []);
  assert.deepEqual(input.tasks, []);
  assert.deepEqual(input.approvals, []);
});

test("enabled privacy categories are selectively passed into assistant context", () => {
  const settings = { ...privacy.DEFAULT_PRIVACY_SETTINGS, assistantMemoryContextEnabled: true, taskAndApprovalContextEnabled: true, conversationHistoryContextEnabled: true };
  const messages = [{ role: "user", content: "first" }, { role: "user", content: "second" }];
  const memories = [{ title: "memory" }], tasks = [{ title: "task" }], approvals = [{ title: "approval" }];
  assert.deepEqual(privacy.buildAssistantInputs({ settings, messages, memories, tasks, approvals }), { messages, memories, tasks, approvals });
});

test("voice and Android screen relay sources are denied unless their privacy controls are enabled", () => {
  assert.deepEqual(privacy.validateContextSources({ settings: privacy.DEFAULT_PRIVACY_SETTINGS, voiceInput: true }), {
    ok: false,
    code: "PRIVACY_VOICE_DISABLED",
    error: "Voice features are disabled in Privacy Controls."
  });
  assert.deepEqual(privacy.validateContextSources({ settings: privacy.DEFAULT_PRIVACY_SETTINGS, screenContextRelay: true }), {
    ok: false,
    code: "PRIVACY_SCREEN_CONTEXT_DISABLED",
    error: "Android screen context relay is disabled in Privacy Controls."
  });
  const enabled = {
    ...privacy.DEFAULT_PRIVACY_SETTINGS,
    voiceFeaturesEnabled: true,
    screenContextRelayEnabled: true
  };
  assert.deepEqual(privacy.validateContextSources({ settings: enabled, voiceInput: true, screenContextRelay: true }), { ok: true });
  assert.deepEqual(privacy.validateContextSources({ settings: enabled, voiceInput: false, screenContextRelay: false }), { ok: true });
});
