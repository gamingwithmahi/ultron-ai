"use strict";

const http = require("node:http");
const crypto = require("node:crypto");

const UPSTREAM = "https://generativelanguage.googleapis.com";
const MAX_REQUEST_BYTES = 1024 * 1024;
const MAX_RESPONSE_BYTES = 1024 * 1024;
const REQUEST_TIMEOUT_MS = 40000;

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ""));
  const b = Buffer.from(String(right || ""));
  return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
}

function json(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  res.end(body);
}

async function readRequestBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_REQUEST_BYTES) {
      const error = new Error("Request body too large");
      error.status = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function createGeminiRelayServer({
  token = process.env.GEMINI_RELAY_TOKEN,
  fetchImpl = global.fetch,
  logger = console
} = {}) {
  const relayToken = String(token || "").trim();
  if (relayToken.length < 48) throw new Error("GEMINI_RELAY_TOKEN must contain at least 48 characters");
  if (typeof fetchImpl !== "function") throw new Error("A fetch implementation is required");

  return http.createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");

    if (req.method === "GET" && req.url === "/healthz") {
      return json(res, 200, { ok: true, service: "ultron-gemini-relay", secretsExposed: false });
    }
    if (req.method !== "POST") {
      return json(res, 405, { error: "Method not allowed" });
    }

    const match = /^\/v1beta\/models\/([A-Za-z0-9._-]{1,100}):generateContent$/.exec(String(req.url || ""));
    if (!match) return json(res, 404, { error: "Unsupported relay route" });

    const auth = String(req.headers.authorization || "");
    if (!auth.startsWith("Bearer ") || !safeEqual(auth.slice(7), relayToken)) {
      return json(res, 401, { error: "Relay authentication required" });
    }

    const apiKey = String(req.headers["x-goog-api-key"] || "").trim();
    if (!apiKey || apiKey.length > 512 || /[\r\n]/.test(apiKey)) {
      return json(res, 400, { error: "Gemini API credential header is invalid" });
    }

    let raw;
    let body;
    try {
      raw = await readRequestBody(req);
      body = JSON.parse(raw.toString("utf8"));
    } catch (error) {
      return json(res, error.status || 400, { error: error.status === 413 ? "Request body too large" : "Request body must be valid JSON" });
    }
    if (!body || typeof body !== "object" || Array.isArray(body) ||
        !Array.isArray(body.contents) || body.contents.length < 1 ||
        !body.systemInstruction || !Array.isArray(body.systemInstruction.parts)) {
      return json(res, 400, { error: "Gemini request payload is invalid" });
    }

    const model = match[1];
    let upstream;
    try {
      upstream = await fetchImpl(UPSTREAM + req.url, {
        method: "POST",
        headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
        body: raw,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      });
    } catch (error) {
      const timeout = error && (error.name === "TimeoutError" || error.name === "AbortError");
      logger.warn?.(JSON.stringify({
        event: "ultron_gemini_relay_failure",
        category: timeout ? "upstream_timeout" : "upstream_network",
        model
      }));
      return json(res, timeout ? 504 : 502, { error: timeout ? "Gemini upstream timed out" : "Gemini upstream unavailable" });
    }

    let responseText;
    try {
      responseText = await upstream.text();
    } catch {
      return json(res, 502, { error: "Gemini upstream response could not be read" });
    }
    if (responseText.length > MAX_RESPONSE_BYTES) {
      return json(res, 502, { error: "Gemini upstream response exceeded the permitted size" });
    }

    logger.info?.(JSON.stringify({
      event: "ultron_gemini_relay_response",
      model,
      upstreamStatus: upstream.status
    }));
    res.writeHead(upstream.status, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": Buffer.byteLength(responseText),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    });
    return res.end(responseText);
  });
}

if (require.main === module) {
  const server = createGeminiRelayServer();
  const port = Number(process.env.PORT || 10000);
  server.listen(port, "0.0.0.0", () => {
    console.log("ULTRON Gemini relay listening on port " + port);
  });
}

module.exports = {
  createGeminiRelayServer,
  MAX_REQUEST_BYTES,
  MAX_RESPONSE_BYTES,
  REQUEST_TIMEOUT_MS
};
