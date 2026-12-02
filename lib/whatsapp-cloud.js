"use strict";
const crypto = require("node:crypto");
const DEFAULT_GRAPH_VERSION = "v23.0";
const PHONE_ID_RE = /^\d{5,30}$/;
const WABA_ID_RE = /^\d{5,30}$/;
const RECIPIENT_RE = /^\d{8,15}$/;
function config(env = process.env) {
  const version = String(env.WHATSAPP_GRAPH_API_VERSION || DEFAULT_GRAPH_VERSION);
  if (!/^v\d{1,3}\.\d{1,2}$/.test(version)) return null;
  const token = String(env.WHATSAPP_ACCESS_TOKEN || "");
  const phoneNumberId = String(env.WHATSAPP_PHONE_NUMBER_ID || "");
  const wabaId = String(env.WHATSAPP_BUSINESS_ACCOUNT_ID || "");
  if (token.length < 30 || token.length > 8192 || !PHONE_ID_RE.test(phoneNumberId) || !WABA_ID_RE.test(wabaId)) return null;
  return { token, phoneNumberId, wabaId, version };
}
function validateTextMessage({ to, body }) {
  if (typeof to !== "string" || !RECIPIENT_RE.test(to)) throw new Error("Recipient must be an international phone number in digits-only format");
  if (typeof body !== "string" || !body.trim() || body.length > 4096 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(body)) throw new Error("WhatsApp text must contain 1–4096 safe characters");
  return { to, body };
}
function approvalDigest(message) {
  return crypto.createHash("sha256").update(JSON.stringify({ capabilityId:"whatsapp.send", to:message.to, body:message.body })).digest("hex");
}
async function graphRequest(url, token, options = {}, fetchImpl = fetch) {
  const response = await fetchImpl(url, { ...options, headers: { ...(options.headers || {}), Authorization: "Bearer " + token }, signal: AbortSignal.timeout(10000) });
  const raw = await response.text().catch(() => "");
  if (Buffer.byteLength(raw, "utf8") > 24 * 1024) throw new Error("Meta Graph response exceeded the size limit");
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch { throw new Error("Meta Graph returned invalid JSON"); }
  if (!response.ok) {
    const error = new Error("Meta Graph request failed (HTTP " + response.status + ")");
    error.status = response.status;
    throw error;
  }
  return data;
}
async function verifyCredentials({ credentials = config(), fetchImpl = fetch } = {}) {
  if (!credentials) return { ok:false, verified:false, code:"WHATSAPP_CREDENTIALS_MISSING" };
  const base = "https://graph.facebook.com/" + credentials.version + "/";
  try {
    const [phone, account] = await Promise.all([
      graphRequest(base + encodeURIComponent(credentials.phoneNumberId) + "?fields=id,display_phone_number,verified_name", credentials.token, {}, fetchImpl),
      graphRequest(base + encodeURIComponent(credentials.wabaId) + "?fields=id", credentials.token, {}, fetchImpl)
    ]);
    if (String(phone.id) !== credentials.phoneNumberId || String(account.id) !== credentials.wabaId) return { ok:false, verified:false, code:"WHATSAPP_ID_MISMATCH" };
    return { ok:true, verified:true, phoneNumberId:phone.id, displayPhoneNumber:typeof phone.display_phone_number==="string"?phone.display_phone_number.slice(0,40):null, verifiedName:typeof phone.verified_name==="string"?phone.verified_name.slice(0,100):null, wabaId:account.id, outboundExecutionEnabled:false };
  } catch (error) {
    return { ok:false, verified:false, code:error.status===401||error.status===403?"WHATSAPP_TOKEN_REJECTED":"WHATSAPP_CREDENTIAL_CHECK_FAILED" };
  }
}
async function sendTextMessage({ credentials = config(), to, body, recipientOptIn = false, approval, fetchImpl = fetch } = {}) {
  if (!credentials) throw new Error("WhatsApp Cloud API credentials are not configured");
  const message = validateTextMessage({ to, body });
  if (recipientOptIn !== true) throw new Error("Recipient opt-in is required before WhatsApp messaging");
  if (!approval || approval.consumed !== true || approval.capabilityId !== "whatsapp.send" || approval.digest !== approvalDigest(message)) throw new Error("A consumed approval for this exact WhatsApp recipient and message is required");
  const url = "https://graph.facebook.com/" + credentials.version + "/" + encodeURIComponent(credentials.phoneNumberId) + "/messages";
  const result = await graphRequest(url, credentials.token, {
    method:"POST", headers:{"Content-Type":"application/json"},
    body:JSON.stringify({messaging_product:"whatsapp",recipient_type:"individual",to:message.to,type:"text",text:{preview_url:false,body:message.body}})
  }, fetchImpl);
  const id = result && result.messages && result.messages[0] && result.messages[0].id;
  if (typeof id !== "string" || !id || id.length > 256) throw new Error("Meta response did not contain a valid message ID");
  return { messageId:id };
}
module.exports = { DEFAULT_GRAPH_VERSION, config, validateTextMessage, approvalDigest, verifyCredentials, sendTextMessage };
