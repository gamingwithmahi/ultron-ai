"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {normalizeRelativePath,validateCodingProposal,getCodingAgentCapabilities}=require("../lib/coding-agent-policy");
function proposal(file){return validateCodingProposal({title:"Add safe coding proposal",summary:"Create a reviewable code change without executing commands or writing files.",files:[file]});}
test("accepts a bounded create proposal with exact unified-diff paths",()=>{
 const result=proposal({path:"lib/example.js",operation:"create",patch:"--- /dev/null\n+++ b/lib/example.js\n@@ -0,0 +1,2 @@\n+\"use strict\";\n+module.exports = {};\n"});
 assert.equal(result.ok,true); assert.equal(result.value.status,"proposal_only"); assert.equal(result.value.safety.directWorkspaceWrites,false); assert.match(result.value.digest,/^[a-f0-9]{64}$/);
});
test("accepts a modify proposal only when both diff paths match the target",()=>{
 const result=proposal({path:"lib/example.js",operation:"modify",patch:"--- a/lib/example.js\n+++ b/lib/example.js\n@@ -1 +1 @@\n-old\n+new\n"}); assert.equal(result.ok,true);
});
test("rejects traversal, absolute paths, protected files and hidden paths",()=>{
 for(const path of ["../server.js","/etc/passwd","lib/../../.env",".env","config/.env.production",".git/config",".github/workflows/deploy.yml","node_modules/pkg/index.js"]) assert.throws(()=>normalizeRelativePath(path));
});
test("rejects mismatched diff paths and binary patches",()=>{
 const mismatch=proposal({path:"lib/example.js",operation:"modify",patch:"--- a/lib/other.js\n+++ b/lib/other.js\n@@ -1 +1 @@\n-a\n+b\n"}); assert.equal(mismatch.ok,false);
 const binary=proposal({path:"lib/example.js",operation:"create",patch:"--- /dev/null\n+++ b/lib/example.js\nGIT binary patch\n"}); assert.equal(binary.ok,false);
});
test("rejects credential-like material and duplicate paths",()=>{
 const secret=proposal({path:"lib/example.js",operation:"create",patch:'--- /dev/null\n+++ b/lib/example.js\n+const token = "Bearer abcdefghijklmnopqrstuvwxyz123456";\n'}); assert.equal(secret.ok,false);
 const duplicate=validateCodingProposal({title:"Duplicate path test",summary:"This proposal intentionally repeats a file path to test validation.",files:[{path:"lib/example.js",operation:"create",patch:"--- /dev/null\n+++ b/lib/example.js\n+x\n"},{path:"lib/example.js",operation:"modify",patch:"--- a/lib/example.js\n+++ b/lib/example.js\n-x\n+y\n"}]}); assert.equal(duplicate.ok,false);
});
test("advertises no shell, network, direct writes, or delete capability",()=>{
 const capabilities=getCodingAgentCapabilities(); assert.equal(capabilities.canRunShellCommands,false); assert.equal(capabilities.canAccessNetwork,false); assert.equal(capabilities.canWriteWorkspaceFiles,false); assert.equal(capabilities.canDeleteFiles,false); assert.equal(capabilities.requiresHumanApprovalBeforeAnyFutureApply,true);
});

test("rejects multi-file header smuggling inside a single-file patch",()=>{
 const result=proposal({path:"lib/example.js",operation:"modify",patch:"--- a/lib/example.js\n+++ b/lib/example.js\n@@ -1 +1 @@\n-old\n+new\n--- a/lib/other.js\n+++ b/lib/other.js\n@@ -1 +1 @@\n-x\n+y\n"});
 assert.equal(result.ok,false);assert.match(result.error,/exactly one old and one new file header/);
});
