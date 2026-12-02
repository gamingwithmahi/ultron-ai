# Android Screen & UI Companion Layer

## Implemented
- Opt-in Android AccessibilityService. The operator must manually enable it in Android Accessibility settings AND explicitly allowlist a package.
- Allowlist defaults empty. Banking, wallets and Bangladesh financial apps (bKash, Nagad, Rocket, upay, SureCash, CellFin, OK Wallet and mCash), payment, OTP, authenticator and password-manager package patterns are blocked.
- Before reading, the Accessibility event package must exactly match the current active window package. A stale event cannot authorize reading a different foreground app.
- Visible text extraction is bounded by depth, child count and maximum characters. Accessibility child/root node handles are released after use.
- Local Text Preview is OFF by default and requires a separate confirmation in ULTRON. It reads only while Accessibility is manually enabled, the foreground package is allowlisted and preview is ON. The latest bounded text is held only in process RAM for a local preview; it is never written to disk, logs or network. Disabling preview, interrupting the service or stopping the service clears the buffer. A timestamp and character count may be retained locally.
- No automatic click, gesture, typing, form submission or cross-app action is implemented.
- Optional floating U bubble requires Android's Display over other apps permission and foreground user initiation. Tap opens ULTRON; long-press stops it. It does not capture screen contents.
- Notification Listener remains opt-in and event-count-only. It never reads notification title, body, sender, OTP, actions or attachments. Financial and credential-related packages are blocked even if manually allowlisted.

## Local screen preview workflow\n1. Add one trusted, non-sensitive package to the allowlist.\n2. Manually enable ULTRON Screen Assist in Android Accessibility settings.\n3. In ULTRON > Accessibility & Screen Reading, choose Enable / Disable Local Text Preview and confirm.\n4. Open the allowlisted app, then return to ULTRON and choose View Current Local Screen Preview.\n5. Use Clear or Disable to erase the in-memory text. Leaving the process or stopping the service also clears it.\n6. Do not use this with private chats, banking, health, identity or credential apps. Sensitive package patterns are blocked, but package-name filtering cannot guarantee that every sensitive app is identified.\n\n## Not implemented / platform limitations
- Always-on wake word and continuous background microphone capture are not implemented. Voice remains user-initiated. A future wake-word mode must be opt-in, foreground-notification-visible, locally processed, battery bounded and immediately stoppable.
- No foreground microphone service is started.\n- Read-only Device Health screen reports battery state, system RAM, ULTRON app files/cache size, free space on the app-private data volume and device uptime. It uses local public APIs, requests no additional permission and sends no telemetry.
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
