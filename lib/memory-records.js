"use strict";

const SOURCES = new Set(["operator","meeting","email","research","project","import"]);
const IMPORTANCE = new Set(["normal","high","critical"]);
const TAG_PATTERN = /^[\p{L}\p{N}_ -]{1,24}$/u;
const SENSITIVE_PATTERN = /(?:password|passphrase|otp|one[- ]time code|api[_ -]?key|secret|access[_ -]?token|refresh[_ -]?token|private[_ -]?key)\s*[:=]/i;

function cleanText(value, max) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "";
}

function normalizeTags(value) {
  const list = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
  const tags = [];
  for (const raw of list.slice(0, 16)) {
    const tag = cleanText(String(raw), 24).toLocaleLowerCase();
    if (tag && TAG_PATTERN.test(tag) && !tags.includes(tag)) tags.push(tag);
    if (tags.length === 8) break;
  }
  return tags;
}

function validateMemoryInput(input, { partial = false } = {}) {
  const data = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const result = {};
  if (!partial || Object.hasOwn(data, "content")) {
    if (typeof data.content !== "string" || data.content.trim().length < 2 || data.content.length > 2000) return { error: "Memory must be 2–2000 characters" };
    if (SENSITIVE_PATTERN.test(data.content)) return { error: "Do not save passwords, tokens, API keys, or OTPs in memory" };
    result.content = data.content.trim();
  }
  if (!partial || Object.hasOwn(data, "category")) {
    if (!["preference","project","fact","reminder"].includes(data.category)) return { error: "Invalid memory category" };
    result.category = data.category;
  }
  for (const [field,max] of [["title",100],["context",600],["sourceRef",120]]) {
    if (!partial || Object.hasOwn(data, field)) {
      if (data[field] !== undefined && typeof data[field] !== "string") return { error: "Invalid " + field };
      result[field] = cleanText(data[field] || "", max);
      if (SENSITIVE_PATTERN.test(result[field])) return { error: "Do not save credential-like values in memory metadata" };
    }
  }
  if (!partial || Object.hasOwn(data, "source")) {
    const source = data.source || "operator";
    if (!SOURCES.has(source)) return { error: "Invalid memory source" };
    result.source = source;
  }
  if (!partial || Object.hasOwn(data, "importance")) {
    const importance = data.importance || "normal";
    if (!IMPORTANCE.has(importance)) return { error: "Invalid memory importance" };
    result.importance = importance;
  }
  if (!partial || Object.hasOwn(data, "tags")) {
    const rawTags = Array.isArray(data.tags) ? data.tags : typeof data.tags === "string" ? data.tags.split(",") : [];
    if (rawTags.some(tag => SENSITIVE_PATTERN.test(String(tag)))) return { error: "Do not save credential-like values in memory tags" };
    result.tags = normalizeTags(data.tags);
  }
  if (!partial || Object.hasOwn(data, "pinned")) {
    if (data.pinned !== undefined && typeof data.pinned !== "boolean") return { error: "Pinned must be true or false" };
    result.pinned = data.pinned === true;
  }
  return { value: result };
}

function buildMemoryStats(memories) {
  const items = Array.isArray(memories) ? memories : [];
  const active = items.filter(item => !item.archivedAt);
  const archived = items.filter(item => !!item.archivedAt);
  const byCategory = {};
  for (const item of active) byCategory[item.category] = (byCategory[item.category] || 0) + 1;
  return {
    total: active.length,
    archived: archived.length,
    pinned: active.filter(item => item.pinned).length,
    highImportance: active.filter(item => ["high","critical"].includes(item.importance)).length,
    byCategory,
    latestUpdatedAt: active.reduce((latest,item) => !latest || Date.parse(item.updatedAt || item.createdAt) > Date.parse(latest) ? (item.updatedAt || item.createdAt) : latest, null)
  };
}

function normalizeContent(value) {
  return String(value || "").normalize("NFKC").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
}

function duplicateCandidates(memories, { limit = 50 } = {}) {
  const items = (Array.isArray(memories) ? memories : []).filter(item => item && !item.archivedAt && typeof item.content === "string").slice(0, 500);
  const pairs = [];
  for (let i = 0; i < items.length; i++) {
    const left = items[i], a = normalizeContent(left.content);
    if (a.length < 3) continue;
    const aTokens = new Set(a.split(" "));
    for (let j = i + 1; j < items.length; j++) {
      const right = items[j], b = normalizeContent(right.content);
      if (b.length < 3 || left.category !== right.category) continue;
      const bTokens = new Set(b.split(" "));
      let overlap = 0;
      for (const token of aTokens) if (bTokens.has(token)) overlap++;
      const similarity = a === b ? 1 : overlap / Math.max(1, new Set([...aTokens, ...bTokens]).size);
      if (similarity >= 0.82) pairs.push({
        first: { id: left.id, title: left.title || "", category: left.category, createdAt: left.createdAt || null },
        second: { id: right.id, title: right.title || "", category: right.category, createdAt: right.createdAt || null },
        similarity: Number(similarity.toFixed(2)),
        reason: similarity === 1 ? "same_normalized_content" : "high_content_similarity"
      });
    }
  }
  return pairs.sort((a,b) => b.similarity - a.similarity).slice(0, Math.max(1, Math.min(100, Number(limit) || 50)));
}

module.exports = { SOURCES, IMPORTANCE, normalizeTags, validateMemoryInput, buildMemoryStats, normalizeContent, duplicateCandidates };
