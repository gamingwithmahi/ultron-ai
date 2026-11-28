"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

test("ULTRON web app manifest is valid and points to the private command center", () => {
  const manifest = JSON.parse(read("public/manifest.webmanifest"));
  assert.equal(manifest.name, "ULTRON Personal AI Command Center");
  assert.equal(manifest.short_name, "ULTRON");
  assert.equal(manifest.start_url, "/admin");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.theme_color, "#050914");
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length > 0);
  for (const icon of manifest.icons) {
    assert.ok(icon.src.startsWith("/") && !icon.src.includes(".."));
    assert.ok(fs.existsSync(path.join(root, "public", icon.src.slice(1))));
  }
});

test("private dashboard advertises PWA metadata without being indexed", () => {
  const html = read("public/index.html");
  assert.match(html, /<meta name="robots" content="noindex, nofollow, noarchive">/);
  assert.match(html, /rel="manifest" href="\/manifest\.webmanifest"/);
  assert.match(html, /rel="icon"[^>]+href="\/ultron-icon\.svg"/);
  assert.match(html, /name="theme-color" content="#050914"/);
  assert.match(html, /id="mobile-nav-toggle"/);
  assert.match(html, /aria-controls="primary-navigation"/);
  assert.match(read("public/app.js"), /navigator\.serviceWorker\.register\("\/sw\.js"/);
  assert.match(read("public/app.js"), /window\.isSecureContext/);
});

test("service worker caches only an explicit public static asset allowlist", () => {
  const worker = read("public/sw.js");
  const match = worker.match(/const STATIC_ASSETS = \[([\s\S]*?)\];/);
  assert.ok(match, "static asset allowlist exists");
  const assets = [...match[1].matchAll(/"([^"]+)"/g)].map(item => item[1]);
  assert.deepEqual(assets.sort(), ["/app.js", "/manifest.webmanifest", "/styles.css", "/ultron-icon.svg"].sort());
  assert.ok(!assets.some(asset => asset.startsWith("/api") || asset.includes("admin")));
  assert.match(worker, /request\.method !== "GET"/);
  assert.match(worker, /url\.origin !== self\.location\.origin/);
  assert.match(worker, /STATIC_ASSETS\.includes\(url\.pathname\)/);
  assert.match(worker, /response\.ok && response\.type === "basic"/);
});

test("PWA service worker does not cache navigation, authentication, or API responses", () => {
  const worker = read("public/sw.js");
  assert.match(worker, /if \(request\.method !== "GET"\) return/);
  assert.match(worker, /if \(url\.origin !== self\.location\.origin \|\| !STATIC_ASSETS\.includes\(url\.pathname\)\) return/);
  for (const sensitivePath of ["/api/auth", "/api/overview", "/api/assistant", "/api/export"]) {
    assert.ok(!worker.includes(sensitivePath), "worker must not cache " + sensitivePath);
  }
  assert.ok(!worker.includes("localStorage"));
  assert.ok(!worker.includes("indexedDB"));
});

test("service worker version cleanup is scoped to ULTRON-owned caches", () => {
  const worker = read("public/sw.js");
  assert.match(worker, /key\.startsWith\("ultron-static-"\)/);
  assert.match(worker, /key !== CACHE_NAME/);
  assert.match(worker, /self\.clients\.claim\(\)/);
});
