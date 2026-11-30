"use strict";

const SENSITIVE_CAPABILITIES = new Set([
  "gmail.send", "gmail.modify", "whatsapp.send", "money.transfer",
  "trading.execute", "trading.real_execute", "calendar.write", "youtube.publish",
  "files.delete_permanent", "files.delete_permanently", "account.security_change"
]);
const SAFE_CAPABILITIES = new Set([
  "system.health", "audit.read", "tasks.read", "tasks.manage",
  "memory.read", "memory.manage", "gmail.read_metadata", "calendar.read_events"
]);
const SAFE_ACTIONS = new Set(["read_only", "read_metadata", "read_events", "analysis", "draft", "task_plan", "recommendation", "internal_review"]);
const SENSITIVE_ACTIONS = new Set([
  "send_message", "publish_content", "delete_data", "financial_action",
  "money_transfer", "real_trade", "account_change", "external_write"
]);
const PRIORITY_AGENT = Object.freeze({
  finance: "financial", work: "calendar", project: "research",
  study: "personal", personal: "personal", health: "personal", other: "personal"
});
const RISK_WEIGHT = Object.freeze({ low: 10, medium: 35, high: 70, critical: 95 });

function safeText(value, max = 180) {
  return String(value || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

function assessRisk({ actionType = "unknown", capabilityId = "", title = "", details = "" } = {}) {
  const action = safeText(actionType, 48).toLowerCase();
  const capability = safeText(capabilityId, 80).toLowerCase();
  const knownSensitive = SENSITIVE_ACTIONS.has(action) || SENSITIVE_CAPABILITIES.has(capability);
  const unknownAction = !SAFE_ACTIONS.has(action) && !SENSITIVE_ACTIONS.has(action);
  const unknownCapability = !!capability && !SAFE_CAPABILITIES.has(capability) && !SENSITIVE_CAPABILITIES.has(capability);
  const unknown = unknownAction || unknownCapability;
  const risk = knownSensitive ? (["money_transfer", "financial_action", "real_trade"].includes(action) || capability === "trading.real_execute" || capability === "money.transfer" ? "critical" : "high") : unknown ? "high" : "low";
  return {
    risk, riskScore: RISK_WEIGHT[risk], requiresApproval: knownSensitive || unknown,
    executionEnabled: false, executionAllowed: false,
    capability: capability || null, actionType: action,
    reason: knownSensitive ? "Sensitive or external action: explicit operator approval is required; approval does not execute it."
      : unknown ? "Unknown action or capability: deny by default until explicitly classified."
      : "No sensitive external-write capability was identified; this assessment does not grant execution permission.",
    evidence: [safeText(title, 100), safeText(details, 160)].filter(Boolean)
  };
}

function evaluateApprovalGate({ actionType = "unknown", capabilityId = "", approval = null } = {}) {
  const assessment = assessRisk({ actionType, capabilityId });
  const matching = approval && approval.status === "approved" ? approval : null;
  return {
    ...assessment,
    approvalRecordStatus: approval && ["pending", "approved", "rejected", "expired"].includes(approval.status) ? approval.status : "not_requested",
    approvalRecordId: matching && typeof matching.id === "string" ? matching.id : null,
    gate: assessment.requiresApproval ? (matching ? "approved_for_review_only" : "approval_required") : "review_not_required",
    executionEnabled: false,
    executionAllowed: false,
    reason: matching
      ? "The approval record is approved for review only. External execution remains disabled."
      : assessment.reason
  };
}

function routeIntent(input = "") {
  const query = safeText(input, 500).toLowerCase();
  const rules = [
    { agent: "gmail", terms: ["gmail", "email", "inbox", "ইমেইল", "মেইল"] },
    { agent: "calendar", terms: ["calendar", "meeting", "schedule", "ক্যালেন্ডার", "মিটিং", "সময়সূচি"] },
    { agent: "whatsapp", terms: ["whatsapp", "হোয়াটসঅ্যাপ", "হোয়াটস"] },
    { agent: "trading", terms: ["trade", "trading", "stock", "শেয়ার", "ট্রেড"] },
    { agent: "financial", terms: ["finance", "market", "investment", "বিনিয়োগ", "বাজার"] },
    { agent: "youtube", terms: ["youtube", "ইউটিউব", "ভিডিও"] },
    { agent: "memory", terms: ["memory", "remember", "মনে রাখ", "মেমোরি"] },
    { agent: "research", terms: ["research", "তথ্য খুঁজ", "গবেষণা"] }
  ];
  const match = rules.find(rule => rule.terms.some(term => query.includes(term)));
  return { agentId: match ? match.agent : "personal", mode: "recommendation_only", executionEnabled: false };
}

function buildAgentCoordination({ tasks = [], agents = [], limit = 8 } = {}) {
  const byId = new Map(agents.map(agent => [agent.id, agent]));
  return tasks.filter(task => ["queued", "in_progress"].includes(task.status)).slice(0, Math.max(1, Math.min(12, Number(limit) || 8))).map(task => {
    const targetId = PRIORITY_AGENT[task.category] || "personal";
    const target = byId.get(targetId);
    const available = !!(target && target.canRun === true);
    return {
      id: safeText(task.id, 64), fromAgent: "central", toAgent: targetId,
      taskTitle: safeText(task.title, 120),
      message: "Review this task and return a recommendation; do not perform external actions.",
      status: available ? "proposal_only" : "agent_unavailable",
      targetStatus: target ? target.status : "not_registered",
      executionEnabled: false
    };
  });
}

function buildDecisionSupport({ question = "", tasks = [], approvals = [], notifications = [], operations = null, agents = [], now = new Date() } = {}) {
  const routed = routeIntent(question);
  const active = tasks.filter(task => ["queued", "in_progress"].includes(task.status));
  const overdue = active.filter(task => task.overdue === true || (task.dueAt && Date.parse(task.dueAt) < new Date(now).getTime()));
  const pending = approvals.filter(item => item.status === "pending");
  const criticalAlerts = notifications.filter(item => !item.readAt && /security|suspicious|unauthorized|failed login|breach/i.test([item.type, item.title, item.message].join(" ")));
  const target = agents.find(agent => agent.id === routed.agentId) || null;
  const evidence = [];
  if (active.length) evidence.push(active.length + " active task(s) in the operator task queue");
  if (overdue.length) evidence.push(overdue.length + " overdue task(s)");
  if (pending.length) evidence.push(pending.length + " pending approval record(s)");
  if (criticalAlerts.length) evidence.push(criticalAlerts.length + " unread security alert(s)");
  if (operations && operations.workflows) evidence.push(operations.workflows.active + " active workflow(s)");
  const recommendations = [];
  if (criticalAlerts.length) recommendations.push("Review unread security alerts before lower-priority work.");
  if (pending.some(item => item.risk === "critical" || item.risk === "high")) recommendations.push("Review high-risk approval records; approval records never trigger execution.");
  if (overdue.length) recommendations.push("Re-plan overdue tasks and resolve their dependencies.");
  if (!recommendations.length && active.length) recommendations.push("Start with the highest-ranked unblocked task.");
  if (!recommendations.length) recommendations.push("Add a task or connect an approved read-only data source to enrich the briefing.");
  return {
    question: safeText(question, 500), routedTo: routed.agentId,
    routedAgentStatus: target ? target.status : "not_registered",
    answer: evidence.length ? "Based on the current ULTRON workspace: " + evidence.join("; ") + "." : "There is not enough current workspace data to make a specific recommendation.",
    evidence, recommendations: recommendations.slice(0, 5),
    confidence: evidence.length ? "workspace_data_only" : "insufficient_data",
    limitations: ["No external action was performed.", "Recommendations use only supplied workspace records and deterministic rules."],
    executionEnabled: false
  };
}

function buildDailyExecutiveBriefing({ tasks = [], reminders = [], workflows = [], approvals = [], notifications = [], focusSessions = [], agents = [], calendar = { connected: false, items: [] }, gmail = { connected: false, items: [] }, now = new Date() } = {}) {
  const time = now instanceof Date ? now : new Date(now);
  const activeTasks = tasks.filter(task => ["queued", "in_progress"].includes(task.status));
  const ranked = [...activeTasks].map(task => ({
    ...task,
    overdue: task.overdue === true || (!!task.dueAt && Date.parse(task.dueAt) < time.getTime()),
    blocked: task.blocked === true
  })).sort((a, b) => Number(b.overdue) - Number(a.overdue) || ({ critical: 4, high: 3, normal: 2, low: 1 }[b.priority] || 2) - ({ critical: 4, high: 3, normal: 2, low: 1 }[a.priority] || 2)).slice(0, 5);
  const pending = approvals.filter(item => item.status === "pending");
  const unread = notifications.filter(item => !item.readAt);
  const security = unread.filter(item => /security|suspicious|unauthorized|failed login|breach/i.test([item.type, item.title, item.message].join(" ")));
  const overdueReminders = reminders.filter(item => item.status === "active" && Date.parse(item.dueAt) < time.getTime());
  const upcomingEvents = (calendar.items || []).slice(0, 5).map(item => ({ title: safeText(item.summary, 140), start: item.start || null }));
  const unreadEmails = (gmail.items || []).filter(item => item.unread).length;
  const risks = [];
  if (security.length) risks.push({ level: "critical", title: "Security alerts need review", count: security.length });
  if (pending.some(item => item.risk === "critical")) risks.push({ level: "critical", title: "Critical approval request pending", count: pending.filter(item => item.risk === "critical").length });
  if (ranked.some(task => task.overdue)) risks.push({ level: "high", title: "Overdue tasks require replanning", count: ranked.filter(task => task.overdue).length });
  if (overdueReminders.length) risks.push({ level: "medium", title: "Overdue reminders", count: overdueReminders.length });
  const recommendations = [];
  if (security.length) recommendations.push("Review the security event feed first.");
  if (pending.length) recommendations.push("Review " + pending.length + " pending approval record(s); no action will run after approval.");
  if (ranked.length) recommendations.push("Focus on: " + safeText(ranked[0].title, 100) + (ranked[0].blocked ? " after its prerequisite is completed." : "."));
  if (!recommendations.length) recommendations.push("Your queue is clear. Set one measurable priority for today.");
  return {
    generatedAt: time.toISOString(), timezone: "Asia/Dhaka",
    headline: risks.some(item => item.level === "critical") ? "Attention required: review critical items" : risks.length ? "Your day has items to review" : "Your ULTRON daily executive briefing",
    summary: {
      activeTasks: activeTasks.length, overdueTasks: ranked.filter(task => task.overdue).length,
      blockedTasks: activeTasks.filter(task => task.blocked === true).length,
      pendingApprovals: pending.length, unreadNotifications: unread.length,
      unreadSecurityAlerts: security.length, overdueReminders: overdueReminders.length,
      activeWorkflows: workflows.filter(item => item.status === "active").length,
      runningFocusSessions: focusSessions.filter(item => item.status === "running").length,
      connectedAgents: agents.filter(item => item.status === "connected").length,
      upcomingCalendarEvents: upcomingEvents.length, unreadEmailSample: unreadEmails
    },
    topPriorities: ranked.map(task => ({ id: safeText(task.id, 64), title: safeText(task.title, 120), priority: task.priority || "normal", status: task.status, overdue: task.overdue, blocked: task.blocked })),
    risks, recommendations: recommendations.slice(0, 5),
    calendar: { connected: calendar.connected === true, events: upcomingEvents },
    communications: { gmailConnected: gmail.connected === true, unreadInSample: unreadEmails },
    safety: { approvalRequiredForSensitiveActions: true, externalWritesEnabled: false, realMoneyTradingEnabled: false, approvalDoesNotExecute: true }
  };
}

function buildExecutiveBrain(input = {}) {
  const briefing = buildDailyExecutiveBriefing(input);
  const coordination = buildAgentCoordination({ tasks: input.tasks || [], agents: input.agents || [] });
  const decision = buildDecisionSupport({
    question: input.question || "", tasks: input.tasks || [], approvals: input.approvals || [],
    notifications: input.notifications || [], operations: input.operations || null,
    agents: input.agents || [], now: input.now || new Date()
  });
  const reviewQueue = (input.approvals || []).filter(item => ["pending", "approved"].includes(item.status));
  const riskAssessments = reviewQueue.slice(0, 10).map(item => ({
    id: safeText(item.id, 64), title: safeText(item.title, 100),
    ...evaluateApprovalGate({ actionType: item.actionType, approval: item })
  }));
  return {
    version: "1.0.0", generatedAt: briefing.generatedAt,
    centralOrchestrator: { status: "active", routing: "deterministic", agentCount: (input.agents || []).length, autonomousExternalActions: false },
    briefing, decisionSupport: decision, coordination,
    riskAssessments,
    approvalGate: { policy: "deny_by_default", sensitiveActionsRequireApproval: true, approvalUnlocksExecution: false, externalExecutionEnabled: false },
    dataSources: { localWorkspace: true, gmail: briefing.communications.gmailConnected, calendar: briefing.calendar.connected },
    limitations: ["This is a deterministic planning and coordination layer, not an autonomous external-action runner.", "Provider data is included only when an existing read-only integration and privacy policy permit it."]
  };
}

module.exports = {
  SENSITIVE_CAPABILITIES, SAFE_ACTIONS, assessRisk, evaluateApprovalGate, routeIntent,
  buildAgentCoordination, buildDecisionSupport, buildDailyExecutiveBriefing,
  buildExecutiveBrain
};
