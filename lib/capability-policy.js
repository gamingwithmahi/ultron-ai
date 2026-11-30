"use strict";

const POLICY_VERSION = "1.0.0";

const DEFINITIONS = Object.freeze([
  { id: "system.health", label: "System health", mode: "read_only", defaultAllowed: true, reason: "Read-only operational status." },
  { id: "audit.read", label: "Audit trail", mode: "read_only", defaultAllowed: true, reason: "Read-only review of recorded security events." },
  { id: "tasks.read", label: "Task review", mode: "read_only", defaultAllowed: true, reason: "Read operator-managed task records." },
  { id: "tasks.manage", label: "Task management", mode: "operator_controlled", defaultAllowed: true, reason: "Changes are limited to the authenticated operator's ULTRON workspace." },
  { id: "memory.read", label: "Memory review", mode: "operator_controlled", defaultAllowed: true, reason: "Read only operator-managed memory records." },
  { id: "memory.manage", label: "Memory management", mode: "operator_controlled", defaultAllowed: true, reason: "Changes require an authenticated operator action." },
  { id: "gmail.read_metadata", label: "Gmail metadata read", mode: "privacy_opt_in", privacyKey: "googleWorkspaceReadAccessEnabled", defaultAllowed: false, reason: "Requires explicit Google Workspace read-access opt-in and a connected provider." },
  { id: "calendar.read_events", label: "Calendar event read", mode: "privacy_opt_in", privacyKey: "googleWorkspaceReadAccessEnabled", defaultAllowed: false, reason: "Requires explicit Google Workspace read-access opt-in and a connected provider." }
]);

const HARD_DENY = Object.freeze([
  { id: "gmail.send", label: "Send email", reason: "Email sending has no enabled executor in this release." },
  { id: "gmail.modify", label: "Modify or delete email", reason: "Gmail write scopes and mutation endpoints are not enabled." },
  { id: "whatsapp.send", label: "Send WhatsApp message", reason: "WhatsApp sending is disabled; drafts and review designs only." },
  { id: "money.transfer", label: "Transfer money", reason: "Money movement is prohibited by the current operator safety policy." },
  { id: "trading.execute", label: "Execute real trade", reason: "Real-money broker execution is disabled; simulation only." },
  { id: "trading.real_execute", label: "Execute real trade (legacy alias)", reason: "Real-money broker execution is disabled; simulation only." },
  { id: "calendar.write", label: "Create or modify calendar events", reason: "Calendar integration is read-only." },
  { id: "youtube.publish", label: "Publish YouTube content", reason: "Publishing is not enabled; content remains a draft." },
  { id: "files.delete_permanently", label: "Permanently delete external files", reason: "External destructive actions are not enabled." },
  { id: "files.delete_permanent", label: "Permanently delete external files (legacy alias)", reason: "External destructive actions are not enabled." }
]);

function evaluateCapability(id, context = {}) {
  const hardDenied = HARD_DENY.find(item => item.id === id);
  if (hardDenied) return { id, allowed: false, mode: "hard_deny", requiresApproval: true, executionEnabled: false, reason: hardDenied.reason };
  const definition = DEFINITIONS.find(item => item.id === id);
  if (!definition) return { id: String(id || "unknown"), allowed: false, mode: "deny_by_default", requiresApproval: true, executionEnabled: false, reason: "Unknown capabilities are denied by default." };
  if (definition.privacyKey && !(context.privacySettings && context.privacySettings[definition.privacyKey] === true)) {
    return { id, allowed: false, mode: definition.mode, requiresApproval: false, executionEnabled: false, reason: "Disabled until the operator explicitly enables the required privacy setting." };
  }
  return { id, allowed: definition.privacyKey ? true : definition.defaultAllowed, mode: definition.mode, requiresApproval: false, executionEnabled: false, reason: definition.reason };
}

function buildCapabilityMatrix(context = {}) {
  const allowed = DEFINITIONS.map(item => ({ ...item, ...evaluateCapability(item.id, context) }));
  const denied = HARD_DENY.map(item => ({ ...item, ...evaluateCapability(item.id, context) }));
  return {
    policyVersion: POLICY_VERSION,
    default: "deny",
    generatedAt: new Date().toISOString(),
    capabilities: [...allowed, ...denied],
    safety: {
      externalExecutionEnabled: false,
      approvalCanEnableExecution: false,
      gmailSendingEnabled: false,
      whatsappSendingEnabled: false,
      moneyTransferEnabled: false,
      realTradingEnabled: false
    }
  };
}

module.exports = { POLICY_VERSION, DEFINITIONS, HARD_DENY, evaluateCapability, buildCapabilityMatrix };
