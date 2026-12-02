# Android Device Pairing — Security Foundation

## Current milestone

The repository contains tested cryptographic protocol primitives for a future Android companion pairing flow. **No pairing endpoint, Android network client, access token, or cloud screen relay is enabled by this milestone.** The Android app currently has no Internet permission.

## Proposed trust flow

1. An authenticated ULTRON web session requests a pairing challenge using CSRF protection.
2. The server generates 32 cryptographically random bytes, displays the challenge as a short-lived QR/manual code, and persists only its SHA-256 hash with expiry and pending state.
3. Android creates a P-256 signing key in Android Keystore; the private key must never leave the device.
4. Android signs the canonical message `ULTRON_DEVICE_PAIR_V1\n<challenge>\n<device UUID>` and submits the challenge, public SPKI key and signature over HTTPS.
5. The server verifies the P-256 signature, then atomically consumes the pending challenge and stores the public key/fingerprint. A database uniqueness constraint and transaction must make challenge consumption single-use across Render instances.
6. A later milestone may issue a narrowly scoped, revocable device credential. It must be stored in Android Keystore-backed encrypted storage, never in logs, URLs or ordinary preferences.

## Protocol constraints

- 32-byte random challenge; default lifetime 2 minutes, permitted configuration 30 seconds–5 minutes.
- Only SHA-256 challenge hashes are persisted; raw challenges are returned once.
- Proof of possession uses ECDSA P-256 / SHA-256 and a canonical, versioned message bound to both challenge and device UUID.
- Expired, malformed, wrong-device, wrong-curve and invalid-signature proofs fail closed.
- Server must enforce attempt limits, rate limits, atomic one-time consumption, owner/session binding, audit events and device revocation.
- Pairing must not grant access to arbitrary device commands. Device capabilities remain default-deny and proposal-only.
- The Gemini API key remains server-side. Device pairing alone never authorizes screen-content transfer.

## Server-side registration foundation now present

The server exposes authenticated, CSRF-protected challenge creation (`POST /api/devices/pairing/challenges`), a rate-limited proof submission endpoint (`POST /api/devices/pairing/complete`), an authenticated device inventory (`GET /api/devices`), and authenticated CSRF-protected revocation (`POST /api/devices/:id/revoke`). PostgreSQL migration 12 stores challenge hashes, expiry, attempt counts, device public keys and revocation state. Challenge verification and consumption run under a row lock; only a successful P-256 proof registers a public key. Challenge attempts are capped at five.

**Important:** registration is not an authenticated device session. The server deliberately issues no device access token, no device action capability and no screen relay permission. If PostgreSQL is unavailable, pairing endpoints fail closed with HTTP 503. The Android app still has no Internet permission and cannot yet complete pairing.

## Explicitly deferred

QR UI, Android Keystore client, signed request authentication, access-token rotation/revocation, Android-to-server integration, database-backed route integration tests, and Gemini Screen Context Relay are not implemented here. Do not describe the companion as cloud-paired until those components and tests pass.
