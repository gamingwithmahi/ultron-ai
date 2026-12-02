# Durable Multi-Agent Background Execution

- Agent Runs are queued in the existing PostgreSQL `ultron_jobs` table and processed by the allowlisted background worker.
- The browser receives HTTP 202 and polls an authenticated, owner-session-scoped status endpoint. Recent runs can be recovered after a page reload.
- The queue uses the existing idempotency table. A request key is scoped to the authenticated session and expires after 24 hours; reusing it with a different goal returns HTTP 409.
- Agent jobs have one attempt to prevent automatic repeat model charges after an ambiguous provider timeout. Failed jobs require an operator-initiated new run.
- The worker executes only the internal Research, Coding, Security, and Coordinator analysis. It has no tool, shell, browser, repository mutation, or connected-account execution capability.
- Job results remain in PostgreSQL and are visible only to the session owner through Agent Run endpoints. The general job monitor remains authenticated.
- PostgreSQL is mandatory. No in-memory fallback is used for durable Agent execution.
- Provider keys remain server-side. A run makes four model calls and may incur provider usage charges.
- Sensitive external actions remain disabled; approval does not unlock an executor.
