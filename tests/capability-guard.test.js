"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const guard = require("../lib/capability-guard");

test("unknown capability is denied before an internal operation is invoked", async () => {
  let invoked = false;
  const result = await guard.runAuthorizedCapability("shell.execute", {}, async () => {
    invoked = true;
    return "should never run";
  });
  assert.equal(result.allowed, false);
  assert.equal(result.executed, false);
  assert.equal(result.mode, "deny_by_default");
  assert.equal(result.executionEnabled, false);
  assert.equal(invoked, false);
});

test("approval-required actions cannot execute from an approval flag alone", async () => {
  for (const id of ["gmail.send", "gmail.modify", "whatsapp.send", "calendar.write", "youtube.publish", "files.delete_permanently"]) {
    let invoked = false;
    const result = await guard.runAuthorizedCapability(id, {
      approved: true,
      approvalStatus: "approved",
      approvalId: "untrusted-client-value"
    }, async () => { invoked = true; });
    assert.equal(result.allowed, false, id);
    assert.equal(result.executed, false, id);
    assert.equal(result.mode, "approval_required", id);
    assert.equal(result.requiresApproval, true, id);
    assert.equal(invoked, false, id);
  }
});

test("money transfer and real trading remain hard blocked regardless of approval", async () => {
  for (const id of ["money.transfer", "trading.execute", "trading.real_execute"]) {
    let invoked = false;
    const result = await guard.runAuthorizedCapability(id, {
      approved: true,
      approvalStatus: "approved"
    }, async () => { invoked = true; });
    assert.equal(result.allowed, false, id);
    assert.equal(result.executed, false, id);
    assert.equal(result.mode, "hard_deny", id);
    assert.equal(invoked, false, id);
  }
});

test("Google metadata reads require explicit privacy opt-in before provider operation", async () => {
  let invoked = false;
  const denied = await guard.runAuthorizedCapability("gmail.read_metadata", {
    privacySettings: { googleWorkspaceReadAccessEnabled: false }
  }, async () => { invoked = true; });
  assert.equal(denied.allowed, false);
  assert.equal(denied.executed, false);
  assert.equal(invoked, false);

  const allowed = await guard.runAuthorizedCapability("gmail.read_metadata", {
    privacySettings: { googleWorkspaceReadAccessEnabled: true }
  }, async () => { invoked = true; return { count: 3 }; });
  assert.equal(allowed.allowed, true);
  assert.equal(allowed.executed, true);
  assert.equal(allowed.executionEnabled, false);
  assert.deepEqual(allowed.value, { count: 3 });
  assert.equal(invoked, true);
});

test("authorization guard rejects a missing operation instead of silently succeeding", async () => {
  await assert.rejects(() => guard.runAuthorizedCapability("system.health", {}, null), {
    name: "TypeError"
  });
});

test("authorization decision is fail-closed for empty and malformed identifiers", () => {
  for (const id of ["", null, {}, "not.registered"]) {
    const result = guard.authorizeCapability(id);
    assert.equal(result.allowed, false);
    assert.equal(result.executionEnabled, false);
  }
});
