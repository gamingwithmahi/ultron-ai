"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const policy = require("../lib/request-body-policy");

test("keeps the default JSON request limit small", () => {
  assert.equal(policy.DEFAULT_JSON_LIMIT, "32kb");
});

test("allows the larger JSON limit only for coding proposal creation", () => {
  assert.equal(policy.isLargeCodingProposalRequest("POST", "/api/coding-agent/proposals"), true);
  assert.equal(policy.isLargeCodingProposalRequest("POST", "/api/coding-agent/proposals/"), true);
  assert.equal(policy.isLargeCodingProposalRequest("GET", "/api/coding-agent/proposals"), false);
  assert.equal(policy.isLargeCodingProposalRequest("POST", "/api/coding-agent/proposals/other"), false);
  assert.equal(policy.isLargeCodingProposalRequest("POST", "/api/approvals"), false);
  assert.equal(policy.isLargeCodingProposalRequest("POST", "/api/coding-agent/proposals?large=true"), false);
});

test("does not widen limits for case or path-prefix lookalikes", () => {
  assert.equal(policy.isLargeCodingProposalRequest("POST", "/API/coding-agent/proposals"), false);
  assert.equal(policy.isLargeCodingProposalRequest("POST", "/api/coding-agent/proposals-extra"), false);
});
