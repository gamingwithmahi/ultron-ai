"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  DEFAULT_TTL_MS,
  ACTION_TYPES,
  RISKS,
  validateApprovalRequest,
  isExpired,
  expirePendingApprovals
} = require("../lib/approval-policy");

test("approval request accepts valid values and trims user text", () => {
  const result = validateApprovalRequest({
    title: "  Review external action  ",
    details: "  Send a draft only after operator confirmation.  ",
    actionType: "send_message",
    risk: "medium"
  });

  assert.equal(result.ok, true);
  assert.deepEqual(result.value, {
    title: "Review external action",
    details: "Send a draft only after operator confirmation.",
    actionType: "send_message",
    risk: "medium"
  });
});

test("approval request rejects titles outside the allowed length", () => {
  for (const title of ["x".repeat(2), "x".repeat(101)]) {
    const result = validateApprovalRequest({
      title,
      details: "Valid details",
      actionType: "other",
      risk: "low"
    });
    assert.equal(result.ok, false);
    assert.match(result.error, /Title/);
  }
});

test("approval request rejects details outside the allowed length", () => {
  for (const details of ["x".repeat(2), "x".repeat(1001)]) {
    const result = validateApprovalRequest({
      title: "Valid title",
      details,
      actionType: "other",
      risk: "low"
    });
    assert.equal(result.ok, false);
    assert.match(result.error, /Details/);
  }
});

test("approval request accepts only declared action types and risk levels", () => {
  assert.ok(ACTION_TYPES.includes("financial_action"));
  assert.ok(RISKS.includes("critical"));

  for (const [actionType, risk] of [
    ["run_shell", "low"],
    ["other", "unbounded"],
    ["", ""]
  ]) {
    const result = validateApprovalRequest({
      title: "Valid title",
      details: "Valid details",
      actionType,
      risk
    });
    assert.equal(result.ok, false);
    assert.match(result.error, /action type or risk/);
  }
});

test("only pending approvals can expire", () => {
  const now = Date.parse("2026-01-01T00:00:00.000Z");
  assert.equal(isExpired({
    status: "pending",
    createdAt: new Date(now - DEFAULT_TTL_MS - 1).toISOString()
  }, now), true);

  for (const status of ["approved", "rejected", "expired", "executed"]) {
    assert.equal(isExpired({
      status,
      createdAt: new Date(now - DEFAULT_TTL_MS - 1).toISOString()
    }, now), false);
  }
});

test("explicit expiry timestamp takes precedence over the default TTL", () => {
  const now = Date.parse("2026-01-01T00:00:00.000Z");
  const item = {
    status: "pending",
    createdAt: new Date(now - DEFAULT_TTL_MS * 2).toISOString(),
    expiresAt: new Date(now + 60_000).toISOString()
  };
  assert.equal(isExpired(item, now), false);
  item.expiresAt = new Date(now - 1).toISOString();
  assert.equal(isExpired(item, now), true);
});

test("expiry transition marks only overdue pending approvals and is idempotent", () => {
  const now = Date.parse("2026-01-01T00:00:00.000Z");
  const items = [
    { id: "overdue", status: "pending", createdAt: new Date(now - DEFAULT_TTL_MS - 1).toISOString() },
    { id: "fresh", status: "pending", createdAt: new Date(now - 1000).toISOString() },
    { id: "approved", status: "approved", createdAt: new Date(now - DEFAULT_TTL_MS * 2).toISOString() }
  ];

  const expired = expirePendingApprovals(items, now);
  assert.deepEqual(expired.map(item => item.id), ["overdue"]);
  assert.equal(items[0].status, "expired");
  assert.equal(items[0].expiredAt, new Date(now).toISOString());
  assert.equal(items[1].status, "pending");
  assert.equal(items[2].status, "approved");
  assert.deepEqual(expirePendingApprovals(items, now), []);
});

test("expiry handles absent or malformed date values without expiring them", () => {
  const now = Date.parse("2026-01-01T00:00:00.000Z");
  assert.equal(isExpired({ status: "pending" }, now), false);
  assert.equal(isExpired({ status: "pending", createdAt: "not-a-date", expiresAt: "also-invalid" }, now), false);
});


test("approval policy rejects null and non-object request bodies safely", () => {
  for (const input of [null, undefined, "not-an-object", 42]) {
    const result = validateApprovalRequest(input);
    assert.equal(result.ok, false);
    assert.match(result.error, /Title/);
  }
});

test("approval expiry helpers safely ignore malformed collection entries", () => {
  const now = Date.parse("2026-01-01T00:00:00.000Z");
  assert.equal(isExpired(null, now), false);
  assert.deepEqual(expirePendingApprovals(null, now), []);
  assert.deepEqual(expirePendingApprovals({ status: "pending" }, now), []);
  assert.deepEqual(expirePendingApprovals([null, {}, { status: "approved" }], now), []);
});


test("new approval records are bound to immutable request details and never execute actions", () => {
  const now = new Date("2026-11-28T12:00:00.000Z");
  const created = require("../lib/approval-policy").createApprovalRecord({
    title: "Send customer reply",
    details: "Send the exact reviewed message to the named recipient.",
    actionType: "send_message",
    risk: "high"
  }, now);
  assert.equal(created.ok, true);
  const item = created.value;
  assert.equal(item.policyVersion, 3);
  assert.equal(item.executionEnabled, false);
  assert.equal(item.executionStatus, "not_executed");
  assert.equal(item.expiresAt, new Date(now.getTime() + DEFAULT_TTL_MS).toISOString());
  const reviewed = require("../lib/approval-policy").reviewApproval(item, "approved", now);
  assert.equal(reviewed.ok, true);
  assert.equal(item.status, "approved");
  assert.equal(item.executionEnabled, false);
  assert.equal(item.executionStatus, "not_executed");
  assert.equal(item.approvedAt, now.toISOString());
});

test("approval review fails closed if reviewed action details were altered", () => {
  const { createApprovalRecord, reviewApproval } = require("../lib/approval-policy");
  const item = createApprovalRecord({
    title: "Transfer funds",
    details: "Transfer exactly the reviewed amount to the reviewed destination.",
    actionType: "financial_action",
    risk: "critical"
  }).value;
  item.details = "Transfer a different amount to a different destination.";
  const result = reviewApproval(item, "approved");
  assert.equal(result.ok, false);
  assert.match(result.error, /integrity check failed/i);
  assert.equal(item.status, "pending");
  assert.equal(item.executionEnabled, false);
});

test("approval review rejects repeat decisions and expires stale requests", () => {
  const { createApprovalRecord, reviewApproval } = require("../lib/approval-policy");
  const now = new Date("2026-11-28T12:00:00.000Z");
  const item = createApprovalRecord({
    title: "Publish a post",
    details: "Publish only the exact approved post.",
    actionType: "publish_content",
    risk: "high"
  }, now).value;
  assert.equal(reviewApproval(item, "rejected", now).ok, true);
  assert.equal(reviewApproval(item, "approved", now).ok, false);
  const expired = createApprovalRecord({
    title: "Delete a file",
    details: "Delete only the exact named file.",
    actionType: "delete_data",
    risk: "critical"
  }, now).value;
  const staleTime = new Date(now.getTime() + DEFAULT_TTL_MS + 1);
  const result = reviewApproval(expired, "approved", staleTime);
  assert.equal(result.ok, false);
  assert.equal(expired.status, "expired");
});


test("capability-bound approval records require an exact target and JSON payload", () => {
  const base = {
    title: "Send reviewed email",
    details: "Send only the exact message described in the payload.",
    actionType: "send_message",
    risk: "high",
    capabilityId: "gmail.send",
    target: "recipient@example.com",
    actionPayload: { to: "recipient@example.com", subject: "Status", body: "Reviewed message" }
  };
  assert.equal(validateApprovalRequest(base).ok, true);
  for (const invalid of [
    { ...base, capabilityId: "money.transfer" },
    { ...base, target: "" },
    { ...base, actionPayload: "not-json" },
    { ...base, actionPayload: [] },
    { ...base, actionPayload: JSON.parse('{"__proto__":{"polluted":true}}') }
  ]) assert.equal(validateApprovalRequest(invalid).ok, false);
});

test("approval fingerprint binds capability, target and exact payload", () => {
  const { createApprovalRecord, reviewApproval } = require("../lib/approval-policy");
  const input = {
    title: "Send reviewed email",
    details: "Send only the exact message described in the payload.",
    actionType: "send_message",
    risk: "high",
    capabilityId: "gmail.send",
    target: "recipient@example.com",
    actionPayload: { to: "recipient@example.com", subject: "Status", body: "Reviewed message" }
  };
  const item = createApprovalRecord(input).value;
  item.actionPayload.body = "Altered message";
  const result = reviewApproval(item, "approved");
  assert.equal(result.ok, false);
  assert.match(result.error, /integrity check failed/i);
  assert.equal(item.status, "pending");
  assert.equal(item.executionEnabled, false);
});

test("approval payload rejects oversized and deeply nested JSON", () => {
  const base = {
    title: "Send reviewed email",
    details: "Send only the exact message described in the payload.",
    actionType: "send_message",
    risk: "high",
    capabilityId: "gmail.send",
    target: "recipient@example.com",
    actionPayload: { to: "recipient@example.com", body: "x".repeat(9000) }
  };
  assert.match(validateApprovalRequest(base).error, /8 KB/);
  let nested = "leaf";
  for (let i = 0; i < 10; i++) nested = { child: nested };
  assert.match(validateApprovalRequest({ ...base, actionPayload: nested }).error, /nesting/);
});


test("approval ownership is included in the integrity digest and review is identity-bound", () => {
  const { createApprovalRecord, reviewApproval } = require("../lib/approval-policy");
  const now = new Date("2026-11-30T12:00:00.000Z");
  const item = createApprovalRecord({
    title: "Send reviewed email",
    details: "Send only the exact message described in the payload.",
    actionType: "send_message",
    risk: "high",
    capabilityId: "gmail.send",
    target: "recipient@example.com",
    actionPayload: { to: "recipient@example.com", subject: "Status", body: "Reviewed message" }
  }, now, "operator-one").value;
  assert.equal(item.ownerId, "operator-one");
  const wrongOperator = reviewApproval(item, "approved", now, "operator-two", "operator-two");
  assert.equal(wrongOperator.ok, false);
  assert.equal(wrongOperator.conflict, true);
  assert.match(wrongOperator.error, /different operator/i);
  assert.equal(item.status, "pending");
  const correctOperator = reviewApproval(item, "approved", now, "operator-one", "operator-one");
  assert.equal(correctOperator.ok, true);
  assert.equal(item.reviewedBy, "operator-one");
  assert.equal(item.executionEnabled, false);
  assert.equal(item.executionStatus, "not_executed");
});

test("approval owner identity is protected by the request integrity digest", () => {
  const { createApprovalRecord, reviewApproval } = require("../lib/approval-policy");
  const item = createApprovalRecord({
    title: "Review calendar change",
    details: "Review the exact calendar change before any future action.",
    actionType: "other",
    risk: "medium"
  }, new Date(), "operator-one").value;
  item.ownerId = "operator-two";
  const result = reviewApproval(item, "approved", new Date(), "operator-two", "operator-two");
  assert.equal(result.ok, false);
  assert.match(result.error, /integrity check failed/i);
  assert.equal(item.status, "pending");
});


test("approval review is bound to the creating authenticated session", () => {
  const { createApprovalRecord, reviewApproval } = require("../lib/approval-policy");
  const now = new Date("2026-11-30T12:00:00.000Z");
  const item = createApprovalRecord({
    title: "Review calendar change",
    details: "Review the exact calendar change before any future action.",
    actionType: "other",
    risk: "medium"
  }, now, "operator", "session-alpha").value;
  assert.equal(typeof item.ownerSessionId, "string");
  assert.equal(item.ownerSessionId.length, 64);
  const otherSession = reviewApproval(item, "approved", now, "operator", "operator", "session-beta");
  assert.equal(otherSession.ok, false);
  assert.equal(otherSession.conflict, true);
  assert.match(otherSession.error, /different authenticated session/i);
  assert.equal(item.status, "pending");
  const creatingSession = reviewApproval(item, "approved", now, "operator", "operator", "session-alpha");
  assert.equal(creatingSession.ok, true);
  assert.equal(creatingSession.value.executionEnabled, false);
});

test("approval session binding is protected by the request digest", () => {
  const { createApprovalRecord, reviewApproval } = require("../lib/approval-policy");
  const item = createApprovalRecord({
    title: "Review exact operation",
    details: "Do not alter this request after it is created.",
    actionType: "other",
    risk: "medium"
  }, new Date(), "operator", "session-alpha").value;
  item.ownerSessionId = "0".repeat(64);
  const result = reviewApproval(item, "approved", new Date(), "operator", "operator", "session-alpha");
  assert.equal(result.ok, false);
  assert.match(result.error, /integrity check failed/i);
});


test("approval records are visible only to their owning operator and authenticated session",()=>{
 const {createApprovalRecord,canAccessApproval}=require("../lib/approval-policy");
 const item=createApprovalRecord({title:"Private message draft",details:"Review exact private content before any external action.",actionType:"send_message",risk:"high"},new Date(),"operator-one","session-alpha").value;
 assert.equal(canAccessApproval(item,"operator-one","session-alpha"),true);
 assert.equal(canAccessApproval(item,"operator-two","session-alpha"),false);
 assert.equal(canAccessApproval(item,"operator-one","session-beta"),false);
 assert.equal(canAccessApproval(item,"operator-one",""),false);
 const legacy={id:"legacy",status:"pending"};
 assert.equal(canAccessApproval(legacy,"operator-one","session-alpha"),true);
});


test("new approvals receive risk-based SLA deadlines independent of expiry TTL",()=>{
 const {createApprovalRecord,SLA_TARGETS_MS,getSlaState}=require("../lib/approval-policy");
 const now=new Date("2026-11-30T12:00:00.000Z");
 for(const risk of ["critical","high","medium","low"]){
  const item=createApprovalRecord({title:"Review sensitive request",details:"Inspect the request and decide whether it may proceed.",actionType:"other",risk},now).value;
  assert.equal(item.slaPolicyVersion,1);
  assert.equal(Date.parse(item.slaDueAt)-now.getTime(),SLA_TARGETS_MS[risk]);
  assert.equal(getSlaState(item,now.getTime()).status,"on_track");
  assert.equal(getSlaState(item,Date.parse(item.slaDueAt)).status,"breached");
  item.status="approved";
  assert.equal(getSlaState(item,now.getTime()).status,"closed");
 }
});

test("legacy approval records get a deterministic risk-based SLA fallback",()=>{
 const {getSlaState,SLA_TARGETS_MS}=require("../lib/approval-policy");
 const createdAt="2026-11-30T12:00:00.000Z";
 const item={status:"pending",risk:"high",createdAt};
 assert.equal(getSlaState(item,Date.parse(createdAt)+SLA_TARGETS_MS.high-1).status,"due_soon");
 assert.equal(getSlaState(item,Date.parse(createdAt)+SLA_TARGETS_MS.high).status,"breached");
 assert.equal(getSlaState({status:"pending",createdAt:"bad"},Date.now()).status,"unknown");
});


test("review completed within SLA stays closed after its deadline passes",()=>{
 const {createApprovalRecord,reviewApproval,getSlaState}=require("../lib/approval-policy");
 const createdAt=new Date("2026-11-30T12:00:00.000Z");
 const item=createApprovalRecord({title:"Review on-time request",details:"Complete the review before the risk-based SLA expires.",actionType:"other",risk:"high"},createdAt).value;
 const reviewedAt=new Date("2026-11-30T13:00:00.000Z");
 assert.equal(reviewApproval(item,"approved",reviewedAt).ok,true);
 assert.equal(getSlaState(item,new Date("2026-12-02T00:00:00.000Z").getTime()).status,"closed");
});


test("Gmail and WhatsApp approvals bind the displayed target to the exact payload recipient", () => {
 const base={title:"Review message recipient",details:"The recipient shown in the Approval Center must match the payload recipient exactly.",actionType:"send_message",risk:"high",capabilityId:"gmail.send",target:"person@example.com",actionPayload:{to:"person@example.com",subject:"Approved",body:"Reviewed message"}};
 assert.equal(validateApprovalRequest(base).ok,true);
 assert.equal(validateApprovalRequest({...base,actionPayload:{...base.actionPayload,to:"attacker@example.com"}}).ok,false);
 assert.equal(validateApprovalRequest({...base,actionPayload:{subject:"Approved",body:"Reviewed message"}}).ok,false);
 assert.equal(validateApprovalRequest({...base,actionType:"other"}).ok,false);
 const whatsapp={...base,capabilityId:"whatsapp.send",target:"8801712345678",actionPayload:{to:"8801712345678",body:"Reviewed message"}};
 assert.equal(validateApprovalRequest(whatsapp).ok,true);
 assert.equal(validateApprovalRequest({...whatsapp,actionPayload:{...whatsapp.actionPayload,to:"8801999999999"}}).ok,false);
});

test("recipient binding is part of the immutable approval request fingerprint",()=>{
 const {createApprovalRecord,reviewApproval}=require("../lib/approval-policy");
 const item=createApprovalRecord({title:"Send exact email",details:"The reviewed recipient must remain unchanged through approval.",actionType:"send_message",risk:"high",capabilityId:"gmail.send",target:"person@example.com",actionPayload:{to:"person@example.com",subject:"Approved",body:"Exact body"}},new Date(),"operator","session").value;
 item.target="attacker@example.com";
 assert.equal(reviewApproval(item,"approved",new Date(),"operator","operator","session").ok,false);
 assert.equal(item.status,"pending");
});
