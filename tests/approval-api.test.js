"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");

async function reservePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

function setCookies(response) {
  const values = typeof response.headers.getSetCookie === "function"
    ? response.headers.getSetCookie()
    : [response.headers.get("set-cookie") || ""];
  return values.map(value => value.split(";")[0]).filter(Boolean);
}

function mergeCookies(current, updates) {
  const jar = new Map(current.map(value => [value.split("=", 1)[0], value]));
  for (const item of updates) {
    const name = item.split("=", 1)[0];
    if (item.endsWith("=")) jar.delete(name);
    else jar.set(name, item);
  }
  return [...jar.values()].join("; ");
}

async function call(base, route, { method = "GET", cookies = "", csrf = "", body } = {}) {
  const headers = { Accept: "application/json" };
  if (cookies) headers.Cookie = cookies;
  if (csrf) headers["X-CSRF-Token"] = csrf;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return fetch(base + route, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

test("approval API reuses an identical pending request after a retry without a client idempotency key", { timeout: 30000 }, async t => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "ultron-approval-api-"));
  const port = await reservePort();
  const base = "http://127.0.0.1:" + port;
  const setupKey = "approval-api-test-setup-key-at-least-32-chars";
  const output = [];
  const child = spawn(process.execPath, [path.join(__dirname, "..", "server.js")], {
    cwd: path.join(__dirname, ".."),
    env: { ...process.env, NODE_ENV: "test", HOST: "127.0.0.1", PORT: String(port), ULTRON_DATA_DIR: dataDir, DATABASE_URL: "", ULTRON_SETUP_KEY: setupKey },
    stdio: ["ignore", "pipe", "pipe"]
  });
  child.stdout.on("data", chunk => output.push(chunk.toString()));
  child.stderr.on("data", chunk => output.push(chunk.toString()));
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill("SIGTERM");
      await Promise.race([new Promise(resolve => child.once("exit", resolve)), new Promise(resolve => setTimeout(resolve, 3000))]);
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
    }
    await fs.rm(dataDir, { recursive: true, force: true });
  });

  const deadline = Date.now() + 10000;
  let bootstrap;
  while (Date.now() < deadline) {
    try {
      bootstrap = await call(base, "/api/auth/bootstrap");
      if (bootstrap.ok) break;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(bootstrap && bootstrap.ok, "server did not start: " + output.join("").slice(-2000));

  let cookies = mergeCookies([], setCookies(bootstrap));
  let csrf = (await bootstrap.json()).csrfToken;
  const setup = await call(base, "/api/auth/setup", {
    method: "POST", cookies, csrf,
    body: { setupKey, username: "operator", password: "Initial-Strong-Password-123!" }
  });
  assert.equal(setup.status, 201);
  cookies = mergeCookies(cookies.split("; ").filter(Boolean), setCookies(setup));
  const csrfCookie = setCookies(setup).find(value => value.startsWith("ultron_csrf="));
  assert.ok(csrfCookie);
  csrf = decodeURIComponent(csrfCookie.slice("ultron_csrf=".length));

  const payload = {
    title: "Send reviewed customer update",
    details: "Send only the exact reviewed message to the specified customer.",
    actionType: "send_message",
    risk: "high",
    capabilityId: "gmail.send",
    target: "customer@example.com",
    actionPayload: { to: "customer@example.com", subject: "Project update", body: "The reviewed status is ready." }
  };
  const first = await call(base, "/api/approvals", { method: "POST", cookies, csrf, body: payload });
  assert.equal(first.status, 201);
  const firstBody = await first.json();
  assert.equal(firstBody.approval.status, "pending");
  assert.equal(firstBody.approval.executionEnabled, false);

  const retry = await call(base, "/api/approvals", { method: "POST", cookies, csrf, body: payload });
  assert.equal(retry.status, 200);
  const retryBody = await retry.json();
  assert.equal(retryBody.replayed, true);
  assert.equal(retryBody.duplicate, true);
  assert.equal(retryBody.approval.id, firstBody.approval.id);
  assert.equal(retryBody.executionEnabled, false);

  const queue = await call(base, "/api/approvals", { cookies });
  const queueBody = await queue.json();
  assert.equal(queueBody.approvals.filter(item => item.status === "pending").length, 1);
});
