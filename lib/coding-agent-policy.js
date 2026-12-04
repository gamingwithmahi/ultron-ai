"use strict";
const crypto = require("node:crypto");
const MAX_FILES = 20;
const MAX_PATCH_BYTES = 128 * 1024;
const BLOCKED_SEGMENTS = new Set([".git","node_modules",".next",".output","dist","build","coverage",".ssh",".aws",".config"]);
const BLOCKED_NAMES = new Set([".env",".env.local",".env.production",".npmrc",".pypirc","id_rsa","id_ed25519","credentials.json","service-account.json"]);
const ALLOWED_EXTENSIONS = new Set([".js",".cjs",".mjs",".ts",".tsx",".jsx",".json",".md",".txt",".yml",".yaml",".toml",".css",".html",".sql",".sh",".py",".go",".rs",".java",".kt",".xml",".svg"]);
const SECRET_PATTERNS = [/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/i,/\bAKIA[0-9A-Z]{16}\b/,/\bgh[pousr]_[A-Za-z0-9]{20,}\b/,/\bAIza[0-9A-Za-z_-]{30,}\b/,/\bBearer\s+[A-Za-z0-9._~+/=-]{24,}/i,/\b(?:api[_-]?key|client[_-]?secret|access[_-]?token|refresh[_-]?token)\s*[:=]\s*["'][^"']{12,}["']/i];
function normalizeRelativePath(value) {
  if (typeof value !== "string" || !value || value.length > 240) throw new Error("A relative workspace path of 1–240 characters is required");
  if (value.includes("\\") || value.startsWith("/") || /^[A-Za-z]:/.test(value)) throw new Error("Absolute paths and platform-specific separators are not allowed");
  if (/[\u0000-\u001f\u007f]/.test(value)) throw new Error("Control characters are not allowed in paths");
  const parts=value.split("/");
  if(parts.some(part=>!part||part==="."||part==="..")) throw new Error("Path traversal and empty path segments are not allowed");
  if(parts.some(part=>BLOCKED_SEGMENTS.has(part.toLowerCase()))) throw new Error("The target path is inside a protected directory");
  const filename=parts[parts.length-1].toLowerCase();
  if(BLOCKED_NAMES.has(filename)||filename.startsWith(".env.")) throw new Error("Credential and environment files are protected");
  if(parts.some(part=>part.startsWith("."))) throw new Error("Hidden workspace paths are not allowed");
  const dot=filename.lastIndexOf("."), extension=dot>=0?filename.slice(dot):"";
  if(!ALLOWED_EXTENSIONS.has(extension)) throw new Error("This file type is not enabled for coding proposals");
  return parts.join("/");
}
function parsePatchPaths(patch) {
  const lines=patch.split(/\r?\n/), oldHeaders=lines.filter(line=>line.startsWith("--- ")), newHeaders=lines.filter(line=>line.startsWith("+++ "));
  if(oldHeaders.length!==1||newHeaders.length!==1) throw new Error("Each proposal patch must contain exactly one old and one new file header");
  const oldLine=oldHeaders[0],newLine=newHeaders[0];
  const clean=value=>value.split("\t")[0].trim();
  return {oldPath:clean(oldLine.slice(4)),newPath:clean(newLine.slice(4))};
}
function patchPathMatches(headerPath,expectedPath,prefix) {
  if(headerPath==="/dev/null") return false;
  const normalized=headerPath.startsWith(prefix)?headerPath.slice(2):headerPath;
  return normalized===expectedPath;
}
function containsCredentialMaterial(value) { return SECRET_PATTERNS.some(pattern=>pattern.test(value)); }
function validateCodingProposal(input) {
  input=input&&typeof input==="object"&&!Array.isArray(input)?input:{};
  const title=typeof input.title==="string"?input.title.trim():"", summary=typeof input.summary==="string"?input.summary.trim():"";
  if(title.length<3||title.length>120) return {ok:false,error:"Title must be 3–120 characters"};
  if(summary.length<10||summary.length>2000) return {ok:false,error:"Summary must be 10–2,000 characters"};
  if(!Array.isArray(input.files)||input.files.length<1||input.files.length>MAX_FILES) return {ok:false,error:"A proposal must contain 1–20 files"};
  const seen=new Set(), files=[]; let totalBytes=0;
  try {
    for(const entry of input.files) {
      if(!entry||typeof entry!=="object"||!["create","modify"].includes(entry.operation)) throw new Error("Only create and modify proposals are supported");
      const path=normalizeRelativePath(entry.path);
      if(seen.has(path)) throw new Error("A proposal cannot target the same path more than once");
      seen.add(path);
      if(typeof entry.patch!=="string"||!entry.patch.trim()) throw new Error("Each file requires a unified diff");
      totalBytes+=Buffer.byteLength(entry.patch,"utf8");
      if(totalBytes>MAX_PATCH_BYTES) throw new Error("The combined patch exceeds the 128 KB limit");
      if(/^(?:GIT binary patch|Binary files )/m.test(entry.patch)) throw new Error("Binary patches are not supported");
      if(containsCredentialMaterial(entry.patch)) throw new Error("The patch appears to contain credential material");
      const headers=parsePatchPaths(entry.patch);
      if(entry.operation==="create") {
        if(headers.oldPath!=="/dev/null"||!patchPathMatches(headers.newPath,path,"b/")) throw new Error("Create patch headers must use /dev/null and the exact new target path");
      } else if(!patchPathMatches(headers.oldPath,path,"a/")||!patchPathMatches(headers.newPath,path,"b/")) {
        throw new Error("Modify patch headers must match the exact target path");
      }
      files.push({path,operation:entry.operation,patch:entry.patch});
    }
  } catch(error) { return {ok:false,error:error.message}; }
  const canonical=JSON.stringify({title,summary,files}), digest=crypto.createHash("sha256").update(canonical).digest("hex");
  return {ok:true,value:{id:crypto.randomUUID(),title,summary,files,digest,status:"proposal_only",createdAt:new Date().toISOString(),safety:{requiresApproval:true,shellExecution:false,networkAccess:false,directWorkspaceWrites:false,fileDeletion:false,credentialFilesAllowed:false}}};
}
function getCodingAgentCapabilities() {
  return Object.freeze({mode:"proposal_only",canInspectProvidedText:true,canGenerateUnifiedDiffs:true,canRunShellCommands:false,canAccessNetwork:false,canWriteWorkspaceFiles:false,canDeleteFiles:false,canReadCredentials:false,requiresHumanApprovalBeforeAnyFutureApply:true,allowedOperations:["create","modify"],maxFiles:MAX_FILES,maxPatchBytes:MAX_PATCH_BYTES});
}
module.exports={MAX_FILES,MAX_PATCH_BYTES,normalizeRelativePath,validateCodingProposal,getCodingAgentCapabilities};
