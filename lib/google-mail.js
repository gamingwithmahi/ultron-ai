"use strict";
const MAX_MESSAGE_BYTES = 96 * 1024;
const EMAIL_RE = /^[^\\s@<>(),;:\\[\\]\\\\"]{1,64}@[^\\s@<>(),;:\\[\\]\\\\"]{1,253}$/;
function cleanHeader(value, label, maxLength) {
  if (typeof value !== "string") throw new Error(label + " is required");
  const result = value.trim();
  if (!result || result.length > maxLength || /[\\r\\n\\x00-\\x1f\\x7f]/.test(result)) throw new Error("Invalid " + label);
  return result;
}
function validateMessage(input) {
  const to = cleanHeader(input && input.to, "recipient", 254);
  const subject = cleanHeader(input && input.subject, "subject", 250);
  const body = input && input.body;
  if (!EMAIL_RE.test(to)) throw new Error("A single valid recipient email address is required");
  if (typeof body !== "string" || !body.trim() || body.length > 60000 || /\\x00/.test(body)) throw new Error("Message body must contain 1–60000 characters");
  return { to, subject, body };
}
function buildRawMessage(input) {
  const message = validateMessage(input);
  const normalizedBody = message.body.replace(/\\r?\\n/g, "\\r\\n");
  const mime = ["To: " + message.to, "Subject: " + message.subject, "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: 8bit", "", normalizedBody].join("\\r\\n");
  if (Buffer.byteLength(mime, "utf8") > MAX_MESSAGE_BYTES) throw new Error("Encoded email exceeds the message size limit");
  return Buffer.from(mime, "utf8").toString("base64url");
}
async function sendMessage({ accessToken, message, fetchImpl = fetch }) {
  if (typeof accessToken !== "string" || !accessToken.trim() || accessToken.length > 16384) throw new Error("A valid Google access token is required");
  const raw = buildRawMessage(message);
  const response = await fetchImpl("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST", headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
    body: JSON.stringify({ raw }), signal: AbortSignal.timeout(10000)
  });
  const text = await response.text().catch(() => "");
  if (Buffer.byteLength(text, "utf8") > 16 * 1024) throw new Error("Gmail returned an oversized response");
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { throw new Error("Gmail returned an invalid response"); }
  if (!response.ok) { const error = new Error("Gmail send request failed (HTTP " + response.status + ")"); error.status = response.status; throw error; }
  if (!data || typeof data.id !== "string" || !data.id || data.id.length > 256) throw new Error("Gmail send response did not contain a valid message ID");
  return { messageId: data.id, threadId: typeof data.threadId === "string" ? data.threadId.slice(0, 256) : null };
}
module.exports = { MAX_MESSAGE_BYTES, validateMessage, buildRawMessage, sendMessage };
