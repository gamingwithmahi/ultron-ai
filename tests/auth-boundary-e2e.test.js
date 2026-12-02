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
  return values.filter(Boolean);
}

function cookieHeader(values) {
  const jar = new Map();
  for (const value of values) {
    const pair = value.split(";", 1)[0];
    const separator = pair.indexOf("=");
    if (separator > 0) jar.set(pair.slice(0, separator), pair.slice(separator + 1));
  }
  return [...jar].map(([name, value]) => name + "=" + value).join("; ");
}

function csrfFrom(values) {
  const value = values.find(item => item.startsWith("ultron_csrf="));
  return value ? decodeURIComponent(value.split(";", 1)[0].slice("ultron_csrf=".length)) : "";
}

async function request(baseUrl, route, { method = "GET", cookies = "", csrf = "", body } = {}) {
  const headers = { Accept: "application/json" };
  if (cookies) headers.Cookie = cookies;
  if (csrf) headers["X-CSRF-Token"] = csrf;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return fetch(baseUrl + route, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual"
  });
}

test("HTTP security boundary enforces headers, private API caching, CSRF and session revocation", { timeout: 30000 }, async t => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "ultron-auth-boundary-"));
  const port = await reservePort();
  const baseUrl = "http://127.0.0.1:" + port;
  const setupKey = "auth-boundary-test-key-with-at-least-32-characters";
  const output = [];
  const child = spawn(process.execPath, [path.join(__dirname, "..", "server.js")], {
    cwd: path.join(__dirname, ".."),
    env: {
      ...process.env,
      NODE_ENV: "test",
      HOST: "127.0.0.1",
      PORT: String(port),
      ULTRON_DATA_DIR: tempDir,
      DATABASE_URL: "",
      ULTRON_SETUP_KEY: setupKey
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  child.stdout.on("data", chunk => output.push(chunk.toString()));
  child.stderr.on("data", chunk => output.push(chunk.toString()));
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill("SIGTERM");
      await Promise.race([
        new Promise(resolve => child.once("exit", resolve)),
        new Promise(resolve => setTimeout(resolve, 3000))
      ]);
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
    }
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  const deadline = Date.now() + 10000;
  let bootstrap;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error("ULTRON exited: " + output.join("").slice(-2000));
    try {
      bootstrap = await request(baseUrl, "/api/auth/bootstrap");
      if (bootstrap.ok) break;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(bootstrap && bootstrap.ok, "server did not start: " + output.join("").slice(-2000));

  const headers = bootstrap.headers;
  assert.match(headers.get("content-security-policy") || "", /default-src 'self'/);
  assert.match(headers.get("content-security-policy") || "", /object-src 'none'/);
  assert.match(headers.get("content-security-policy") || "", /frame-ancestors 'none'/);
  assert.equal(headers.get("x-content-type-options"), "nosniff");
  assert.ok(headers.get("x-frame-options"));
  assert.equal(headers.get("cache-control"), "no-store");
  assert.equal(headers.get("access-control-allow-origin"), null);

  const bootstrapCookies = setCookies(bootstrap);
  assert.ok(bootstrapCookies.some(value => value.startsWith("ultron_csrf=")));
  assert.ok(!bootstrapCookies.some(value => value.startsWith("ultron_session=")));
  const csrfCookie = bootstrapCookies.find(value => value.startsWith("ultron_csrf="));
  assert.match(csrfCookie, /SameSite=Strict/i);
  assert.doesNotMatch(csrfCookie, /HttpOnly/i);
  const cookies = cookieHeader(bootstrapCookies);
  const csrf = csrfFrom(bootstrapCookies);
  assert.ok(csrf.length >= 32);

  const noCsrfSetup = await request(baseUrl, "/api/auth/setup", {
    method: "POST",
    cookies,
    body: { setupKey, username: "operator", password: "Initial-Strong-Password-123!" }
  });
  assert.equal(noCsrfSetup.status, 403);

  const badCsrfSetup = await request(baseUrl, "/api/auth/setup", {
    method: "POST",
    cookies,
    csrf: "not-the-csrf-token",
    body: { setupKey, username: "operator", password: "Initial-Strong-Password-123!" }
  });
  assert.equal(badCsrfSetup.status, 403);

  const setup = await request(baseUrl, "/api/auth/setup", {
    method: "POST",
    cookies,
    csrf,
    body: { setupKey, username: "operator", password: "Initial-Strong-Password-123!" }
  });
  assert.equal(setup.status, 201);
  assert.equal(setup.headers.get("cache-control"), "no-store");
  const setupCookies = setCookies(setup);
  const sessionCookie = setupCookies.find(value => value.startsWith("ultron_session="));
  assert.ok(sessionCookie, "successful setup should issue a session cookie");
  assert.match(sessionCookie, /HttpOnly/i);
  assert.match(sessionCookie, /SameSite=Strict/i);
  assert.doesNotMatch(sessionCookie, /;\s*Secure/i);
  const sessionValue = sessionCookie.split(";", 1)[0];
  const authenticatedCookies = cookieHeader([...bootstrapCookies, ...setupCookies]);
  const newCsrf = csrfFrom(setupCookies) || csrf;

  const privateSessions = await request(baseUrl, "/api/security/sessions");
  assert.equal(privateSessions.status, 401);
  const sessionInventory = await request(baseUrl, "/api/security/sessions", { cookies: authenticatedCookies });
  assert.equal(sessionInventory.status, 200);
  assert.equal(sessionInventory.headers.get("cache-control"), "no-store");
  const firstInventory = await sessionInventory.json();
  assert.equal(firstInventory.sessions.length, 1);
  assert.equal(firstInventory.sessions[0].current, true);
  assert.ok(firstInventory.sessions[0].deviceLabel);
  assert.notEqual(firstInventory.sessions[0].id, sessionValue.split("=")[1].split(".")[0]);

  const secondLogin = await request(baseUrl, "/api/auth/login", {
    method: "POST",
    cookies: authenticatedCookies,
    csrf: newCsrf,
    body: { username: "operator", password: "Initial-Strong-Password-123!" }
  });
  assert.equal(secondLogin.status, 200);
  const secondCookies = setCookies(secondLogin);
  const secondSessionCookie = secondCookies.find(value => value.startsWith("ultron_session="));
  assert.ok(secondSessionCookie);
  const secondSessionValue = secondSessionCookie.split(";", 1)[0];
  const twoSessions = await request(baseUrl, "/api/security/sessions", { cookies: authenticatedCookies });
  assert.equal((await twoSessions.json()).sessions.length, 2);

  const revokeWithoutCsrf = await request(baseUrl, "/api/security/sessions/revoke-others", {
    method: "POST",
    cookies: authenticatedCookies
  });
  assert.equal(revokeWithoutCsrf.status, 403);
  const revokeOthers = await request(baseUrl, "/api/security/sessions/revoke-others", {
    method: "POST",
    cookies: authenticatedCookies,
    csrf: newCsrf
  });
  assert.equal(revokeOthers.status, 200);
  assert.equal((await revokeOthers.json()).revokedCount, 1);
  const revokedOtherSession = await request(baseUrl, "/api/auth/me", { cookies: secondSessionValue });
  assert.equal((await revokedOtherSession.json()).authenticated, false);
  const retainedCurrentSession = await request(baseUrl, "/api/auth/me", { cookies: authenticatedCookies });
  assert.equal((await retainedCurrentSession.json()).authenticated, true);
  const remainingSessions = await request(baseUrl, "/api/security/sessions", { cookies: authenticatedCookies });
  const remainingInventory = await remainingSessions.json();
  assert.equal(remainingInventory.sessions.length, 1);
  assert.equal(remainingInventory.sessions[0].current, true);

  const privateCapabilities = await request(baseUrl, "/api/security/capabilities");
  assert.equal(privateCapabilities.status, 401);

  const capabilitiesResponse = await request(baseUrl, "/api/security/capabilities", { cookies: authenticatedCookies });
  assert.equal(capabilitiesResponse.status, 200);
  assert.equal(capabilitiesResponse.headers.get("cache-control"), "no-store");
  const capabilityMatrix = (await capabilitiesResponse.json()).matrix;
  assert.equal(capabilityMatrix.default, "deny");
  assert.equal(capabilityMatrix.safety.externalExecutionEnabled, false);
  assert.equal(capabilityMatrix.safety.approvalCanEnableExecution, false);
  for (const id of ["gmail.send", "whatsapp.send", "money.transfer", "trading.execute"]) {
    const capability = capabilityMatrix.capabilities.find(item => item.id === id);
    assert.ok(capability, "missing protected capability " + id);
    assert.equal(capability.allowed, false, id);
    assert.equal(capability.executionEnabled, false, id);
  }
  assert.equal(capabilityMatrix.capabilities.find(item => item.id === "gmail.read_metadata").allowed, false);

  const privateSystemHealth = await request(baseUrl, "/api/system/health");
  assert.equal(privateSystemHealth.status, 401);
  const systemHealthResponse = await request(baseUrl, "/api/system/health", { cookies: authenticatedCookies });
  assert.equal(systemHealthResponse.status, 200);
  assert.equal(systemHealthResponse.headers.get("cache-control"), "no-store");
  const systemHealth = await systemHealthResponse.json();
  assert.ok(systemHealth.uptimeSeconds >= 0);
  assert.ok(systemHealth.process.cpuPercent >= 0 && systemHealth.process.cpuPercent <= 100);
  assert.ok(systemHealth.memory.rssMb >= 0);
  assert.equal(systemHealth.database.status, "local_json");
  assert.equal(Object.hasOwn(systemHealth, "env"), false);

  const failedLogin = await request(baseUrl, "/api/auth/login", {
    method: "POST",
    cookies: authenticatedCookies,
    csrf: newCsrf,
    body: { username: "operator", password: "Wrong-Password-Not-Valid-123!" }
  });
  assert.equal(failedLogin.status, 401);
  const privateSecurityEvents = await request(baseUrl, "/api/security/events");
  assert.equal(privateSecurityEvents.status, 401);
  const securityEventsResponse = await request(baseUrl, "/api/security/events", { cookies: authenticatedCookies });
  assert.equal(securityEventsResponse.status, 200);
  assert.equal(securityEventsResponse.headers.get("cache-control"), "no-store");
  const securityEventData = await securityEventsResponse.json();
  assert.ok(securityEventData.events.some(item => item.event === "auth.failed"));
  assert.ok(securityEventData.summary.medium >= 1);
  const notificationResponse = await request(baseUrl, "/api/notifications", { cookies: authenticatedCookies });
  const notificationData = await notificationResponse.json();
  assert.ok(notificationData.notifications.some(item => item.type === "security"));
  const alert = notificationData.notifications.find(item => item.type === "security");
  assert.doesNotMatch(alert.message, /operator|Wrong-Password|127\\.0\\.0\\.1/i);

  const overview = await request(baseUrl, "/api/overview", { cookies: authenticatedCookies });
  assert.equal(overview.status, 200);
  assert.equal(overview.headers.get("cache-control"), "no-store");

  const rejectedLogout = await request(baseUrl, "/api/auth/logout", {
    method: "POST",
    cookies: authenticatedCookies
  });
  assert.equal(rejectedLogout.status, 403);

  const privateApprovals = await request(baseUrl, "/api/approvals");
  assert.equal(privateApprovals.status, 401);

  const approvalList = await request(baseUrl, "/api/approvals", { cookies: authenticatedCookies });
  assert.equal(approvalList.status, 200);
  assert.equal(approvalList.headers.get("cache-control"), "no-store");
  assert.deepEqual((await approvalList.json()).approvals, []);

  const approvalWithoutCsrf = await request(baseUrl, "/api/approvals", {
    method: "POST",
    cookies: authenticatedCookies,
    body: {
      title: "Blocked request",
      details: "This request must fail without a CSRF token.",
      actionType: "other",
      risk: "low"
    }
  });
  assert.equal(approvalWithoutCsrf.status, 403);

  const approvalResponse = await request(baseUrl, "/api/approvals", {
    method: "POST",
    cookies: authenticatedCookies,
    csrf: newCsrf,
    body: {
      title: "Review a simulated transfer",
      details: "This record is a review request only; no funds may move.",
      actionType: "financial_action",
      risk: "critical"
    }
  });
  assert.equal(approvalResponse.status, 201);
  const approval = (await approvalResponse.json()).approval;
  assert.equal(approval.status, "pending");
  assert.equal(approval.executionEnabled, false);
  assert.equal(approval.executionStatus, "not_executed");
  assert.match(approval.requestDigest, /^[a-f0-9]{64}$/);
  assert.equal(approval.approvalRequired, true);

  const approvedResponse = await request(baseUrl, "/api/approvals/" + approval.id, {
    method: "PATCH",
    cookies: authenticatedCookies,
    csrf: newCsrf,
    body: { decision: "approved" }
  });
  assert.equal(approvedResponse.status, 200);
  const reviewedApproval = (await approvedResponse.json()).approval;
  assert.equal(reviewedApproval.status, "approved");
  assert.equal(reviewedApproval.executionEnabled, false);
  assert.equal(reviewedApproval.executionStatus, "not_executed");

  const repeatedDecision = await request(baseUrl, "/api/approvals/" + approval.id, {
    method: "PATCH",
    cookies: authenticatedCookies,
    csrf: newCsrf,
    body: { decision: "rejected" }
  });
  assert.equal(repeatedDecision.status, 409);
  const approvalAfterConflict = await request(baseUrl, "/api/approvals", { cookies: authenticatedCookies });
  const storedApproval = (await approvalAfterConflict.json()).approvals.find(item => item.id === approval.id);
  assert.equal(storedApproval.status, "approved");
  assert.equal(storedApproval.executionEnabled, false);
  assert.equal(storedApproval.executionStatus, "not_executed");

  const privateDevices = await request(baseUrl, "/api/devices");
  assert.equal(privateDevices.status, 401);
  const deviceListWithoutDatabase = await request(baseUrl, "/api/devices", { cookies: authenticatedCookies });
  assert.equal(deviceListWithoutDatabase.status, 503);
  const pairingChallengeWithoutCsrf = await request(baseUrl, "/api/devices/pairing/challenges", {
    method: "POST", cookies: authenticatedCookies
  });
  assert.equal(pairingChallengeWithoutCsrf.status, 403);
  const pairingChallengeWithoutDatabase = await request(baseUrl, "/api/devices/pairing/challenges", {
    method: "POST", cookies: authenticatedCookies, csrf: newCsrf
  });
  assert.equal(pairingChallengeWithoutDatabase.status, 503);
  const malformedPairingId = await request(baseUrl, "/api/devices/pairing/complete", {
    method: "POST", body: { challengeId: "------------------------------------" }
  });
  assert.equal(malformedPairingId.status, 400);
  const pairingCompleteWithoutDatabase = await request(baseUrl, "/api/devices/pairing/complete", {
    method: "POST", body: { challengeId: "123e4567-e89b-42d3-a456-426614174000" }
  });
  assert.equal(pairingCompleteWithoutDatabase.status, 503);
  const revokeDeviceWithoutCsrf = await request(baseUrl, "/api/devices/123e4567-e89b-42d3-a456-426614174000/revoke", {
    method: "POST", cookies: authenticatedCookies
  });
  assert.equal(revokeDeviceWithoutCsrf.status, 403);
  const revokeDeviceWithoutDatabase = await request(baseUrl, "/api/devices/123e4567-e89b-42d3-a456-426614174000/revoke", {
    method: "POST", cookies: authenticatedCookies, csrf: newCsrf
  });
  assert.equal(revokeDeviceWithoutDatabase.status, 503);

  const auditIntegrity = await request(baseUrl, "/api/audit/integrity", { cookies: authenticatedCookies });
  assert.equal(auditIntegrity.status, 200);
  const integrity = (await auditIntegrity.json()).integrity;
  assert.equal(integrity.ok, true);
  assert.ok(integrity.checked >= 2);
  assert.equal(integrity.legacyEvents, 0);

  const logout = await request(baseUrl, "/api/auth/logout", {
    method: "POST",
    cookies: authenticatedCookies,
    csrf: newCsrf
  });
  assert.equal(logout.status, 200);
  assert.equal(logout.headers.get("cache-control"), "no-store");
  assert.ok(setCookies(logout).some(value => value.startsWith("ultron_session=;")));

  const revoked = await request(baseUrl, "/api/auth/me", { cookies: sessionValue });
  assert.equal((await revoked.json()).authenticated, false);

  const privateAfterLogout = await request(baseUrl, "/api/overview", { cookies: sessionValue });
  assert.equal(privateAfterLogout.status, 401);
  assert.equal(privateAfterLogout.headers.get("cache-control"), "no-store");
});
