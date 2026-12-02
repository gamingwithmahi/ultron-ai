"use strict";

const VERSION = "1.0.0";
const ACTIONS = Object.freeze([
  { id: "telemetry.read", risk: "low", mode: "read_only", description: "Read host telemetry exposed by the connected device agent." },
  { id: "app.open", risk: "low", mode: "operator_controlled", description: "Open an explicitly selected application through a local device agent." },
  { id: "volume.set", risk: "low", mode: "operator_controlled", description: "Set device media volume within operating-system limits." },
  { id: "brightness.set", risk: "low", mode: "operator_controlled", description: "Set screen brightness within operating-system limits." },
  { id: "file.search", risk: "low", mode: "operator_controlled", description: "Search within an operator-selected permitted directory." },
  { id: "file.create", risk: "medium", mode: "approval_required", description: "Create a file in an explicitly selected permitted directory." },
  { id: "file.edit", risk: "medium", mode: "approval_required", description: "Edit an explicitly selected file after preview and backup." },
  { id: "shell.execute", risk: "critical", mode: "approval_required", description: "Shell execution is disabled until a sandboxed local executor is separately reviewed." },
  { id: "process.kill", risk: "high", mode: "approval_required", description: "Process termination can cause data loss or service interruption." },
  { id: "file.delete", risk: "high", mode: "approval_required", description: "Deletion requires exact path review and a recoverability check." },
  { id: "gui.interact", risk: "high", mode: "approval_required", description: "GUI clicks and typing can submit forms or trigger irreversible actions." },
  { id: "sensor.camera", risk: "high", mode: "explicit_consent", description: "Camera access must be started by the operator and visibly indicated." },
  { id: "sensor.microphone", risk: "high", mode: "explicit_consent", description: "Microphone access must be started by the operator and visibly indicated." },
  { id: "sensor.location", risk: "high", mode: "explicit_consent", description: "Location access requires a purpose-specific opt-in." },
  { id: "device.remote_control", risk: "critical", mode: "approval_required", description: "Remote device control requires paired-device identity and per-action approval." },
  { id: "actuator.set", risk: "critical", mode: "approval_required", description: "Physical actuators require independent hardware interlocks and bounded commands." },
  { id: "power.off", risk: "critical", mode: "approval_required", description: "Power-off is disruptive and must be manually confirmed on the target device." },
  { id: "money.transfer", risk: "blocked", mode: "hard_deny", description: "Money transfers are prohibited by the operator safety policy." },
  { id: "trading.real_execute", risk: "blocked", mode: "hard_deny", description: "Real-money trading is prohibited; simulation only." }
]);
const HARD_DENY = new Set(["money.transfer", "trading.real_execute"]);
const APPROVAL = new Set(["file.create", "file.edit", "shell.execute", "process.kill", "file.delete", "gui.interact", "device.remote_control", "actuator.set", "power.off"]);

function normalizeControlState(value = {}) {
  return {
    emergencyStop: value.emergencyStop === true,
    changedAt: typeof value.changedAt === "string" ? value.changedAt : null,
    changedBy: typeof value.changedBy === "string" ? value.changedBy.slice(0, 80) : null,
    reason: typeof value.reason === "string" ? value.reason.slice(0, 240) : null
  };
}
function evaluateRequest({ action, target = "", args = {}, state = {} } = {}) {
  const item = ACTIONS.find(entry => entry.id === action);
  const normalized = normalizeControlState(state);
  if (!item) return { action: String(action || "unknown").slice(0, 80), allowed: false, status: "blocked_unknown", risk: "critical", requiresApproval: true, executionEnabled: false, reason: "Unknown device actions are denied by default." };
  if (HARD_DENY.has(item.id)) return { action: item.id, allowed: false, status: "hard_blocked", risk: item.risk, requiresApproval: false, executionEnabled: false, reason: item.description };
  if (normalized.emergencyStop && item.id !== "telemetry.read") return { action: item.id, allowed: false, status: "emergency_stopped", risk: item.risk, requiresApproval: item.mode === "approval_required", executionEnabled: false, reason: "Emergency Stop is active. Device-control requests are suspended." };
  const safeTarget = String(target || "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 240);
  if (item.mode !== "read_only" && !safeTarget) return { action: item.id, allowed: false, status: "target_required", risk: item.risk, requiresApproval: item.mode === "approval_required", executionEnabled: false, reason: "An explicit target is required before this request can be reviewed." };
  const boundedArgs = args && typeof args === "object" && !Array.isArray(args) ? Object.keys(args).slice(0, 12).reduce((out, key) => { if (/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(key) && ["string","number","boolean"].includes(typeof args[key])) out[key] = typeof args[key] === "string" ? args[key].slice(0, 120) : args[key]; return out; }, {}) : {};
  const approval = APPROVAL.has(item.id) || item.mode === "explicit_consent";
  return { action: item.id, allowed: true, status: approval ? "review_required" : "proposal_only", risk: item.risk, requiresApproval: approval, target: safeTarget, args: boundedArgs, executionEnabled: false, reason: item.description + " No device executor is connected; this request is recorded as a proposal only." };
}
function buildControlSnapshot(state = {}) {
  const normalized = normalizeControlState(state);
  return {
    version: VERSION,
    emergencyStop: normalized.emergencyStop,
    changedAt: normalized.changedAt,
    changedBy: normalized.changedBy,
    capabilities: ACTIONS.map(item => ({ ...item, enabled: false, executionEnabled: false, status: HARD_DENY.has(item.id) ? "hard_blocked" : item.mode === "read_only" ? "read_only_adapter_required" : "adapter_not_connected" })),
    safety: { defaultDeny: true, shellExecutionEnabled: false, guiAutomationEnabled: false, remoteControlEnabled: false, sensorCaptureEnabled: false, actuatorControlEnabled: false, moneyTransferEnabled: false, realTradingEnabled: false, approvalUnlocksExecution: false, emergencyStopSupported: true }
  };
}
module.exports = { VERSION, ACTIONS, normalizeControlState, evaluateRequest, buildControlSnapshot };
