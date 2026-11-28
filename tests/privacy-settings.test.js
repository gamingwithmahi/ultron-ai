"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const privacy = require("../lib/privacy-settings");

test("privacy defaults deny optional personal-data and external access", () => {
  const settings = privacy.normalizePrivacySettings();
  assert.equal(settings.assistantMemoryContextEnabled, false);
  assert.equal(settings.taskAndApprovalContextEnabled, false);
  assert.equal(settings.conversationHistoryContextEnabled, false);
  assert.equal(settings.googleWorkspaceReadAccessEnabled, false);
  assert.equal(settings.voiceFeaturesEnabled, false);
  assert.equal(settings.dataExportEnabled, false);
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
