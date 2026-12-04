"use strict";

const DEFAULT_PRIVACY_SETTINGS = Object.freeze({
  memoryStorageEnabled: false,
  agentLearningMemoryEnabled: false,
  assistantMemoryContextEnabled: false,
  taskAndApprovalContextEnabled: false,
  conversationHistoryContextEnabled: false,
  googleWorkspaceReadAccessEnabled: false,
  googleWorkspaceSendAccessEnabled: false,
  voiceFeaturesEnabled: false,
  computerVisionEnabled: false,
  screenContextRelayEnabled: false,
  dataExportEnabled: false
});

const KEYS = Object.freeze(Object.keys(DEFAULT_PRIVACY_SETTINGS));

function normalizePrivacySettings(value) {
  const input = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  return Object.fromEntries(KEYS.map(key => [
    key,
    typeof input[key] === "boolean" ? input[key] : DEFAULT_PRIVACY_SETTINGS[key]
  ]));
}

function validatePrivacySettings(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { error: "Privacy settings must be an object." };
  }
  const unknown = Object.keys(value).filter(key => !KEYS.includes(key));
  if (unknown.length) return { error: "Unknown privacy setting: " + unknown[0] };
  const missing = KEYS.filter(key => typeof value[key] !== "boolean");
  if (missing.length) return { error: "Every privacy setting must be explicitly true or false." };
  return { value: normalizePrivacySettings(value) };
}

function validateContextSources({ settings, voiceInput = false, screenContextRelay = false } = {}) {
  const privacy = normalizePrivacySettings(settings);
  if (voiceInput === true && !privacy.voiceFeaturesEnabled) {
    return { ok: false, code: "PRIVACY_VOICE_DISABLED", error: "Voice features are disabled in Privacy Controls." };
  }
  if (screenContextRelay === true && !privacy.screenContextRelayEnabled) {
    return { ok: false, code: "PRIVACY_SCREEN_CONTEXT_DISABLED", error: "Android screen context relay is disabled in Privacy Controls." };
  }
  return { ok: true };
}

function buildAssistantInputs({ settings, messages, memories, tasks, approvals } = {}) {
  const privacy = normalizePrivacySettings(settings);
  const safeMessages = Array.isArray(messages) ? messages : [];
  return {
    messages: privacy.conversationHistoryContextEnabled
      ? safeMessages
      : safeMessages.slice(-1),
    memories: privacy.assistantMemoryContextEnabled && Array.isArray(memories) ? memories : [],
    tasks: privacy.taskAndApprovalContextEnabled && Array.isArray(tasks) ? tasks : [],
    approvals: privacy.taskAndApprovalContextEnabled && Array.isArray(approvals) ? approvals : []
  };
}

module.exports = {
  DEFAULT_PRIVACY_SETTINGS,
  normalizePrivacySettings,
  validatePrivacySettings,
  buildAssistantInputs
};
