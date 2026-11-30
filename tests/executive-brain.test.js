"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const brain = require("../lib/executive-brain");

test("central orchestrator routes intents deterministically without granting execution", () => {
  assert.equal(brain.routeIntent("Please review my Gmail inbox").agentId, "gmail");
  assert.equal(brain.routeIntent("আমার ক্যালেন্ডার দেখো").agentId, "calendar");
  assert.equal(brain.routeIntent("unclear request").agentId, "personal");
  assert.equal(brain.routeIntent("trade shares").executionEnabled, false);
});

test("task coordination creates bounded proposal-only agent handoffs", () => {
  const tasks = [
    { id: "a", title: "Review budget", category: "finance", status: "queued" },
    { id: "b", title: "Prepare project", category: "project", status: "in_progress" },
    { id: "c", title: "Done", category: "work", status: "completed" }
  ];
  const agents = [{ id: "financial", canRun: false, status: "data_provider_required" }, { id: "research", canRun: true, status: "available" }];
  const result = brain.buildAgentCoordination({ tasks, agents });
  assert.equal(result.length, 2);
  assert.equal(result[0].status, "agent_unavailable");
  assert.equal(result[1].status, "proposal_only");
  assert.equal(result[1].executionEnabled, false);
  assert.match(result[1].message, /do not perform external actions/);
});

test("risk analysis fails closed for sensitive and unknown action types", () => {
  for (const input of [
    { actionType: "send_message" },
    { actionType: "financial_action" },
    { actionType: "real_trade" },
    { actionType: "unknown" },
    { capabilityId: "whatsapp.send", actionType: "unknown" }
  ]) {
    const result = brain.assessRisk(input);
    assert.equal(result.requiresApproval, true);
    assert.equal(result.executionEnabled, false);
    assert.equal(result.executionAllowed, false);
  }
  assert.equal(brain.assessRisk({ actionType: "read_only" }).requiresApproval, false);
});

test("an approved approval record never unlocks execution", () => {
  const result = brain.evaluateApprovalGate({
    actionType: "financial_action",
    approval: { id: "approval-1", status: "approved" }
  });
  assert.equal(result.gate, "approved_for_review_only");
  assert.equal(result.approvalRecordStatus, "approved");
  assert.equal(result.executionEnabled, false);
  assert.equal(result.executionAllowed, false);
});

test("daily briefing uses current workspace data and surfaces security and overdue risks", () => {
  const now = new Date("2026-11-30T10:00:00Z");
  const result = brain.buildDailyExecutiveBriefing({
    now,
    tasks: [
      { id: "t1", title: "Overdue report", status: "queued", priority: "high", dueAt: "2026-11-29T10:00:00Z" },
      { id: "t2", title: "Blocked project", status: "in_progress", priority: "normal", blocked: true }
    ],
    approvals: [{ id: "a1", title: "Wire transfer", status: "pending", risk: "critical" }],
    notifications: [{ type: "security", title: "Suspicious login", readAt: null }],
    reminders: [{ status: "active", title: "Call supplier", dueAt: "2026-11-29T10:00:00Z" }],
    calendar: { connected: true, items: [{ summary: "Planning", start: "2026-11-30T12:00:00Z" }] },
    gmail: { connected: true, items: [{ unread: true }] }
  });
  assert.equal(result.summary.activeTasks, 2);
  assert.equal(result.summary.overdueTasks, 1);
  assert.equal(result.summary.pendingApprovals, 1);
  assert.equal(result.summary.unreadSecurityAlerts, 1);
  assert.equal(result.risks[0].level, "critical");
  assert.equal(result.safety.externalWritesEnabled, false);
  assert.ok(result.recommendations.length);
});

test("decision support reports evidence and uncertainty rather than inventing missing workspace facts", () => {
  const result = brain.buildDecisionSupport({ question: "What next?", tasks: [], approvals: [], notifications: [] });
  assert.equal(result.confidence, "insufficient_data");
  assert.match(result.answer, /not enough current workspace data/);
  assert.equal(result.executionEnabled, false);
});

test("executive brain returns all seven requested capability groups", () => {
  const result = brain.buildExecutiveBrain({
    tasks: [{ id: "t1", title: "Launch", category: "project", status: "queued" }],
    agents: [{ id: "research", status: "available", canRun: true }],
    approvals: [{ id: "a1", title: "Send email", actionType: "send_message", status: "approved" }]
  });
  assert.equal(result.centralOrchestrator.status, "active");
  assert.equal(result.coordination[0].toAgent, "research");
  assert.equal(result.riskAssessments[0].executionEnabled, false);
  assert.equal(result.approvalGate.approvalUnlocksExecution, false);
});

test("Executive Brain API is authenticated and dashboard panels are connected", () => {
  const fs = require("node:fs");
  const server = fs.readFileSync(require.resolve("../server.js"), "utf8");
  const html = fs.readFileSync(require.resolve("../public/index.html"), "utf8");
  const client = fs.readFileSync(require.resolve("../public/app.js"), "utf8");
  assert.ok(server.includes('app.get("/api/executive/brain",auth'));
  assert.ok(server.includes("executiveBrain.buildExecutiveBrain"));
  assert.ok(server.includes("collectBriefingService(\"gmail\")"));
  assert.ok(server.includes("collectBriefingService(\"calendar\")"));
  assert.ok(html.includes('id="executive-brain"'));
  assert.ok(html.includes('id="executive-approval-gates"'));
  assert.ok(client.includes('"/api/executive/brain"+suffix'));
  assert.ok(client.includes("data handoffs are proposals only") || html.includes("Agent handoffs are proposals only"));
});


test("risk classifier denies unknown capabilities even when action label looks read-only", () => {
  const unknown = brain.assessRisk({ actionType: "read_only", capabilityId: "broker.place_order" });
  assert.equal(unknown.requiresApproval, true);
  assert.equal(unknown.risk, "high");
  assert.equal(unknown.executionAllowed, false);

  const safe = brain.assessRisk({ actionType: "read_only", capabilityId: "gmail.read_metadata" });
  assert.equal(safe.requiresApproval, false);
  assert.equal(safe.risk, "low");

  const mismatched = brain.assessRisk({ actionType: "read_only", capabilityId: "money.transfer" });
  assert.equal(mismatched.requiresApproval, true);
  assert.equal(mismatched.risk, "critical");
  assert.equal(mismatched.executionEnabled, false);
});


test("agent API only inspects and exposes Google connections after explicit privacy opt-in", () => {
  const fs = require("node:fs");
  const server = fs.readFileSync(require.resolve("../server.js"), "utf8");
  const routes = server.slice(server.indexOf('app.get("/api/agents",auth'), server.indexOf('app.get("/api/executive/brain",auth'));
  assert.equal((routes.match(/googleWorkspaceReadAccessEnabled=privacyPolicy\.normalizePrivacySettings\(store\.privacySettings\)\.googleWorkspaceReadAccessEnabled/g) || []).length, 2);
  assert.equal((routes.match(/if\(pool&&googleWorkspaceReadAccessEnabled\)/g) || []).length, 2);
  assert.equal((routes.match(/googleWorkspaceReadAccessEnabled,openAiConfigured/g) || []).length, 2);
});


test("Executive Brain agent registry respects the same Google privacy opt-in", () => {
  const fs = require("node:fs");
  const server = fs.readFileSync(require.resolve("../server.js"), "utf8");
  const start = server.indexOf('app.get("/api/executive/brain",auth');
  const end = server.indexOf('app.', start + 10);
  const route = server.slice(start, end < 0 ? undefined : end);
  assert.match(route, /googleWorkspaceReadAccessEnabled:privacy\.googleWorkspaceReadAccessEnabled/);
});


test("Gmail integration enforces metadata-only OAuth and does not expose message snippets", () => {
  const fs = require("node:fs");
  const server = fs.readFileSync(require.resolve("../server.js"), "utf8");
  assert.match(server, /token\.scopes\.includes\(googleOAuth\.SCOPES\.gmail\[0\]\)/);
  assert.match(server, /token\.scopes\.includes\("https:\/\/www\.googleapis\.com\/auth\/gmail\.readonly"\)/);
  assert.doesNotMatch(server, /snippet:String\(message\.snippet/);
});
