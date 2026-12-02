# External action execution

ULTRON exposes a server-side executor through the authenticated Approval Center. An external message is never sent when an approval is merely created or approved. The operator must press the separate Send approved control and confirm the exact recipient and content in the browser.

## Execution safeguards

- Only the exact approved gmail.send or whatsapp.send capability can reach a provider.
- The endpoint requires an authenticated administrator session, CSRF token, rate limit, PostgreSQL and a session-owned approval.
- The approval repository checks owner, session, approved state, request digest, capability and exact action digest inside a transaction. A unique database claim makes each approval single-use.
- Gmail requires a connected OAuth account with the exact gmail.send scope and Google Workspace access enabled in Privacy Settings.
- WhatsApp requires active, recipient-specific opt-in evidence in PostgreSQL. The evidence record is session-scoped and stores a one-way recipient hash, method and non-sensitive evidence reference; it does not store the phone number.
- The opt-in form is an operator attestation, not an automated Meta consent check. Only record consent when the recipient genuinely opted in and the cited evidence can be checked. Revoking any record revokes all active consent records for that same recipient in that session.
- A provider is called at most once. Network/timeout errors become uncertain; uncertain actions are never retried automatically.
- Audit records contain sanitized event metadata, not message bodies, recipient phone numbers, OAuth tokens or provider error bodies.
- Money transfer and real trading remain hard-blocked. Unsupported capabilities cannot be executed by this module.

## Endpoints

- POST /api/approvals/:id/execute — execute one previously approved exact action.
- GET /api/whatsapp/recipient-opt-ins — list consent records with hashed recipient fingerprints only.
- POST /api/whatsapp/recipient-opt-ins — record operator-attested consent. Requires recipient, method (web_form, written_message, or verbal), a non-sensitive evidenceRef, and operatorConfirmed: true.
- POST /api/whatsapp/recipient-opt-ins/:id/revoke — revoke all active records for that recipient in the current owner/session.

## Provider configuration

Gmail uses the encrypted Google OAuth connection, the exact gmail.send scope, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI, and ULTRON_TOKEN_ENCRYPTION_KEY.

WhatsApp Cloud API uses WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_BUSINESS_ACCOUNT_ID, and optionally WHATSAPP_GRAPH_API_VERSION. Webhook verification additionally uses WHATSAPP_VERIFY_TOKEN and WHATSAPP_APP_SECRET.

Never put credentials in source control, the browser, or ChatGPT messages. Enter provider secrets only in Render Environment settings. WhatsApp recipients must have given valid opt-in; Meta's platform rules, templates and pricing still apply.