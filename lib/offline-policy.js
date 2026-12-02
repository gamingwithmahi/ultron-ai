"use strict";

const net = require("node:net");

function isLoopbackHost(hostname) {
  const host = String(hostname || "").toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host === "::1" || host === "0:0:0:0:0:0:0:1") return true;
  if (host.startsWith("127.")) return host.split(".").length === 4 && host.split(".").every(n => /^\d+$/.test(n) && Number(n) <= 255);
  return false;
}

function assertLocalHttpUrl(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error("A valid local URL is required"); }
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Only HTTP(S) local endpoints are supported");
  if (!isLoopbackHost(url.hostname)) throw new Error("Offline mode permits loopback endpoints only");
  if (url.username || url.password) throw new Error("Credentials must not be embedded in endpoint URLs");
  return url;
}

function isPrivateOrLoopbackAddress(value) {
  const ip = String(value || "").split("%")[0];
  const kind = net.isIP(ip);
  if (kind === 4) {
    const parts = ip.split(".").map(Number);
    return parts[0] === 10 || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
      (parts[0] === 192 && parts[1] === 168) || parts[0] === 127 || (parts[0] === 169 && parts[1] === 254);
  }
  if (kind === 6) {
    const lower = ip.toLowerCase();
    return lower === "::1" || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80:");
  }
  return false;
}

module.exports = { isLoopbackHost, assertLocalHttpUrl, isPrivateOrLoopbackAddress };
