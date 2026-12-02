# Android Screen & UI Companion Layer

## Implemented
- Opt-in Android AccessibilityService. The operator must manually enable it in Android Accessibility settings AND explicitly allowlist a package.
- Allowlist defaults empty. Banking, wallets and Bangladesh financial apps (bKash, Nagad, Rocket, upay, SureCash, CellFin, OK Wallet and mCash), payment, OTP, authenticator and password-manager package patterns are blocked.
- Before reading, the Accessibility event package must exactly match the current active window package. A stale event cannot authorize reading a different foreground app.
- Visible text extraction is bounded by depth, child count and maximum characters. Accessibility child/root node handles are released after use.
- Local Text Preview is OFF by default and requires a separate confirmation in ULTRON. It reads only while Accessibility is manually enabled, the foreground package is allowlisted and preview is ON. The latest bounded text is held only in process RAM for a local preview; it is never written to disk, logs or network. Disabling preview, interrupting the service or stopping the service clears the buffer. A timestamp and character count may be retained locally.
- Screen Action Approval is optional and separate from text preview. The operator approves one exact visible label for one allowlisted package; the approval is single-use and expires after 15 seconds. Sensitive labels (send/pay/submit/transfer/confirm/delete/password/OTP/publish and Bengali equivalents) are blocked. The service scans the bounded active-window tree and clicks only when exactly one clickable target matches; zero or multiple targets fail closed. It does not use coordinates, type text, gesture, submit forms or execute arbitrary commands.
- Optional floating U bubble requires Android's Display over other apps permission and foreground user initiation. Tap opens ULTRON; long-press stops it. It does not capture screen contents.
- Notification Listener remains opt-in and event-count-only. It never reads notification title, body, sender, OTP, actions or attachments. Financial and credential-related packages are blocked even if manually allowlisted.

## Local screen preview workflow
1. Add one trusted, non-sensitive package to the allowlist.
2. Manually enable ULTRON Screen Assist in Android Accessibility settings.
3. In ULTRON > Accessibility & Screen Reading, choose Enable / Disable Local Text Preview and confirm.
4. Open the allowlisted app, then return to ULTRON and choose View Current Local Screen Preview.
5. If you need a benign single UI click, use the separate Approval Center to approve one exact label; review the app and label carefully. Approval lasts 15 seconds and can be consumed once.
6. Use Clear or Disable to erase the in-memory text. Leaving the process or stopping the service also clears it.
7. Do not use this with private chats, banking, health, identity or credential apps. Sensitive package patterns are blocked, but package-name filtering cannot guarantee that every sensitive app is identified.

## Not implemented / platform limitations
- Wake phrase is not an always-on DSP/hardware wake-word engine. It is a user-started foreground SpeechRecognizer loop, may consume battery, may be stopped by Android/OEM policy, and requires real-device testing. It stops after phrase detection and does not execute commands.
- Gemini Screen Context Relay, remote screen-text upload and cloud screen analysis are not implemented. The companion has no Internet permission.
- Read-only Device Health screen reports battery state, system RAM, ULTRON app files/cache size, free space on the app-private data volume and device uptime. It uses local public APIs, requests no additional permission and sends no telemetry.
- Device Owner/MDM provisioning is not enabled; ordinary apps cannot grant themselves Device Owner after setup.
- Shizuku/root/shell, system-file editing, force-stop, mobile-data toggling, call-log/SMS/contact harvesting, auto-reply, notification action execution and app-install management are not enabled.
- Android version, OEM policy, distribution policy and user permissions can restrict Accessibility, overlays and background services.
- Accessibility content can be sensitive in any app. Only allowlist apps you trust and disable the service when not needed.

## Operator setup
1. Install the debug APK.
2. Open ULTRON > Accessibility & Screen Reading.
3. Add only a non-sensitive app package you explicitly trust.
4. Open Android Accessibility settings and manually enable ULTRON Screen Assist.
5. To stop, disable ULTRON Screen Assist in Android Accessibility settings or revoke the permission.
6. For the floating bubble, tap Floating Assistant Bubble, grant Display over other apps, then return to ULTRON and tap again to start. Tap the bubble to open ULTRON; long-press to stop.

No accessibility or overlay permission is auto-granted.
