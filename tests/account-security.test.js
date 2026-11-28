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

function cookieMap(response) {
  const values = typeof response.headers.getSetCookie === "function"
    ? response.headers.getSetCookie()
    : [response.headers.get("set-cookie") || ""];
  return values.map(value => value.split(";")[0]).filter(Boolean);
}

function mergeCookies(current, updates) {
  const jar = new Map(current.map(value => value.split("=", 1)[0]).map((name, index) => [name, current[index]]));
  for (const item of updates) {
    const name = item.split("=", 1)[0];
    if (item.endsWith("=")) jar.delete(name);
    else jar.set(name, item);
  }
  return [...jar.values()].join("; ");
}

async function request(baseUrl, path, { method = "GET", body, cookies = "", csrf = "" } = {}) {
  const headers = { Accept: "application/json" };
  if (cookies) headers.Cookie = cookies;
  if (csrf) headers["X-CSRF-Token"] = csrf;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return fetch(baseUrl + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

test("password rotation validates current credentials, revokes old sessions, and preserves the active operator session", { timeout: 30000 }, async t => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "ultron-password-e2e-"));
  const port = await reservePort();
  const baseUrl = "http://127.0.0.1:" + port;
  const setupKey = "test-setup-key-with-more-than-32-characters";
  const output = [];
  const child = spawn(process.execPath, [path.join(__dirname, "..", "server.js")], {
    cwd: path.join(__dirname, ".."),
    env: { ...process.env, NODE_ENV: "test", HOST: "127.0.0.1", PORT: String(port), ULTRON_DATA_DIR: tempDir, DATABASE_URL: "", ULTRON_SETUP_KEY: setupKey },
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
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  const deadline = Date.now() + 10000;
  let bootstrap;
  while (Date.now() < deadline) {
    try {
      bootstrap = await request(baseUrl, "/api/auth/bootstrap");
      if (bootstrap.ok) break;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(bootstrap && bootstrap.ok, "server did not start: " + output.join("").slice(-2000));
  let cookies = mergeCookies([], cookieMap(bootstrap));
  let csrf = (await bootstrap.json()).csrfToken;

  const setup = await request(baseUrl, "/api/auth/setup", {
    method: "POST", cookies, csrf,
    body: { setupKey, username: "operator", password: "Initial-Strong-Password-123!" }
  });
  assert.equal(setup.status, 201);
  cookies = mergeCookies(cookies.split("; ").filter(Boolean), cookieMap(setup));
  const setupCsrf = cookieMap(setup).find(value => value.startsWith("ultron_csrf="));
  if (setupCsrf) csrf = decodeURIComponent(setupCsrf.slice("ultron_csrf=".length));

  const oldSession = cookies.split("; ").find(value => value.startsWith("ultron_session="));
  assert.ok(oldSession, "setup should issue a session cookie");

  const wrongCurrent = await request(baseUrl, "/api/auth/password", {
    method: "POST", cookies, csrf,
    body: { currentPassword: "Wrong-Password-123!", newPassword: "New-Strong-Password-456!", confirmPassword: "New-Strong-Password-456!" }
  });
  assert.equal(wrongCurrent.status, 401);

  const mismatch = await request(baseUrl, "/api/auth/password", {
    method: "POST", cookies, csrf,
    body: { currentPassword: "Initial-Strong-Password-123!", newPassword: "New-Strong-Password-456!", confirmPassword: "Different-Strong-Password-456!" }
  });
  assert.equal(mismatch.status, 400);

  const noCsrf = await request(baseUrl, "/api/auth/password", {
    method: "POST", cookies,
    body: { currentPassword: "Initial-Strong-Password-123!", newPassword: "New-Strong-Password-456!", confirmPassword: "New-Strong-Password-456!" }
  });
  assert.equal(noCsrf.status, 403);

  const changed = await request(baseUrl, "/api/auth/password", {
    method: "POST", cookies, csrf,
    body: { currentPassword: "Initial-Strong-Password-123!", newPassword: "New-Strong-Password-456!", confirmPassword: "New-Strong-Password-456!" }
  });
  assert.equal(changed.status, 200);
  const changedBody = await changed.json();
  assert.equal(changedBody.ok, true);
  assert.equal(changedBody.sessionsRevoked, true);

  cookies = mergeCookies(cookies.split("; ").filter(Boolean), cookieMap(changed));
  const oldSessionCheck = await request(baseUrl, "/api/auth/me", { cookies: oldSession });
  assert.equal((await oldSessionCheck.json()).authenticated, false);

  const activeSessionCheck = await request(baseUrl, "/api/auth/me", { cookies });
  assert.equal((await activeSessionCheck.json()).authenticated, true);

  const loginBootstrap = await request(baseUrl, "/api/auth/bootstrap", { cookies });
  const loginCsrf = (await loginBootstrap.json()).csrfToken;
  cookies = mergeCookies(cookies.split("; ").filter(Boolean), cookieMap(loginBootstrap));

  const oldPasswordLogin = await request(baseUrl, "/api/auth/login", {
    method: "POST", cookies, csrf: loginCsrf,
    body: { username: "operator", password: "Initial-Strong-Password-123!" }
  });
  assert.equal(oldPasswordLogin.status, 401);

  const newPasswordLogin = await request(baseUrl, "/api/auth/login", {
    method: "POST", cookies, csrf: loginCsrf,
    body: { username: "operator", password: "New-Strong-Password-456!" }
  });
  assert.equal(newPasswordLogin.status, 200);
});
