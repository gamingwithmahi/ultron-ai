# Google account connection

ULTRON supports a separate Gmail Send OAuth scope in addition to metadata-only Gmail and read-only Calendar connections. The send helper is a provider primitive, not an automatic workflow.

## Required server environment
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_REDIRECT_URI` — exact HTTPS callback URL: `https://YOUR-ULTRON-HOST/api/integrations/google/callback`
- `ULTRON_TOKEN_ENCRYPTION_KEY` — a long random secret (at least 32 characters); Render Blueprint now generates this automatically

The application derives a 256-bit AES key from this secret using SHA-256. Render generates it as a private environment secret. Store it only in the hosting provider environment; never paste secrets into chat, commit them, or put them in browser code.

## Google Cloud setup
1. Open https://console.cloud.google.com/apis/credentials
2. Create/select a Google Cloud project and configure the OAuth consent screen.
3. Create an OAuth Client ID of type **Web application**.
4. Add the ULTRON public origin to Authorized JavaScript origins.
5. Add the exact `GOOGLE_REDIRECT_URI` to Authorized redirect URIs.
6. Enable Gmail API and Google Calendar API for the project.
7. For metadata-only access, use `gmail.metadata`. For the separate sending connection, use only `gmail.send`. Keep Calendar at `calendar.readonly`. Never request `gmail.readonly` or `mail.google.com`.
8. Keep the client secret private and add all four values to the ULTRON Render service environment.

## Security model
- Separate consent flows request Gmail metadata-only (`gmail.metadata`) or Calendar read-only (`calendar.readonly`) scope. Gmail message bodies and snippets are not fetched or exposed.
- OAuth state is random, one-time, short-lived, and checked against an HttpOnly SameSite=Lax cookie and PostgreSQL record.
- Access and refresh tokens are encrypted with AES-256-GCM before storage.
- Disconnect revokes the Google token and deletes the encrypted token record. Existing Gmail connections using the older, broader `gmail.readonly` permission must be disconnected and their ULTRON access revoked from Google Account security settings before reconnecting.
- Gmail has a bounded plain-text MIME sender helper with recipient and header validation. It is not wired to a public send endpoint: the existing Approval Center records approval but does not authorize execution. An atomic exact-message approval executor with one-time consumption and replay protection is still required before live sending can be enabled.
- Calendar remains read-only; Gmail modification/deletion is not enabled.
- OAuth requires PostgreSQL. Without it, the integration stays disabled.
