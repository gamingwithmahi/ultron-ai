"use strict";

const POLICY_VERSION = "1.1.0";

const DEFINITIONS = Object.freeze([
  { id: "system.health", label: "System health", mode: "read_only", defaultAllowed: true, reason: "Read-only operational status." },
  { id: "audit.read", label: "Audit trail", mode: "read_only", defaultAllowed: true, reason: "Read-only review of recorded security events." },
  { id: "tasks.read", label: "Task review", mode: "operator_controlled", defaultAllowed: true, reason: "Read operator-managed task records." },
  { id: "tasks.manage", label: "Task management", mode: "operator_controlled", defaultAllowed: true, reason: "Changes are limited to the authenticated operator's ULTRON workspace." },
  { id: "memory.read", label: "Memory review", mode: "operator_controlled", defaultAllowed: true, reason: "Read only operator-managed memory records." },
  { id: "memory.manage", label: "Memory management", mode: "operator_controlled", defaultAllowed: true, reason: "Changes require an authenticated operator action." },
  { id: "gmail.read_metadata", label: "Gmail metadata read", mode: "privacy_opt_in", privacyKey: "googleWorkspaceReadAccessEnabled", defaultAllowed: false, reason: "Requires explicit Google Workspace read-access opt-in and a connected provider." },
  { id: "calendar.read_events", label: "Calendar event read", mode: "privacy_opt_in", privacyKey: "googleWorkspaceReadAccessEnabled", defaultAllowed: false, reason: "Requires explicit Google Workspace read-access opt-in and a connected provider." }
]);

// These actions are reviewable only after a future, separately audited execution
// design is implemented. A review approval is NOT an execution authorization.
const APPROVAL_REQUIRED = Object.freeze([
  { id: "gmail.send", label: "Send email", reason: "A separate, exact-action approval is required; no email executor is enabled." },
  { id: "gmail.modify", label: "Modify or delete email", reason: "A separate, exact-action approval is required; Gmail mutation scopes and endpoints are not enabled." },
  { id: "whatsapp.send", label: "Send WhatsApp message", reason: "A separate, exact-message approval is required; no WhatsApp sender is enabled." },
  { id: "calendar.write", label: "Create or modify calendar events", reason: "A separate, exact-event approval is required; Calendar remains read-only." },
  { id: "youtube.publish", label: "Publish YouTube content", reason: "A separate, exact-content approval is required; publishing is not enabled." },
  { id: "files.delete_permanently", label: "Permanently delete external files", reason: "A separate, exact-file approval is required; destructive external actions are not enabled." },
  { id: "files.delete_permanent", label: "Permanently delete external files (legacy alias)", reason: "Legacy alias; a separate, exact-file approval is required and execution is not enabled." }
]);

// Financial actions remain hard-blocked by the operator's explicit instruction.
const HARD_DENY = Object.freeze([
  { id: "money.transfer", label: "Transfer money", reason: "Money movement is prohibited by the current operator safety policy." },
  { id: "trading.execute", label: "Execute real trade", reason: "Real-money broker execution is disabled; simulation only." },
  { id: "trading.real_execute", label: "Execute real trade (legacy alias)", reason: "Real-money broker execution is disabled; simulation only." }
]);

function evaluateCapability(id, context = {}) {
  const hardDenied = HARD_DENY.find(item => item.id === id);
  if (hardDenied) return { id, allowed: false, mode: "hard_deny", status: "blocked", requiresApproval: false, executionEnabled: false, reason: hardDenied.reason };

  const approvalRequired = APPROVAL_REQUIRED.find(item => item.id === id);
  if (approvalRequired) return { id, allowed: false, mode: "approval_required", status: "approval_required", requiresApproval: true, executionEnabled: false, reason: approvalRequired.reason };

  const definition = DEFINITIONS.find(item => item.id === id);
  if (!definition) return { id: String(id || "unknown"), allowed: false, mode: "deny_by_default", status: "blocked", requiresApproval: true, executionEnabled: false, reason: "Unknown capabilities are denied by default." };

  if (definition.privacyKey && !(context.privacySettings && context.privacySettings[definition.privacyKey] === true)) {
    return { id, allowed: false, mode: definition.mode, status: "privacy_opt_in_required", requiresApproval: false, executionEnabled: false, reason: "Disabled until the operator explicitly enables the required privacy setting." };
  }
  return { id, allowed: definition.privacyKey ? true : definition.defaultAllowed, mode: definition.mode, status: definition.privacyKey ? "available_with_privacy_opt_in" : "available", requiresApproval: false, executionEnabled: false, reason: definition.reason };
}

function buildCapabilityMatrix(context = {}) {
  const available = DEFINITIONS.map(item => ({ ...item, ...evaluateCapability(item.id, context) }));
  const approval = APPROVAL_REQUIRED.map(item => ({ ...item, ...evaluateCapability(item.id, context) }));
  const denied = HARD_DENY.map(item => ({ ...item, ...evaluateCapability(item.id, context) }));
  return {
    policyVersion: POLICY_VERSION,
    default: "deny",
    generatedAt: new Date().toISOString(),
    capabilities: [...available, ...approval, ...denied],
    safety: {
      externalExecutionEnabled: false,
      approvalCanEnableExecution: false,
      approvalRequiredActionsAreExecutable: false,
      gmailSendingEnabled: false,
      gmailMutationEnabled: false,
      whatsappSendingEnabled: false,
      calendarWritingEnabled: false,
      youtubePublishingEnabled: false,
      permanentFileDeletionEnabled: false,
      moneyTransferEnabled: false,
      realTradingEnabled: false
    }
  };
}

module.exports = { POLICY_VERSION, DEFINITIONS, APPROVAL_REQUIRED, HARD_DENY, evaluateCapability, buildCapabilityMatrix };
