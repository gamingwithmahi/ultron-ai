# ULTRON Safe Coding Agent

ULTRON may use selected development-agent workflow ideas from OpenCode, but it does not embed or execute the OpenCode monorepo.

## Initial integration boundary

The first integration is deliberately proposal-only. It can validate a bounded unified diff and produce a reviewable proposal record. It does not:
- execute shell commands, scripts, package managers, or terminal tools;
- access the network or arbitrary local files;
- read environment files, credentials, private keys, sessions, or OAuth tokens;
- write, overwrite, or delete workspace files;
- bypass ULTRON's Approval Center or existing capability policy.

Only text-based create/modify proposals for allowlisted source and documentation file types are accepted. Paths are relative, traversal-safe, and restricted away from credential and build directories. Binary patches, oversized patches, duplicate paths, mismatched diff headers, and obvious credential material are rejected.

## Approval and future execution

Every proposal is a review artifact, not an executable approval. The digest binds the title, summary, file paths, operations, and exact patch text. Any future apply feature must:
1. Revalidate the proposal and digest server-side.
2. Bind approval to the exact digest, operator, authenticated session, workspace, and target files.
3. Apply changes in an isolated disposable workspace/container with resource and network limits.
4. Run tests and static checks without production credentials.
5. Show the resulting diff and test report.
6. Require a separate explicit operator approval before merging or deploying.
7. Preserve audit evidence and provide rollback.

The current module intentionally has no apply function. Do not add an execution endpoint until the sandbox, workspace identity, approval capability, audit trail, and rollback path are implemented and tested.

## Relationship to OpenCode

The uploaded OpenCode source is a separate Bun-based coding-agent monorepo. Its own security guidance states that the permission system is not a security sandbox and recommends Docker/VM isolation when isolation is required. ULTRON therefore borrows workflow concepts only; it does not copy the monorepo or treat its permission prompts as a security boundary.

## Verification

Run the repository test suite with npm test. The coding-agent policy tests are included in Node's test discovery.

## Proposal API (current implementation)

The authenticated API is proposal-only:
- `GET /api/coding-agent/capabilities` returns the current disabled-capability manifest.
- `GET /api/coding-agent/proposals` lists metadata for the current operator and authenticated session.
- `GET /api/coding-agent/proposals/:id` returns one proposal only to its owning operator/session.
- `POST /api/coding-agent/proposals` accepts a bounded unified-diff proposal; it requires the normal CSRF token and has a dedicated rate limit.

Proposal records are persisted in ULTRON's existing application state, capped at 200 globally and 50 per authenticated session. Duplicate digests are replayed only within the same operator/session scope. List responses omit patch bodies; detail responses are owner-scoped. The API does not include an apply, shell, network, file-write, delete, merge, or deploy route.

The JSON parser limit is 160 KB to accommodate bounded patch proposals; the policy still enforces the stricter 128 KB combined patch limit and a maximum of 20 files. Review this request-size tradeoff before adding any broader agent payloads.

These endpoints are backend foundations, not a finished visual Coding Workspace. UI integration and isolated sandbox execution remain separate milestones and must not be inferred as complete.
