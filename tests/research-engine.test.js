"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const research = require("../lib/research-engine");

test("research query validation bounds input and rejects empty or tiny queries", () => {
  assert.equal(research.validateQuery("  ").ok, false);
  assert.equal(research.validateQuery("AI").ok, false);
  assert.equal(research.validateQuery("  Bangladesh technology policy  ").query, "Bangladesh technology policy");
  assert.equal(research.validateQuery("x".repeat(241)).ok, false);
});

test("source normalization rejects unsafe URLs and deduplicates tracking variants", () => {
  const sources = research.normalizeResults([
    { title: "One", url: "https://example.com/article?utm_source=x" },
    { title: "Duplicate", url: "https://example.com/article" },
    { title: "HTTP", url: "http://example.org/a" },
    { title: "Credentials", url: "https://user:pass@example.net/a" },
    { title: "Port", url: "https://example.net:8443/a" }
  ], new Date("2026-11-30T00:00:00Z"));
  assert.equal(sources.length, 1);
  assert.equal(sources[0].url, "https://example.com/article");
  assert.equal(sources[0].domain, "example.com");
});

test("evidence assessment reports confidence conservatively and exposes unknown dates", () => {
  const now = new Date("2026-11-30T00:00:00Z");
  const pack = research.buildResearchPack({
    query: "Bangladesh public digital services",
    now,
    results: [
      { title: "A", url: "https://a.gov.bd/a", description: "Official", page_age: "2026-11-25T00:00:00Z" },
      { title: "B", url: "https://b.gov/a", description: "Official", page_age: "2026-11-20T00:00:00Z" },
      { title: "C", url: "https://c.edu.bd/a", description: "Education", page_age: "2026-11-18T00:00:00Z" },
      { title: "D", url: "https://d.example/a", description: "Other", page_age: "2025-01-01T00:00:00Z" }
    ]
  });
  assert.equal(pack.assessment.confidence, "high");
  assert.equal(pack.sources[3].freshness, "stale");
  assert.equal(pack.executionEnabled, false);
});

test("missing dates are not invented and no-source packs remain low confidence", () => {
  const pack = research.buildResearchPack({ query: "Current technology trends", now: new Date("2026-11-30T00:00:00Z"), results: [{ url: "https://example.com/a" }] });
  assert.equal(pack.sources[0].publishedAt, null);
  assert.equal(pack.sources[0].freshness, "unknown");
  assert.equal(pack.assessment.confidence, "low");
});

test("search URL is fixed to the provider endpoint and encodes only a validated query", () => {
  const url = new URL(research.buildSearchUrl("safe research query"));
  assert.equal(url.origin + url.pathname, research.SEARCH_ENDPOINT);
  assert.equal(url.searchParams.get("q"), "safe research query");
  assert.equal(url.searchParams.get("count"), "8");
});

test("candidate claim review preserves provenance and marks one-source claims unverified", () => {
  const pack = research.buildResearchPack({
    query: "Test public policy evidence",
    now: new Date("2026-11-30T00:00:00Z"),
    results: [{ url: "https://source-one.example/report", description: "The national digital service programme increased access for rural households during the latest reporting period. Officials published the annual service report with details." }]
  });
  assert.ok(pack.claimReview.claims.length > 0);
  assert.equal(pack.claimReview.claims[0].originDomain, "source-one.example");
  assert.equal(pack.claimReview.claims[0].status, "single_source_unverified");
  assert.equal(pack.claimReview.claims[0].reviewRequired, true);
});

test("cross-source lexical overlap can flag a potential conflict without claiming proof", () => {
  const review = research.buildClaimReview([
    { url: "https://source-a.example/report", domain: "source-a.example", excerpt: "The policy will increase access for rural households and improve service delivery across remote communities." },
    { url: "https://source-b.example/report", domain: "source-b.example", excerpt: "The policy will decrease access for rural households and reduce service delivery across remote communities." }
  ]);
  assert.ok(review.summary.potentialConflictCount >= 1);
  assert.equal(review.claims.every(item => item.reviewRequired), true);
  assert.match(review.method, /does not establish semantic agreement/);
});

test("claim extraction splits multiple sentences and retains each source URL", () => {
  const candidates = research.sentenceCandidates([{
    url: "https://source.example/report",
    domain: "source.example",
    excerpt: "The national programme expanded reliable digital access for rural households during the latest reporting year. Independent auditors reviewed the programme results and published detailed findings for public scrutiny."
  }]);
  assert.equal(candidates.length, 2);
  assert.equal(candidates[0].sourceUrl, "https://source.example/report");
  assert.match(candidates[1].text, /^Independent auditors/);
});

test("same-domain copies are not counted as independent corroboration", () => {
  const review = research.buildClaimReview([
    { url: "https://example.com/a", domain: "example.com", excerpt: "The programme improved public access and reduced waiting times for citizens across the country." },
    { url: "https://example.com/b", domain: "example.com", excerpt: "The programme improved public access and reduced waiting times for citizens across the country." }
  ]);
  assert.equal(review.summary.possibleCorroborationCount, 0);
});
