# Android Device Pairing — Secure Registration Milestone

## Current implementation

ULTRON now has a complete public-key registration flow between the authenticated web control center and Android Companion. It is not a device login/session and does not authorize remote control.

### Trust flow
1. The operator signs in to the ULTRON web control center.
2. The web console requests a 2-minute, one-time challenge using authenticated \`POST /api/devices/pairing/challenges\` with CSRF protection.
3. The server stores only the challenge SHA-256 hash, owner, expiry and attempt count in PostgreSQL.
4. Android creates a P-256 ECDSA key in Android Keystore. The private key is non-exportable; only the public SPKI DER key is sent.
5. The Android app shows a separate confirmation before submitting the signed proof over HTTPS to the fixed ULTRON Render host and exact pairing path.
6. The server verifies the challenge hash, canonical signed message, P-256 key type and signature. A PostgreSQL row lock and transaction enforce one-time challenge consumption across instances.
7. The authenticated web console lists registered keys and lets the operator revoke a key with CSRF protection.

### Security controls
- 32-byte cryptographically random challenge; default lifetime 120 seconds, allowed lifetime 30 seconds–5 minutes.
- Only challenge hashes are stored. Challenge attempts are capped at five.
- Proof is bound to the challenge and device UUID using \`ULTRON_DEVICE_PAIR_V1\`.
- Public key and signature use bounded canonical base64url encoding; only P-256 SPKI public keys are accepted.
- Android uses platform TLS certificate/hostname validation, rejects redirects and non-HTTPS or non-allowlisted endpoints, and bounds connect/read timeouts and response size.
- Pairing routes fail closed with HTTP 503 when PostgreSQL is unavailable.
- Android registration requires a user confirmation; the challenge and proof are not persisted by the Android app.
- The registry stores device public keys and fingerprints, not private keys.

## What registration does NOT grant

A successful registration returns \`paired: true\` but explicitly returns \`apiAccessGranted: false\` and \`externalActionsEnabled: false\`. No device bearer token, device session, signed API request middleware, screen relay, Gemini context transfer, or remote action executor is implemented. The Android INTERNET permission is currently used for the explicit registration request only.

All consequential external actions remain approval-gated. Money transfer and real trading remain blocked.

## Verification

- Backend pairing unit tests validate valid P-256 proofs, wrong-device signatures, expired challenges, malformed inputs, tampered signatures, non-canonical base64url encodings, RSA keys and non-P-256 curves.
- Android CI validates Gradle configuration, unit tests, Android Lint, debug APK assembly and artifact upload.
- Live Render deployment must be checked separately from CI. Real-phone pairing still requires an operator-run test against the deployed PostgreSQL-backed service.

## Next security milestone

Before any device API access is enabled, implement a separate short-lived device session protocol with:
- one-time server challenges bound to a registered, non-revoked device;
- signed proof-of-possession using the Keystore private key;
- short-lived, narrowly scoped credentials stored with Android Keystore-backed protection;
- per-request signature, timestamp and nonce validation;
- atomic server-side replay prevention and revocation checks;
- no device action or screen-content permission by default.

Do not issue a device token until the full protocol, persistence layer, integration tests and revocation behavior pass.
