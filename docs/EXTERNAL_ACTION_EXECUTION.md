# External action execution boundary

ULTRON uses a single server-side executor for approved Gmail and WhatsApp text actions.
It reads the authoritative approval row in the authenticated owner/session scope,
validates the exact stored payload, consumes the one-time approval claim, invokes
the provider once, and records a sanitized outcome.

## Safety properties

- Only `gmail.send` and `whatsapp.send` are accepted by this executor.
- The approval repository re-checks owner, session, approved state, request digest,
  capability and exact action digest under a database transaction.
- WhatsApp requires separately verified, recipient-matching opt-in evidence before
  the approval is consumed.
- No retry is attempted after a provider call. A network/timeout failure is recorded
  as `uncertain`, because the provider may already have accepted the message.
- Provider error bodies, access tokens, message bodies and recipient values are not
  written to audit records by this module.
- Money transfer, real trading and all other capabilities are rejected.
- This module is a server-side execution primitive. It does not itself expose an HTTP
  endpoint or enable sending; authenticated routes and durable consent storage must
  be wired and verified separately before production use.

## Configuration

Gmail requires the existing encrypted Google OAuth connection and exact
`gmail.send` scope. WhatsApp requires the server-side Meta Cloud API credentials
and a durable consent record that can be passed as recipient opt-in evidence.
Never put credentials in source control or browser code.
