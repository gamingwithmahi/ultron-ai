"use strict";

const SEND_INTENT_RE = /\b(?:send|send it|send this|please send|send now|dispatch)\b|পাঠাও|পাঠিয়ে দাও|পাঠিয়ে দাও|সেন্ড করো|সেন্ড করে দাও/i;
const NEGATIVE_INTENT_RE = /\b(?:do not send|don't send|dont send|never send)\b|পাঠিও না|পাঠাবেন না|সেন্ড করো না/i;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE_RE = /(?:\+?\d[\d\s().-]{6,18}\d)/g;

function unique(values) { return [...new Set(values.filter(Boolean))]; }
function extractLabeled(text, labels) {
  for (const label of labels) {
    const escaped = label.replace(/[.*+?^\${}()|[\]\\]/g, "\\$&");
    const match = String(text || "").match(new RegExp("(?:^|\\n)\\s*" + escaped + "\\s*:\\s*([\\s\\S]*?)(?=\\n\\s*(?:To|Subject|Body|Message|প্রাপক|বিষয়|বার্তা|মেসেজ)\\s*:|$)", "i"));
    if (match && match[1].trim()) return match[1].trim();
  }
  return "";
}
function cleanPhone(value) { return String(value || "").replace(/[\s().+-]/g, ""); }

function resolveDirectSendIntent(messages) {
  const list = Array.isArray(messages) ? messages : [];
  const latest = [...list].reverse().find(item => item && item.role === "user");
  if (!latest || typeof latest.content !== "string") return { detected: false };
  const command = latest.content.trim();
  if (NEGATIVE_INTENT_RE.test(command) || !SEND_INTENT_RE.test(command)) return { detected: false };

  const userTexts = list.filter(item => item && item.role === "user" && typeof item.content === "string").map(item => item.content);
  const allUserText = userTexts.join("\n");
  const gmailMentioned = /\b(?:gmail|e-?mail)\b|জিমেইল|ইমেইল/i.test(allUserText);
  const whatsappMentioned = /\bwhats\s*app\b|হোয়াটসঅ্যাপ|হোয়াটসঅ্যাপ/i.test(allUserText);
  const channel = gmailMentioned === whatsappMentioned ? "" : gmailMentioned ? "gmail" : "whatsapp";

  const emailMatches = unique((allUserText.match(EMAIL_RE) || []).map(value => value.toLowerCase()));
  const phoneMatches = unique((allUserText.match(PHONE_RE) || []).map(cleanPhone).filter(value => value.length >= 10 && value.length <= 15));
  const to = channel === "gmail" && emailMatches.length === 1 ? emailMatches[0]
    : channel === "whatsapp" && phoneMatches.length === 1 ? phoneMatches[0] : "";

  let subject = extractLabeled(command, ["Subject", "বিষয়", "বিষয়"]);
  let body = extractLabeled(command, ["Body", "Message", "বার্তা", "মেসেজ"]);
  if (!body) {
    const priorDraft = [...list].reverse().find(item => item && item.role === "assistant" && typeof item.content === "string" &&
      /(?:^|\n)\s*(?:To|Subject|Body|Message|প্রাপক|বিষয়|বিষয়|বার্তা|মেসেজ)\s*:/i.test(item.content));
    if (priorDraft) {
      body = extractLabeled(priorDraft.content, ["Body", "Message", "বার্তা", "মেসেজ"]);
      if (!subject) subject = extractLabeled(priorDraft.content, ["Subject", "বিষয়", "বিষয়"]);
    }
  }

  const missing = [];
  if (!channel) missing.push("channel");
  if (channel === "gmail" && emailMatches.length !== 1) missing.push("recipient");
  if (channel === "whatsapp" && phoneMatches.length !== 1) missing.push("recipient");
  if (channel === "gmail" && !subject) missing.push("subject");
  if (!body) missing.push("message");
  if (channel === "whatsapp" && to && !/^\d{8,15}$/.test(to)) missing.push("recipient_format");

  if (missing.length) {
    const prompts = {
      channel: "কোন মাধ্যমে পাঠাব—Gmail নাকি WhatsApp?",
      recipient: "সঠিক প্রাপকের email address অথবা আন্তর্জাতিক format-এ WhatsApp নম্বর দাও।",
      recipient_format: "WhatsApp নম্বরটি country code-সহ digits-only format-এ দাও, যেমন 8801XXXXXXXXX।",
      subject: "Gmail-এর subject কী হবে?",
      message: "যে exact মেসেজটি পাঠাতে হবে, সেটি Message: ... লিখে দাও অথবা আগের ULTRON draft-এ Message: অংশটি নির্দিষ্ট করো।"
    };
    return { detected: true, ok: false, missing, reply: prompts[missing[0]] };
  }

  return { detected: true, ok: true, value: channel === "gmail" ? { channel, to, subject, body } : { channel, to, body } };
}

module.exports = { SEND_INTENT_RE, NEGATIVE_INTENT_RE, resolveDirectSendIntent };
