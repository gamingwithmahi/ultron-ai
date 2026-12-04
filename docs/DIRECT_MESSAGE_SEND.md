# Direct operator-command messaging

ULTRON supports a direct-send backend for a message that the authenticated operator explicitly commands it to send. This does not make all generated drafts executable.

## Endpoint

`POST /api/communications/send`

Requires the normal authenticated ULTRON session, CSRF token, and an `Idempotency-Key` header (8–128 safe characters). The server requires `operatorCommand: "send_now"`. Calls without this explicit command are rejected.

### Gmail

```json
{
  "operatorCommand": "send_now",
  "channel": "gmail",
  "to": "person@example.com",
  "subject": "Meeting update",
  "body": "The meeting is moved to 3 PM."
}
```

The Gmail Send Privacy Control must be enabled and the separate Google OAuth connection must have the exact `gmail.send` scope.

### WhatsApp

```json
{
  "operatorCommand": "send_now",
  "channel": "whatsapp",
  "to": "8801712345678",
  "body": "I will call you shortly."
}
```

The recipient must have an active, operator-recorded opt-in in the current authenticated session. ULTRON does not bypass WhatsApp consent requirements.

## Chat command behavior

The chat endpoint detects an explicit English or Bengali send instruction (for example, “send this email” or “এই মেসেজটা পাঠাও”). It sends only when the conversation contains one unambiguous channel, exactly one user-provided recipient, and an exact labeled message body. Gmail additionally requires a subject. A prior assistant draft can be used only when its body is clearly labeled `Message:` or `Body:`; recipient identity must still come from user-provided conversation text. If any field is missing or ambiguous, ULTRON asks for that detail and sends nothing.

## Execution guarantees

- Recipient and message fields are validated before execution.
- A durable idempotency key prevents an HTTP retry from sending the same command twice.
- ULTRON records a one-time internal authorization for the exact command; no separate Approval Center review is required.
- The provider action is atomically claimed and its result is audited.
- A timeout or ambiguous provider result is marked uncertain; ULTRON will not automatically retry it.
- Drafting, summarizing, or discussing a message is not a send command.
- This API is the backend contract. Natural-language / voice intent routing in the assistant UI must call it only after it has resolved an explicit send command and exact recipient/content; ambiguous context must not be guessed.
