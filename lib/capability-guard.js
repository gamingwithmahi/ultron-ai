"use strict";

const policy = require("./capability-policy");

/**
 * Central authorization decision for internal agent/provider operations.
 * Keep this check immediately before any provider/tool invocation.
 * This module does not create external-action executors or elevate approval records.
 */
function authorizeCapability(capabilityId, context = {}) {
  const decision = policy.evaluateCapability(capabilityId, context);
  return {
    allowed: decision.allowed === true,
    id: decision.id,
    mode: decision.mode,
    requiresApproval: decision.requiresApproval,
    executionEnabled: false,
    reason: decision.reason
  };
}

async function runAuthorizedCapability(capabilityId, context, operation) {
  if (typeof operation !== "function") {
    throw new TypeError("A capability operation function is required.");
  }
  const authorization = authorizeCapability(capabilityId, context);
  if (!authorization.allowed) {
    return { ...authorization, executed: false };
  }
  const value = await operation();
  return { ...authorization, executed: true, value };
}

module.exports = { authorizeCapability, runAuthorizedCapability };
