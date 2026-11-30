"use strict";

const MAX_QUERY_LENGTH = 240;
const MAX_RESULTS = 8;
const SEARCH_ENDPOINT = "https://api.search.brave.com/res/v1/web/search";
const TRUSTED_HOST_SUFFIXES = [".gov", ".gov.uk", ".gov.bd", ".edu", ".edu.bd", ".who.int", ".europa.eu"];

function cleanText(value, max = 500) {
  return String(value || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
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
    claimReview: buildClaimReview(sources),
    limitations: [
      "Search snippets are leads, not verified full-text evidence.",
      "Publication dates are shown only when supplied and parseable by the search provider.",
      "Sources may be incomplete, biased, outdated, or mutually dependent.",
      "Research is read-only; no external action is executed."
    ],
    executionEnabled: false
  };
}


const STOP_WORDS = new Set(("about after again against also among another because before being between both could does doing during each few from further had has have having here into itself just more most other our out over same should some such than that the their them then there these they this those through under until very was were what when where which while who will with would your").split(" "));
const NEGATIONS = new Set(["not", "no", "never", "without", "neither", "nor", "cannot", "isnt", "wasnt", "doesnt", "didnt"]);
const CONTRASTS = [{a:"increase",b:"decrease"},{a:"rise",b:"fall"},{a:"higher",b:"lower"},{a:"grow",b:"shrink"},{a:"approve",b:"reject"},{a:"safe",b:"unsafe"},{a:"effective",b:"ineffective"},{a:"legal",b:"illegal"},{a:"support",b:"oppose"}];

function tokenize(text) {
  return cleanText(text, 2000).toLowerCase().match(/[a-z0-9]{3,}/g)?.filter(token => !STOP_WORDS.has(token)) || [];
}

function sentenceCandidates(sources, maxClaims = 12) {
  const seen = new Set();
  const candidates = [];
  for (const source of sources) {
    const sentences = cleanText(source.excerpt, 1200).split(/(?<=[.!?])\\s+/);
    for (const sentence of sentences) {
      const text = cleanText(sentence, 300);
      const tokens = tokenize(text);
      if (text.length < 35 || tokens.length < 6 || tokens.length > 42) continue;
      const key = tokens.slice().sort().join(" ");
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push({ text, tokens: [...new Set(tokens)], sourceUrl: source.url, sourceDomain: source.domain });
      if (candidates.length >= maxClaims) return candidates;
    }
  }
  return candidates;
}

function hasNegation(tokens) {
  return tokens.some(token => NEGATIONS.has(token));
}

function contrastPair(tokensA, tokensB) {
  for (const pair of CONTRASTS) {
    if ((tokensA.includes(pair.a) && tokensB.includes(pair.b)) || (tokensA.includes(pair.b) && tokensB.includes(pair.a))) return pair;
  }
  return null;
}

function compareClaims(a, b) {
  const left = new Set(a.tokens);
  const right = new Set(b.tokens);
  const intersection = [...left].filter(token => right.has(token)).length;
  const union = new Set([...left, ...right]).size || 1;
  const overlap = intersection / union;
  const contrast = contrastPair([...left], [...right]);
  const negationDiffers = hasNegation([...left]) !== hasNegation([...right]);
  return { overlap: Number(overlap.toFixed(3)), potentiallyContradictory: overlap >= 0.25 && (Boolean(contrast) || negationDiffers) };
}

function buildClaimReview(sources) {
  const candidates = sentenceCandidates(sources);
  const claims = candidates.map((candidate, index) => {
    const related = candidates.map((other, otherIndex) => {
      if (otherIndex === index || other.sourceDomain === candidate.sourceDomain) return null;
      const comparison = compareClaims(candidate, other);
      return comparison.overlap >= 0.22 ? { sourceDomain: other.sourceDomain, sourceUrl: other.sourceUrl, overlap: comparison.overlap, potentiallyContradictory: comparison.potentiallyContradictory } : null;
    }).filter(Boolean);
    const contradictions = related.filter(item => item.potentiallyContradictory);
    return {
      id: "claim-" + (index + 1),
      text: candidate.text,
      originDomain: candidate.sourceDomain,
      originUrl: candidate.sourceUrl,
      relatedSourceCount: related.length,
      relatedSources: related.slice(0, 4),
      status: contradictions.length ? "potential_conflict" : related.length ? "possible_corroboration" : "single_source_unverified",
      reviewRequired: true
    };
  });
  return {
    claims,
    summary: {
      candidateClaimCount: claims.length,
      possibleCorroborationCount: claims.filter(item => item.status === "possible_corroboration").length,
      potentialConflictCount: claims.filter(item => item.status === "potential_conflict").length,
      singleSourceCount: claims.filter(item => item.status === "single_source_unverified").length
    },
    method: "Heuristic sentence extraction and lexical overlap only. This does not establish semantic agreement, contradiction, or truth; human review and primary-source inspection are required."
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
  buildEvidenceAssessment, buildClaimReview, sentenceCandidates, compareClaims, buildResearchPack, buildSearchUrl
};
