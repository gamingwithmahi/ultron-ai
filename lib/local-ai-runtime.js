"use strict";

const { assertLocalHttpUrl } = require("./offline-policy");

const DEFAULT_TIMEOUT_MS = 120000;

function createLocalAiRuntime(options = {}) {
  const endpoint = assertLocalHttpUrl(options.baseUrl || process.env.ULTRON_OLLAMA_URL || "http://127.0.0.1:11434");
  const model = String(options.model || process.env.ULTRON_LOCAL_MODEL || "").trim();
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const timeoutMs = Math.max(1000, Math.min(Number(options.timeoutMs) || DEFAULT_TIMEOUT_MS, 300000));
  if (!model) throw new Error("ULTRON_LOCAL_MODEL or options.model is required");
  if (typeof fetchImpl !== "function") throw new Error("This Node.js runtime does not provide fetch");

  async function chat(messages, opts = {}) {
    if (!Array.isArray(messages) || messages.length === 0) throw new Error("At least one message is required");
    const normalized = messages.slice(-30).map(message => {
      if (!message || !["system", "user", "assistant"].includes(message.role) || typeof message.content !== "string") throw new Error("Invalid chat message");
      return { role: message.role, content: message.content.replace(/\u0000/g, "").slice(0, 12000) };
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(new URL("/api/chat", endpoint), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model, messages: normalized, stream: false, options: { temperature: Number.isFinite(opts.temperature) ? opts.temperature : 0.3 } }),
        signal: controller.signal
      });
      if (!response.ok) throw new Error("Local model runtime returned HTTP " + response.status);
      const payload = await response.json();
      const content = payload && payload.message && payload.message.content;
      if (typeof content !== "string" || !content.trim()) throw new Error("Local model returned an empty response");
      return { text: content.trim(), model, provider: "ollama-local", done: payload.done === true };
    } finally { clearTimeout(timer); }
  }

  async function health() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(timeoutMs, 5000));
    try {
      const response = await fetchImpl(new URL("/api/tags", endpoint), { method: "GET", signal: controller.signal });
      if (!response.ok) return { ok: false, status: response.status };
      const payload = await response.json();
      const models = Array.isArray(payload.models) ? payload.models.map(item => item && item.name).filter(Boolean) : [];
      return { ok: true, model, installed: models.includes(model), models };
    } finally { clearTimeout(timer); }
  }

  return Object.freeze({ chat, health, model, endpoint: endpoint.origin });
}

module.exports = { createLocalAiRuntime };
