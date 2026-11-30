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
