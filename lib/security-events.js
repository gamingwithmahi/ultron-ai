"use strict";

const SECURITY_EVENT = /^(auth\\.|session\\.|security\\.|oauth\\.)/;

function severityFor(event) {
  if (event === "auth.password_change_failed") return "high";
  if (event === "auth.failed") return "medium";
  if (event === "auth.login" || event === "session.revoke_others" || event === "auth.password_changed") return "low";
  return "info";
}

function summarizeSecurityEvents(audit = [], notifications = []) {
  const events = (Array.isArray(audit) ? audit : [])
    .filter(item => item && SECURITY_EVENT.test(String(item.event || "")))
    .slice(0, 30)
    .map(item => ({
      id: String(item.id || ""),
      event: String(item.event || "security.event").slice(0, 80),
      title: String(item.event || "Security event").replace(/[._]/g, " ").replace(/\\b\\w/g, value => value.toUpperCase()).slice(0, 100),
      detail: String(item.detail || "Security event recorded").slice(0, 240),
      at: String(item.at || ""),
      severity: severityFor(String(item.event || ""))
    }));
  const alerts = (Array.isArray(notifications) ? notifications : [])
    .filter(item => item && item.type === "security")
    .slice(0, 30);
  return {
    events,
    summary: {
      total: events.length,
      high: events.filter(item => item.severity === "high").length,
      medium: events.filter(item => item.severity === "medium").length,
      unreadAlerts: alerts.filter(item => !item.readAt).length
    }
  };
}

module.exports = { summarizeSecurityEvents, severityFor };
