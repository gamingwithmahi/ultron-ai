"use strict";

// Informational defaults only. Operators must review each model's licence and resource needs.
const LOCAL_MODELS = Object.freeze({
  "qwen2.5:3b": { class: "small", intendedUse: ["chat", "planning"], approximateRamGb: 4 },
  "qwen2.5:7b": { class: "medium", intendedUse: ["chat", "coding", "planning"], approximateRamGb: 8 },
  "llama3.2:3b": { class: "small", intendedUse: ["chat"], approximateRamGb: 4 },
  "gemma3:4b": { class: "small", intendedUse: ["chat", "vision"], approximateRamGb: 6 }
});
function getModelProfile(name) { return LOCAL_MODELS[String(name || "")] || null; }
module.exports = { LOCAL_MODELS, getModelProfile };
