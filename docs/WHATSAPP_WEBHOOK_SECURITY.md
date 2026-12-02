# WhatsApp Cloud API webhook

## Implemented callback

The server exposes:
- `GET /api/webhooks/whatsapp` — Meta subscription challenge verification.
- `POST /api/webhooks/whatsapp` — raw-body HMAC-SHA256 signature verification, bounded JSON validation, and durable duplicate-delivery detection.

## Required configuration (only after Meta app setup)

Set these on the Render service environment, never in source control or browser code:
- `WHATSAPP_VERIFY_TOKEN`: a long, random value you create and enter in both Meta webhook settings and Render.
- `WHATSAPP_APP_SECRET`: the App Secret from the Meta developer app.

The webhook also requires PostgreSQL (`DATABASE_URL`) and applies migration 13 automatically. Without valid secrets or durable database storage, POST returns a non-success response rather than acknowledging and silently dropping an event.

Callback URL: `https://ultron-ai-5ivx.onrender.com/api/webhooks/whatsapp`

Subscribe only to the WhatsApp fields needed by the product. Keep tokens and app secrets private; never paste them into ChatGPT, tickets, screenshots, or GitHub.

## Privacy and execution boundaries

- Raw webhook bodies are verified in memory and are never stored.
- PostgreSQL stores only a SHA-256 digest of the exact payload, a count of message IDs, and a received timestamp for duplicate-delivery detection. The payload digest is not used to reconstruct message contents.
- The webhook does not store message text, phone numbers, contact names, media, or OTPs.
- Exact repeated payload deliveries are acknowledged as duplicates.
- Valid events are acknowledged but deliberately **not processed into assistant context** yet. The response reports `processed:false`.
- No WhatsApp message is sent, and no external action is executed. Outbound sending remains disabled pending consent, exact-message Approval Center binding, one-time authorization, and separate end-to-end tests.
- Money transfer and real trading remain blocked.

## Local validation

Run `npm test` and `npm run check`. Synthetic tests do not require Meta credentials. Do not enable Meta callbacks until the app has been configured with the two secrets and PostgreSQL is healthy.

## Outbound Cloud API foundation (not enabled)

A server-only provider module is available for credential verification and plain-text send preparation:
- `WHATSAPP_ACCESS_TOKEN`: system-user or test access token; never expose to browser code.
- `WHATSAPP_PHONE_NUMBER_ID`: sender phone-number ID.
- `WHATSAPP_BUSINESS_ACCOUNT_ID`: WhatsApp Business Account ID.
- `WHATSAPP_GRAPH_API_VERSION`: optional pinned Graph API version; defaults to the module's currently tested version.

The module can verify the configured phone-number and WABA IDs against Graph API and returns sanitized status only. The text sender requires recipient opt-in and a consumed approval proof whose digest matches the exact recipient and body. It is intentionally not connected to a public route or the Approval Center yet; no outbound message can be sent by this release. Do not configure these values until the approval executor and live integration tests are complete.
