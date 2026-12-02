# ULTRON — Personal AI Command Center

ULTRON is a self-hosted, operator-controlled AI dashboard built with Node.js, Express, and PostgreSQL. It provides authenticated AI chat, optional text-to-speech, operator-managed knowledge and tasks, approval records, maintenance jobs, health telemetry, and read-only Google Workspace integrations.

> Production note: CI success is not a substitute for live database, provider, backup-restore, and security acceptance tests. Complete the checklist below before storing important data.

## Features
- Responsive command-center dashboard with health telemetry and diagnostics.\n- Evidence-first public web research with source provenance, domain deduplication, publication-date handling, freshness labels, and conservative evidence-quality assessment.
- Administrator setup and login using Node.js scrypt password hashing.
- Signed HTTP-only session cookies, server-side revocation, CSRF validation, rate limiting, and a hash-chained audit integrity check.
- Gemini or OpenAI server-side chat; provider credentials never enter browser code.
- Optional ElevenLabs text-to-speech for chat replies and the welcome greeting.
- PostgreSQL-backed application state, migrations, projections, and durable maintenance jobs.
- Local JSON storage for development only.
- Operator-managed approvals, tasks, workflows, reminders, notifications, hash-chained audit events with integrity verification, and knowledge records.
- Read-only Gmail and Google Calendar OAuth integration.
- Graceful shutdown and GitHub Actions CI on Node.js 22, 24, and 26.

## Capability boundaries
ULTRON is an operator-controlled assistant foundation, not an unrestricted autonomous agent. Gmail and Calendar access is read-only. Approval records do not execute external actions. New audit events are SHA-256 hash-chained and can be checked for accidental or unauthorized modification; this is tamper-evident, not immutable against an administrator who can rewrite the database and recompute hashes. Historical pre-upgrade events remain readable as legacy, unsealed records. YouTube, WhatsApp, Android calling, live market feeds, and real trading are not active capabilities in this release. Chat history is held in the browser session and is not written to the ULTRON database by the chat route. Knowledge records are stored only when the operator explicitly saves them.

## Session security and device inventory
- The authenticated `GET /api/security/sessions` endpoint lists active sessions with a non-secret SHA-256 session reference, creation/expiry timestamps, and a bounded User-Agent label.
- Raw session bearer tokens and client IP addresses are never returned or stored by this inventory feature.
- The CSRF-protected `POST /api/security/sessions/revoke-others` endpoint revokes every other active session while preserving the operator's current session.
- PostgreSQL installations store the User-Agent label through migration 5; local development stores the same metadata in process memory. Session durability still depends on PostgreSQL.
- The Security Center provides an explicit confirmation before revoking other sessions.

## Capability policy and safety boundary
- The authenticated `GET /api/security/capabilities` endpoint exposes the live, read-only capability matrix with `Cache-Control: no-store`.
- Capability evaluation is deny-by-default. Unknown capability identifiers are denied.
- Runtime provider reads pass through a shared server-side authorization guard before a Google API request is made. A denied or unknown capability stops before provider access; approval metadata cannot override policy.
- The guard is an authorization boundary, not an external-action executor. It does not grant Gmail write, WhatsApp send, money transfer, or real-trading functionality.
- Gmail metadata and Calendar event reads remain disabled until the operator explicitly enables Google Workspace read access in Privacy Controls; a connected provider is still required.
- Gmail sending/modification, WhatsApp sending, money transfers, real-money trading, Calendar writes, YouTube publishing, and permanent external file deletion are hard-denied in the policy.
- An approval record is a review record only. Approval does not grant a capability, create an executor, or enable external execution.
- The matrix is a policy/status surface, not proof that a third-party provider is connected or that an integration is operational.

## Tech stack
- Node.js 22+, Express 5, PostgreSQL (`pg`)
- Helmet, express-rate-limit
- Vanilla JavaScript, HTML, and CSS
- Gemini API or OpenAI Responses API
- Optional ElevenLabs Text-to-Speech
- GitHub Actions

## Requirements
- Node.js 22 or newer and npm
- PostgreSQL for production
- Provider credentials for AI and voice features you want to enable

## Local installation
```bash
git clone https://github.com/gamingwithmahi/ultron-ai.git
cd ultron-ai
npm install
cp .env.example .env
```

Edit `.env` locally. Generate three different strong secrets for setup, session signing, and token encryption. For local-only development, `DATABASE_URL` may be empty and ULTRON uses `data/store.json`.

Start the server:
```bash
npm start
```

Open http://127.0.0.1:8080. On first run, create the administrator using `ULTRON_SETUP_KEY`. Keep the setup key private.

## Environment variables
| Variable | Required | Purpose |
|---|---:|---|
| `NODE_ENV` | Production | Set to `production` on the host. |
| `HOST` | Host-dependent | Use `0.0.0.0` on Render/container hosts. |
| `PORT` | Host-dependent | Host-provided port; defaults to 8080. |
| `TRUST_PROXY` | If behind proxy | Set `true` only behind a trusted reverse proxy. |
| `ULTRON_SETUP_KEY` | Yes | Strong initial setup key; production config validation requires it. |
| `ULTRON_SESSION_SECRET` | Yes | Independent session-cookie signing secret. |
| `ULTRON_TOKEN_ENCRYPTION_KEY` | Yes | Independent encryption key for Google OAuth tokens. |
| `DATABASE_URL` | Production | PostgreSQL connection string; required for durable production state. |
| `PGSSLMODE` | Production | For Render internal connections use `require` (TLS with self-signed cert support); for external endpoints use `verify-full` when possible; `disable` is local-only. |
| `AI_MODE` | Optional | `cloud` (default) or `offline` (loopback Ollama only). |
| `ULTRON_OLLAMA_URL` | Offline mode | Local Ollama endpoint; loopback only, defaults to `http://127.0.0.1:11434`. |
| `ULTRON_LOCAL_MODEL` | Offline mode | Installed local model; defaults to `qwen2.5:3b`. |
| `AI_PROVIDER` | Cloud mode | `gemini` or `openai`. |
| `GEMINI_API_KEY` | Gemini | Server-side Gemini API key. |
| `GEMINI_MODEL` | Gemini | Model identifier; defaults to `gemini-3.5-flash-lite`. |
| `OPENAI_API_KEY` | OpenAI | Server-side OpenAI API key. |\n| `BRAVE_SEARCH_API_KEY` | Optional research | Server-side Brave Search API key; enables authenticated, rate-limited public web research. Keep private; without it the Research Engine reports not configured and does not fabricate results. |
| `OPENAI_MODEL` | OpenAI | Model identifier; defaults to `gpt-6.2-astra`. |
| `ELEVENLABS_API_KEY` | Voice | Server-side ElevenLabs API key with Text to Speech permission. |
| `ELEVENLABS_VOICE_ID` | Voice | Voice ID accessible to that ElevenLabs account. |
| `ELEVENLABS_MODEL_ID` | Voice | TTS model; defaults to `eleven_multilingual_v2`. |
| `GOOGLE_CLIENT_ID` | Google OAuth | OAuth client ID. |
| `GOOGLE_CLIENT_SECRET` | Google OAuth | OAuth client secret. |
| `GOOGLE_REDIRECT_URI` | Google OAuth | Must exactly match the callback URL registered in Google Cloud. |
| `ULTRON_DATA_DIR` | Optional | Local JSON storage directory; development only. |

Never commit `.env`, database URLs, API keys, OAuth secrets, access tokens, or encryption keys. `.env.example` contains placeholders only.

## Verification
```bash
npm run check
```
This runs JavaScript syntax checks and the Node.js test suite. GitHub Actions runs the checks on Node.js 22, 24, and 26 for pushes and pull requests to `main`.

## Render deployment
1. Create a Render Node web service connected to this repository and the `main` branch.
2. Provision a managed PostgreSQL database in the same region.
3. Set build command to `npm install --no-audit --no-fund` and start command to `npm start`.
4. Set health check path to `/api/health`.
5. Set `NODE_ENV=production`, `HOST=0.0.0.0`, and `TRUST_PROXY=true`.
6. Configure independent strong values for `ULTRON_SETUP_KEY`, `ULTRON_SESSION_SECRET`, and `ULTRON_TOKEN_ENCRYPTION_KEY`.
7. Set `DATABASE_URL` from the database's internal connection string and use `PGSSLMODE=require` for Render internal URLs (TLS without certificate verification). For external URLs, use `PGSSLMODE=verify-full` when the certificate chain is trusted.
8. Add AI and ElevenLabs credentials privately in the host's environment settings. Never put secrets in source files or chat.
9. Deploy, verify `/api/health`, complete administrator setup, and test login, chat, voice, database persistence, and logout.

Render free web services may sleep when idle and use ephemeral local filesystems. Free PostgreSQL instances have limited retention and may expire. Free resources are for previews, not important production data. Upgrade to a persistent plan and establish tested backups before real use.

## Production deployment checklist
- [ ] HTTPS enabled; production secrets are strong, unique, and private.
- [ ] PostgreSQL transport encryption enabled; use `verify-full` for external database URLs and `require` for Render internal URLs with self-signed TLS.
- [ ] Database backup and restore procedure tested.
- [ ] Administrator setup completed; initial setup key stored securely and administrator password unique.
- [ ] Login, logout, session expiry, CSRF rejection, and rate-limit behavior tested.
- [ ] Gemini/OpenAI chat tested with the production provider and quota.
- [ ] ElevenLabs key permission, voice access, quota, and browser autoplay fallback tested.
- [ ] Gmail/Calendar OAuth redirect and least-privilege scopes tested if enabled.
- [ ] Health endpoint, logs, uptime, and alerting reviewed.
- [ ] Mobile, tablet, keyboard navigation, focus visibility, and reduced-motion behavior checked.
- [ ] No secrets, personal content, or raw prompts in application logs.
- [ ] CI passes on all supported Node versions; deploy and rollback procedure documented.

## Security and operations
- Use HTTPS in production and rotate any credential that has been exposed.
- Keep provider keys server-side and grant minimum provider permissions.
- Treat prompts, email content, documents, and model output as untrusted data.
- Keep external write actions disabled unless a separately reviewed executor, approval policy, audit trail, and rollback plan exist.
- Configure database backups and periodically test restoration.
- Monitor application logs and provider quotas without logging secrets or personal content.

See [SECURITY.md](SECURITY.md), [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md), [docs/OPERATIONS_RUNBOOK.md](docs/OPERATIONS_RUNBOOK.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), and [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md).

## License
All rights reserved.


## System health and security events\n- The authenticated System Monitor exposes process CPU sampling, Node memory usage, host memory pressure, uptime, and a measured PostgreSQL `SELECT 1` latency. Values are live measurements at request time, not estimates or dashboard placeholders.\n- Detailed health telemetry is private, `no-store`, and excludes environment variables, process identifiers, credentials, and raw request headers. CPU sampling uses a short bounded interval.\n- Failed administrator sign-in and rejected password-change events appear in the dashboard security feed. A local in-app alert is rate-limited; no email, WhatsApp, SMS, or push alert is sent.\n- Security events are operational visibility, not an intrusion detection service. They do not capture IP addresses or usernames.\n\n## Progressive Web App (PWA)
- The authenticated command center at `/admin` declares an installable web app manifest and ULTRON icon.
- On supported secure origins, the browser registers a service worker for a small, explicit public-asset allowlist.
- Only the public stylesheet, application script, icon, and manifest are eligible for offline asset caching.
- Navigation documents, login/session responses, API responses, operator records, and non-GET requests are never cached by the service worker.
- The PWA is not an offline AI system: authentication, chat, database-backed features, and all API operations still require the server.
- Browser installation availability and behavior depend on the browser and operating system. Use the browser's own Install or Add to Home Screen option when offered.
- PWA privacy boundaries and manifest wiring are covered by `tests/pwa.test.js`.

## Autonomous Intelligence & Executive Brain v1
- The authenticated `/api/executive/brain` endpoint composes the existing agent registry, task ranking, workflow/reminder state, approval queue, notifications, and permitted Gmail/Calendar read-only metadata into one deterministic executive snapshot.
- Central routing uses bounded intent rules and reports the selected agent; it does not imply that an unconfigured provider or planned agent can run.
- Task coordination creates internal handoff proposals with explicit target-agent availability. Handoffs are review suggestions only; they do not start agents, call external services, or change task state.
- Decision support cites the current workspace evidence it used and reports insufficient data rather than inventing missing facts.
- Daily briefing ranks active work, flags overdue/blocked items, pending high-risk approvals, security alerts, reminders, calendar events, and read-only inbox counts.
- Risk analysis fails closed for unknown capabilities. Sensitive actions require explicit operator approval; approved records remain review-only and never enable execution.
- Gmail and Calendar inputs continue through the existing read-only capability guard and privacy settings. No Gmail send/modify, WhatsApp send, money transfer, real trading, publishing, or other external-write executor is added.
- Dashboard refreshes the Executive Brain after task and approval changes. PWA static cache version is incremented; authenticated API responses remain uncached.
- Automated coverage is in `tests/executive-brain.test.js`; this deterministic planning layer is not a claim of autonomous LLM agent execution.


## Verified Research Engine
- The authenticated `GET /api/research?q=...` endpoint uses the fixed Brave Search API endpoint; user-supplied URLs are never fetched by the server.
- Configure `BRAVE_SEARCH_API_KEY` privately in the host environment to enable live search. Without the key, the endpoint returns an explicit `RESEARCH_PROVIDER_NOT_CONFIGURED` response and never fabricates sources.
- Queries are bounded to 240 characters, the endpoint is rate-limited, provider calls time out after 10 seconds, and oversized/invalid provider responses are rejected.
- Results are HTTPS-only, deduplicated by canonical URL, limited to eight sources, and include domain, retrieval timestamp, provider-supplied publication timestamp (when parseable), freshness, and a coarse domain-authority label.
- Confidence describes evidence coverage only; it is not a factual truth score. Search snippets are leads, not verified full-text evidence. Users must open primary sources and check claim-level support.\n- Claim review extracts candidate sentences from provider snippets, keeps origin URLs/domains, and uses lexical overlap to surface possible corroboration or conflicts across different domains. These are review hints only—not semantic verification, fact-checking, or proof. Same-domain copies are not treated as independent support.
- Research is read-only and is not connected to Gmail, WhatsApp, payments, broker execution, publishing, or any external-write executor.


## Optional local AI mode
See [docs/LOCAL_AI_MODE.md](docs/LOCAL_AI_MODE.md). Local mode is opt-in, loopback-only, and never silently falls back to cloud providers. A Render-hosted service cannot access an Ollama server running on a separate phone through localhost.
