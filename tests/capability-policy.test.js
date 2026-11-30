"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const policy = require("../lib/capability-policy");

test("unknown capabilities are denied by default", () => {
  const result = policy.evaluateCapability("shell.execute");
  assert.equal(result.allowed, false);
  assert.equal(result.mode, "deny_by_default");
  assert.equal(result.executionEnabled, false);
});

test("approved-action capabilities are visibly approval-required but never executable", () => {
  const ids = ["gmail.send", "gmail.modify", "whatsapp.send", "calendar.write", "youtube.publish", "files.delete_permanently", "files.delete_permanent"];
  for (const id of ids) {
    const result = policy.evaluateCapability(id, { approved: true, approvalStatus: "approved", privacySettings: { googleWorkspaceReadAccessEnabled: true } });
    assert.equal(result.allowed, false, id);
    assert.equal(result.executionEnabled, false, id);
    assert.equal(result.requiresApproval, true, id);
    assert.equal(result.mode, "approval_required", id);
    assert.equal(result.status, "approval_required", id);
  }
});

test("money transfer and real trading remain hard blocked even if approval is supplied", () => {
  for (const id of ["money.transfer", "trading.execute", "trading.real_execute"]) {
    const result = policy.evaluateCapability(id, { approved: true, approvalStatus: "approved" });
    assert.equal(result.allowed, false, id);
    assert.equal(result.executionEnabled, false, id);
    assert.equal(result.requiresApproval, false, id);
    assert.equal(result.mode, "hard_deny", id);
    assert.equal(result.status, "blocked", id);
  }
});

test("Google read access requires explicit privacy opt-in", () => {
  assert.equal(policy.evaluateCapability("gmail.read_metadata").allowed, false);
  assert.equal(policy.evaluateCapability("calendar.read_events").allowed, false);
  const context = { privacySettings: { googleWorkspaceReadAccessEnabled: true } };
  assert.equal(policy.evaluateCapability("gmail.read_metadata", context).allowed, true);
  assert.equal(policy.evaluateCapability("calendar.read_events", context).allowed, true);
});

test("safe workspace capabilities are operator controlled and never external executors", () => {
  for (const id of ["system.health", "audit.read", "tasks.read", "tasks.manage", "memory.read", "memory.manage"]) {
    const result = policy.evaluateCapability(id);
    assert.equal(result.allowed, true, id);
    assert.equal(result.executionEnabled, false, id);
  }
});

test("capability matrix publishes all fail-closed safety invariants", () => {
  const matrix = policy.buildCapabilityMatrix();
  assert.equal(matrix.default, "deny");
  assert.equal(matrix.safety.externalExecutionEnabled, false);
  assert.equal(matrix.safety.approvalCanEnableExecution, false);
  assert.equal(matrix.safety.approvalRequiredActionsAreExecutable, false);
  assert.equal(matrix.safety.gmailSendingEnabled, false);
  assert.equal(matrix.safety.gmailMutationEnabled, false);
  assert.equal(matrix.safety.whatsappSendingEnabled, false);
  assert.equal(matrix.safety.calendarWritingEnabled, false);
  assert.equal(matrix.safety.youtubePublishingEnabled, false);
  assert.equal(matrix.safety.permanentFileDeletionEnabled, false);
  assert.equal(matrix.safety.moneyTransferEnabled, false);
  assert.equal(matrix.safety.realTradingEnabled, false);
});
