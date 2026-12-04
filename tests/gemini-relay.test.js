"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createGeminiRelayServer } = require("../lib/gemini-relay");

async function withServer(options, run) {
  const server = createGeminiRelayServer(options);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  try {
    await run("http://127.0.0.1:" + address.port);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

test("Gemini relay exposes only a non-sensitive health response", async () => {
  await withServer({ token: "t".repeat(64) }, async base => {
    const response = await fetch(base + "/healthz");
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true, service: "ultron-gemini-relay", secretsExposed: false });
  });
});

test("Gemini relay rejects unauthenticated requests before forwarding", async () => {
  let called = false;
  await withServer({
    token: "t".repeat(64),
    fetchImpl: async () => { called = true; throw new Error("must not forward"); }
  }, async base => {
    const response = await fetch(base + "/v1beta/models/gemini-test:generateContent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": "not-a-real-key" },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: "system" }] }, contents: [{ role: "user", parts: [{ text: "hi" }] }] })
    });
    assert.equal(response.status, 401);
    assert.equal(called, false);
  });
});

test("Gemini relay forwards only the fixed Google endpoint with authenticated request", async () => {
  const token = "t".repeat(64);
  let forwarded;
  await withServer({
    token,
    fetchImpl: async (url, options) => {
      forwarded = { url, options };
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "OK" }] } }] }), { status: 200 });
    },
    logger: { info() {}, warn() {} }
  }, async base => {
    const payload = { systemInstruction: { parts: [{ text: "system" }] }, contents: [{ role: "user", parts: [{ text: "hello" }] }] };
    const response = await fetch(base + "/v1beta/models/gemini-test:generateContent", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
        "x-goog-api-key": "test-key"
      },
      body: JSON.stringify(payload)
    });
    assert.equal(response.status, 200);
    assert.match(await response.text(), /"text":"OK"/);
    assert.equal(forwarded.url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent");
    assert.equal(forwarded.options.headers["x-goog-api-key"], "test-key");
    assert.deepEqual(JSON.parse(forwarded.options.body), payload);
    assert.equal(forwarded.options.headers.Authorization, undefined);
  });
});

test("Gemini relay refuses arbitrary routes and malformed request payloads", async () => {
  let called = false;
  await withServer({
    token: "t".repeat(64),
    fetchImpl: async () => { called = true; throw new Error("must not forward"); }
  }, async base => {
    const badRoute = await fetch(base + "/v1beta/models/../secrets", {
      method: "POST",
      headers: { Authorization: "Bearer " + "t".repeat(64), "x-goog-api-key": "test-key" },
      body: "{}"
    });
    assert.equal(badRoute.status, 404);
    const badPayload = await fetch(base + "/v1beta/models/gemini-test:generateContent", {
      method: "POST",
      headers: { Authorization: "Bearer " + "t".repeat(64), "x-goog-api-key": "test-key" },
      body: "{}"
    });
    assert.equal(badPayload.status, 400);
    assert.equal(called, false);
  });
});

test("Gemini relay requires a strong token at startup", () => {
  assert.throws(() => createGeminiRelayServer({ token: "short" }), /at least 48 characters/);
});
