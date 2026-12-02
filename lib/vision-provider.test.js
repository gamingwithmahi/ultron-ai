"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),vision=require("./vision-provider");
test("Computer Vision accepts only bounded non-empty JPEG, PNG, and WebP buffers",()=>{assert.deepEqual(vision.validateImage(Buffer.from("image"),"image/jpeg"),{ok:true});assert.equal(vision.validateImage(Buffer.alloc(0),"image/jpeg").ok,false);assert.equal(vision.validateImage(Buffer.from("x"),"image/svg+xml").ok,false);assert.equal(vision.validateImage(Buffer.alloc(vision.MAX_IMAGE_BYTES+1),"image/png").ok,false)});
test("Computer Vision prompt bounds operator text and forbids identifying people",()=>{const prompt=vision.buildVisionPrompt("read this receipt");assert.match(prompt,/read this receipt/);assert.match(prompt,/Do not identify people/);assert.ok(vision.buildVisionPrompt("x".repeat(900)).length<800)});

test("Gemini Vision sends one image through the server-side API and extracts model output", async () => {
  const originalFetch = global.fetch, originalKey = process.env.GEMINI_API_KEY, originalModel = process.env.GEMINI_MODEL;
  process.env.GEMINI_API_KEY = "unit-test-secret"; process.env.GEMINI_MODEL = "gemini-3.5-flash-lite";
  let captured;
  global.fetch = async (url, options) => { captured = { url, options }; return { ok: true, status: 200, text: async () => JSON.stringify({ modelVersion: "gemini-3.5-flash-lite", candidates: [{ content: { parts: [{ text: "A red car is visible." }] } }] }) }; };
  try {
    const result = await vision.analyzeImage({ mimeType: "image/jpeg", base64: Buffer.from("photo").toString("base64"), prompt: "Identify objects" });
    assert.equal(result.text, "A red car is visible."); assert.equal(result.model, "gemini-3.5-flash-lite");
    assert.match(captured.url, /generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-3\.5-flash-lite:generateContent$/);
    assert.equal(captured.options.headers["x-goog-api-key"], "unit-test-secret");
    const body = JSON.parse(captured.options.body);
    assert.equal(body.contents[0].parts[1].inlineData.mimeType, "image/jpeg");
    assert.equal(body.contents[0].parts[1].inlineData.data, Buffer.from("photo").toString("base64"));
    assert.match(body.systemInstruction.parts[0].text, /never identify people/i);
  } finally {
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = originalKey;
    if (originalModel === undefined) delete process.env.GEMINI_MODEL; else process.env.GEMINI_MODEL = originalModel;
  }
});

test("Gemini Vision fails closed without credentials and maps provider rate limits", async () => {
  const originalFetch = global.fetch, originalKey = process.env.GEMINI_API_KEY;
  try {
    delete process.env.GEMINI_API_KEY;
    await assert.rejects(vision.analyzeImage({ mimeType: "image/jpeg", base64: "eA==", prompt: "describe" }), error => error.status === 503);
    process.env.GEMINI_API_KEY = "unit-test-secret";
    global.fetch = async () => ({ ok: false, status: 429, text: async () => JSON.stringify({ error: { message: "private provider detail" } }) });
    await assert.rejects(vision.analyzeImage({ mimeType: "image/jpeg", base64: "eA==", prompt: "describe" }), error => error.status === 429 && !error.message.includes("private provider detail"));
  } finally {
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = originalKey;
  }
});
