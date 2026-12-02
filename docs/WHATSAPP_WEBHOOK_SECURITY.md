# WhatsApp Cloud API webhook security foundation

This release adds a provider-independent validation module at `lib/whatsapp-webhook.js`.

## Security properties
- Verify GET subscription challenges only for `hub.mode=subscribe` and a matching configured verify token.
- Verify POST `X-Hub-Signature-256` using HMAC-SHA256 over the exact raw request bytes. Do not parse JSON and then re-serialize it before signature verification.
- Use constant-time comparison for secrets/signatures.
- Reject missing/malformed signatures, short secrets, non-Buffer bodies, and bodies larger than 1 MiB.
- Parse only `whatsapp_business_account` payloads and bound the number of entries, changes, messages, and message IDs processed.
- Extract provider message IDs only. Do not persist message bodies, phone numbers, names, or notification content in webhook logs.

## Current execution boundary
This module is a security primitive, not an active webhook endpoint or WhatsApp sender. No WhatsApp message is sent, read into the ULTRON workspace, or acted upon by this module. The production callback route, durable event deduplication, Meta app-secret configuration, inbound-message consent handling, and exact-message approval executor remain separate implementation tasks. Keep WhatsApp outbound execution disabled until those controls and integration tests are implemented.

## Test
Run `npm test` or `npm run check`. Tests use synthetic payloads and do not require Meta credentials or paid services.
