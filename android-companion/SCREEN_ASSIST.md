# Android Screen & UI Companion Layer

## Implemented in this milestone
- Opt-in Android AccessibilityService declared with the platform binding permission.
- Screen parsing runs only after the operator manually enables ULTRON Screen Assist in Android Accessibility settings AND allowlists a package in the app.
- Allowlist defaults empty. Banking, wallet, payment, finance, authenticator and password-manager package-name patterns are blocked.
- Visible text is extracted in memory with depth, child-count and character bounds. The app retains only timestamp and text length; it never stores or uploads extracted screen text.
- No automatic click, gesture, typing, form submission or cross-app action is implemented. This is deliberate until a separately reviewed per-action approval workflow exists.
- Optional floating U bubble requires the user to grant Android's Display over other apps permission and start it from the foreground app. Tap opens ULTRON; long-press stops the overlay. It does not capture screen contents.
- Notification Listener remains allowlist-only and counts notification events; it does not read message body, OTP, sender, banking alerts or notification actions.

## Not implemented / platform limitations
- Always-on wake word and continuous background microphone capture are not implemented. Current voice remains user-initiated push-to-talk. A future wake-word mode must be opt-in, foreground-notification-visible, locally processed, battery bounded, and have an immediate microphone stop.
- Foreground service for continuous microphone is intentionally not started.
- Device Owner/MDM provisioning is not enabled; ordinary apps cannot grant themselves Device Owner after setup.
- Shizuku integration, root, shell, system-file editing, force-stop, mobile-data toggling, call-log/SMS/contact harvesting, auto-reply, notification action execution and app-install management are not enabled.
- Android version, OEM policy, Play distribution and user permissions can restrict Accessibility, overlays and background services.
- Accessibility content can include sensitive information in any app; use only with apps you trust and disable the service when not needed.

## Operator setup
1. Install the debug APK.
2. Open ULTRON > Accessibility & Screen Reading.
3. Add only a non-sensitive app package you explicitly trust.
4. Open Android Accessibility settings and manually enable ULTRON Screen Assist.
5. To stop, disable ULTRON Screen Assist in Android Accessibility settings or revoke the app permission.
6. For floating bubble, tap Floating Assistant Bubble, grant Display over other apps, then return to ULTRON and tap again to start. Tap the bubble to open ULTRON; long-press it to stop.

No accessibility or overlay permission is auto-granted by the app.
