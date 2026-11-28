# ULTRON Android Companion — Product Architecture

## Product intent
ULTRON Companion is a user-controlled Android personal assistant platform. The dialer/InCallService is one capability module, not the product boundary.

## Core modules
1. Assistant shell: dashboard, command composer, status, module navigation.
2. Voice: push-to-talk first; current Android implementation uses Android 12+ on-device SpeechRecognizer only, requests RECORD_AUDIO after a user tap, and selects non-network TTS voices. Bengali/English model availability is device-dependent. No network fallback or voice-command execution is enabled. Optional wake phrase is deferred.
3. Device actions: allowlisted Android intents and supported public APIs (launch apps, torch, volume/audio mode where permitted, DND/settings handoff). Never promise privileged toggles that Android/OEM policy blocks.
4. Notifications: NotificationListenerService only after explicit user enablement; on-device filtering, sensitive-content redaction, per-app allowlist, no default cloud upload.
5. Personal productivity: reminders, alarms via system APIs, tasks, calendar integration with explicit account connection and scopes.
6. Communication: call UI; message/email drafting; external send/reply only after a per-action confirmation. WhatsApp support must use supported share/deep-link/user-mediated flows, not scraping or accessibility automation.
7. Memory: opt-in, inspectable, editable, exportable and deletable local preferences; secrets and sensitive inferences excluded.
8. Agent orchestration: typed, allowlisted tools; policy check before execution; preview, confirmation, timeout, idempotency and audit record.
9. Companion/backend link: optional authenticated TLS API with device pairing, short-lived scoped tokens, revocation, replay protection and minimal telemetry. Core local features work without the backend.

## Permission and safety model
- Request permissions only at the point a user invokes a feature that needs them.
- No hidden microphone capture, call recording, auto-answer, SMS/call-log harvesting, contact scraping, or silent message sending.
- High-impact actions (send, delete, purchase, transfer, trade, publish, change security settings) require explicit confirmation and a clear preview.
- Notification access, default dialer role, microphone, calendar/account access and any special Android access are opt-in and independently revocable.
- Do not use AccessibilityService as a general-purpose automation bypass. Respect Android background execution, foreground-service and Play policy restrictions.
- Emergency calling remains under Android/system telephony.

## Delivery phases
### Phase A — App foundation
Navigation shell, module registry, capability/permission state, local settings, privacy screen, testable action-policy layer, offline-safe behavior.
### Phase B — Assistant interaction
Push-to-talk, Bengali/English speech input/output, command routing, confirmations and visible foreground session. Wake-word is a later opt-in capability, subject to battery/OEM/background limits.
### Phase C — Phone intelligence
Notification listener with app allowlist and redaction; app launch; supported device controls; reminders and alarms.
### Phase D — Personal executive
Tasks, calendar integration, daily briefing, meeting notes and user-controlled memory.
### Phase E — Communication workflows
Call lifecycle hardening, message/email drafting, user-approved send/share flows and audit.
### Phase F — Agent/backend
Secure pairing, scoped tool execution, revocation, sync and operational monitoring.
### Phase G — Release hardening
Device/OEM matrix, accessibility/usability, privacy policy, Data safety, permission declarations, signing, Play review.

## Definition of done per capability
A capability is not complete merely because it compiles. It needs unit tests, permission-denial behavior, lifecycle/process-death handling, privacy review, and real-device validation on supported Android versions. Play availability is a separate review outcome.
