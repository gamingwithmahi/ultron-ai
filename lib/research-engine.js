"use strict";

const MAX_QUERY_LENGTH = 240;
const MAX_RESULTS = 8;
const SEARCH_ENDPOINT = "https://api.search.brave.com/res/v1/web/search";
const TRUSTED_HOST_SUFFIXES = [".gov", ".gov.uk", ".gov.bd", ".edu", ".edu.bd", ".who.int", ".europa.eu"];

function cleanText(value, max = 500) {
  return String(value || "").replace(/[\\u0000-\\u001f\\u007f]/g, " ").replace(/\\s+/g, " ").trim().slice(0, max);
}

function validateQuery(value) {
  const query = cleanText(value, MAX_QUERY_LENGTH + 1);
  if (query.length < 3) return { ok: false, error: "Research query must contain at least 3 characters." };
  if (query.length > MAX_QUERY_LENGTH) return { ok: false, error: "Research query is too long." };
  return { ok: true, query };
}

function safeHttpUrl(value) {
  try {
    const url = new URL(String(value || ""));
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    if (url.hostname.length > 253 || !url.hostname.includes(".")) return null;
    return url;
  } catch {
    return null;
  }
}

function canonicalUrl(value) {
  const url = safeHttpUrl(value);
  if (!url) return null;
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_.+|fbclid|gclid|ref)$/i.test(key)) url.searchParams.delete(key);
  }
  return url.toString();
}

function sourceAuthority(hostname) {
  const host = hostname.toLowerCase();
  return TRUSTED_HOST_SUFFIXES.some(suffix => host.endsWith(suffix) || host === suffix.slice(1))
    ? "official_or_educational_domain" : "general_web_source";
}

function normalizeResults(results, now = new Date()) {
  const seen = new Set();
  const items = [];
  for (const raw of Array.isArray(results) ? results : []) {
    const url = canonicalUrl(raw && raw.url);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const parsed = new URL(url);
    const publishedAt = raw.page_age || raw.published || raw.published_at || null;
    const publishedTime = publishedAt && Number.isFinite(Date.parse(publishedAt)) ? new Date(publishedAt).toISOString() : null;
    const ageDays = publishedTime ? Math.max(0, (now.getTime() - Date.parse(publishedTime)) / 86400000) : null;
    items.push({
      title: cleanText(raw.title, 180) || "Untitled source",
      url,
      domain: parsed.hostname,
      excerpt: cleanText(raw.description || raw.snippet, 420),
      publishedAt: publishedTime,
      retrievedAt: now.toISOString(),
      authority: sourceAuthority(parsed.hostname),
      freshness: ageDays === null ? "unknown" : ageDays <= 30 ? "recent" : ageDays <= 365 ? "older" : "stale"
    });
    if (items.length >= MAX_RESULTS) break;
  }
  return items;
}

function buildEvidenceAssessment(sources) {
  const domains = new Set(sources.map(source => source.domain));
  const official = sources.filter(source => source.authority === "official_or_educational_domain").length;
  const recent = sources.filter(source => source.freshness === "recent").length;
  let confidence = "low";
  if (sources.length >= 3 && domains.size >= 3 && (official >= 1 || recent >= 2)) confidence = "medium";
  if (sources.length >= 4 && domains.size >= 4 && official >= 2 && recent >= 2) confidence = "high";
  return {
    confidence,
    sourceCount: sources.length,
    independentDomainCount: domains.size,
    officialOrEducationalSourceCount: official,
    recentSourceCount: recent,
    caveat: "Evidence quality is not proof of truth. Open primary sources and verify the specific claim before relying on it."
  };
}

function buildResearchPack({ query, results = [], now = new Date() } = {}) {
  const validation = validateQuery(query);
  if (!validation.ok) return { ok: false, error: validation.error };
  const sources = normalizeResults(results, now);
  return {
    ok: true,
    query: validation.query,
    generatedAt: now.toISOString(),
    sources,
    assessment: buildEvidenceAssessment(sources),
    limitations: [
      "Search snippets are leads, not verified full-text evidence.",
      "Publication dates are shown only when supplied and parseable by the search provider.",
      "Sources may be incomplete, biased, outdated, or mutually dependent.",
      "Research is read-only; no external action is executed."
    ],
    executionEnabled: false
  };
}

function buildSearchUrl(query) {
  const validation = validateQuery(query);
  if (!validation.ok) throw new TypeError(validation.error);
  const url = new URL(SEARCH_ENDPOINT);
  url.searchParams.set("q", validation.query);
  url.searchParams.set("count", String(MAX_RESULTS));
  url.searchParams.set("safesearch", "moderate");
  return url.toString();
}

module.exports = {
  MAX_QUERY_LENGTH, MAX_RESULTS, SEARCH_ENDPOINT,
  validateQuery, safeHttpUrl, canonicalUrl, normalizeResults,
  buildEvidenceAssessment, buildResearchPack, buildSearchUrl
};
