"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const control = require("./system-control");
test("unknown actions are denied by default and never executable", () => {
  const result = control.evaluateRequest({ action: "shell.magic", target: "host" });
  assert.equal(result.allowed, false);
  assert.equal(result.executionEnabled, false);
});
test("safe requests remain proposals until a local adapter exists", () => {
  const result = control.evaluateRequest({ action: "volume.set", target: "paired-phone", args: { level: 30 } });
  assert.equal(result.allowed, true);
  assert.equal(result.status, "proposal_only");
  assert.equal(result.executionEnabled, false);
});
test("destructive and high-impact actions require review", () => {
  for (const action of ["file.delete", "shell.execute", "power.off", "actuator.set"]) {
    const result = control.evaluateRequest({ action, target: "explicit-target" });
    assert.equal(result.requiresApproval, true, action);
    assert.equal(result.executionEnabled, false, action);
  }
});
test("money transfer and real trading stay hard blocked", () => {
  for (const action of ["money.transfer", "trading.real_execute"]) {
    const result = control.evaluateRequest({ action, target: "account" });
    assert.equal(result.allowed, false);
    assert.equal(result.status, "hard_blocked");
  }
});
test("emergency stop suspends every control action except telemetry", () => {
  const state = { emergencyStop: true };
  assert.equal(control.evaluateRequest({ action: "app.open", target: "browser", state }).status, "emergency_stopped");
  assert.equal(control.evaluateRequest({ action: "telemetry.read", state }).allowed, true);
});
test("targets and arguments are bounded and sanitized", () => {
  const result = control.evaluateRequest({ action: "file.search", target: "  /safe\u0000/path  ", args: { query: "x".repeat(500), ignored: { nested: true } } });
  assert.equal(result.target, "/safe/path");
  assert.equal(result.args.query.length, 120);
  assert.equal("ignored" in result.args, false);
});
