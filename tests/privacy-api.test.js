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

test("public landing, protected admin privacy settings and server-side privacy gates", { timeout: 30000 }, async t => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "ultron-privacy-api-"));
  const port = await reservePort();
  const base = "http://127.0.0.1:" + port;
  const setupKey = "privacy-api-test-setup-key-at-least-32-chars";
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

  const landing = await call(base, "/");
  assert.equal(landing.status, 200);
  assert.match(await landing.text(), /Personal Intelligence, Under Your Control/);
  const admin = await call(base, "/admin");
  assert.equal(admin.status, 200);
  assert.match(await admin.text(), /Command Center/);

  const unauthorized = await call(base, "/api/privacy/settings");
  assert.equal(unauthorized.status, 401);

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

  const loaded = await call(base, "/api/privacy/settings", { cookies });
  assert.equal(loaded.status, 200);
  const initial = await loaded.json();
  for (const [key, value] of Object.entries(initial.settings)) assert.equal(value, false, key + " must default off");

  const invalid = await call(base, "/api/privacy/settings", {
    method: "PUT", cookies, csrf,
    body: { settings: { ...initial.settings, unrecognizedControl: true } }
  });
  assert.equal(invalid.status, 400);

  const savedSettings = {
    ...initial.settings,
    memoryStorageEnabled: true,
    assistantMemoryContextEnabled: true,
    taskAndApprovalContextEnabled: true,
    conversationHistoryContextEnabled: true,
    googleWorkspaceReadAccessEnabled: true,
    voiceFeaturesEnabled: true,
    dataExportEnabled: true
  };
  const saved = await call(base, "/api/privacy/settings", { method: "PUT", cookies, csrf, body: { settings: savedSettings } });
  assert.equal(saved.status, 200);
  assert.deepEqual((await saved.json()).settings, savedSettings);
  const reread = await call(base, "/api/privacy/settings", { cookies });
  assert.deepEqual((await reread.json()).settings, savedSettings);

  const disabledSettings = { ...savedSettings, memoryStorageEnabled: false, googleWorkspaceReadAccessEnabled: false, voiceFeaturesEnabled: false, dataExportEnabled: false };
  const disabled = await call(base, "/api/privacy/settings", { method: "PUT", cookies, csrf, body: { settings: disabledSettings } });
  assert.equal(disabled.status, 200);

  const memory = await call(base, "/api/memory", { method: "POST", cookies, csrf, body: {} });
  assert.equal(memory.status, 403);
  assert.equal((await memory.json()).code, "PRIVACY_MEMORY_STORAGE_DISABLED");

  const google = await call(base, "/api/integrations/google/gmail/messages", { cookies });
  assert.equal(google.status, 403);
  assert.equal((await google.json()).code, "PRIVACY_ACCESS_DISABLED");

  const connect = await call(base, "/api/integrations/google/gmail/connect", { cookies });
  assert.equal(connect.status, 403);
  assert.equal((await connect.json()).code, "PRIVACY_ACCESS_DISABLED");

  const speech = await call(base, "/api/assistant/speech", { method: "POST", cookies, csrf, body: { text: "hello" } });
  assert.equal(speech.status, 403);
  assert.equal((await speech.json()).code, "PRIVACY_VOICE_DISABLED");

  const exportData = await call(base, "/api/export", { cookies });
  assert.equal(exportData.status, 403);
  assert.equal((await exportData.json()).code, "PRIVACY_EXPORT_DISABLED");
});
