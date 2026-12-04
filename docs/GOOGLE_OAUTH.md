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

## Gmail Send connection
- Enable **Gmail Send connection permission** separately in ULTRON Privacy Controls.
- In the Google Integrations panel, connect the separate **Gmail · SEND** connector. Its OAuth flow requests `gmail.send` only; it does not grant Gmail read or modify access.
- Use **VERIFY SEND SCOPE** to check the stored credential with Google's token-info endpoint. This does not send a message and does not unlock sending by itself.
- To send from ULTRON, the authenticated operator must issue an explicit `send_now` command with the exact recipient, subject, and body. The direct command endpoint authorizes that one exact message without a separate Approval Center review. Drafting or discussing a message does not send it.

## Security model
- Separate consent flows request Gmail metadata-only (`gmail.metadata`) or Calendar read-only (`calendar.readonly`) scope. Gmail message bodies and snippets are not fetched or exposed.
- OAuth state is random, one-time, short-lived, and checked against an HttpOnly SameSite=Lax cookie and PostgreSQL record.
- Access and refresh tokens are encrypted with AES-256-GCM before storage.
- Disconnect supports Gmail metadata, Gmail Send and Calendar; it attempts provider revocation and deletes the encrypted token record. Existing Gmail connections using the older, broader `gmail.readonly` permission must be disconnected and their ULTRON access revoked from Google Account security settings before reconnecting.
- Gmail has a bounded plain-text MIME sender helper with recipient and header validation. Sending is available only through the authenticated, CSRF-protected direct-command endpoint after an explicit `send_now` operator command, exact recipient/content validation, a required idempotency key, and a one-time atomic action claim. No separate Approval Center decision is required for that explicit command. Drafting or discussing a message never sends it. Provider outcomes are recorded; uncertain results are never automatically retried. The dedicated Gmail Send privacy permission must also be enabled.
- Calendar remains read-only; Gmail modification/deletion is not enabled.
- OAuth requires PostgreSQL. Without it, the integration stays disabled.
