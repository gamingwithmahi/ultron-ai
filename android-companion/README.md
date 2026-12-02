# ULTRON Android Companion

Native Android companion for ULTRON. This is an early, user-controlled default-dialer foundation—not a complete phone automation agent.

## Implemented foundation
- Android Telecom default-dialer role request.
- ACTION_DIAL handling and a minimal dialer entry surface.
- Outgoing calls through TelecomManager.placeCall after an explicit tap.
- InCallService integration for incoming and ongoing calls.
- Explicit Answer, Decline, End, Mute/Unmute, and Speaker/Earpiece controls in the call UI.
- State-gated call actions: answer/reject only while ringing; end only for active, dialing, connecting, or held calls; audio controls appear only while active.
- Dial-string validation rejects alphabetic input and limits accepted strings to 40 characters.
- Pending outgoing dial intent survives Activity recreation while the call permission dialog is open.
- Call notifications remain ongoing until Telecom removes the call and avoid repeated update alerts.
- Caller phone numbers are not included in notification text.
- Unit tests cover call-action policy, audio-control visibility, and dial-string validation.

## Local productivity foundation
- Private SQLite task store with add, list, edit, complete/reopen, and delete operations.
- Task priority (Low/Normal/High), searchable task list, and All/Pending/Completed filters.
- Live task summary counts visible results, pending, completed, overdue, and pending high-priority tasks; overdue means a pending reminder strictly earlier than the current time.
- Editing supports title, priority, and reminder rescheduling/removal.
- Versioned additive database migration adds priority with a Normal default while preserving existing task rows.
- Task titles are trimmed and validated (1–120 characters; control characters rejected).
- Task data stays in app-private local storage; no Internet, account sync, or calendar access is enabled in this phase.
- Unit tests cover task-title validation, task search/filter behavior, and priority validation.

## Local task reminders
- Tasks may optionally store a due date and time.
- Reminder notifications use Android's inexact idle-aware alarm API; exact-alarm special access is not requested.
- Android 13+ notification permission is requested only when a user creates a reminder.
- Pending future reminders are restored after device reboot; completing or deleting a task cancels its scheduled reminder.
- Reminder delivery can be delayed by Android power management and is not guaranteed at an exact minute.

## Voice foundation (early implementation)
- Dashboard opens a dedicated push-to-talk voice screen.
- Microphone permission is requested only after the user taps Start Listening.
- Recognition uses Android's on-device SpeechRecognizer on Android 12+ only; no network recognizer fallback is used.
- Bengali (bn-BD) and English (en-US) can be selected, but language support depends on the device's installed offline recognition model.
- If on-device recognition is unavailable, the voice button remains disabled and the app explains why.
- Spoken command responses select an installed non-network Text-to-Speech voice matching the selected language only; if none is available, ULTRON does not silently fall back to a network voice.
- Recognized commands are classified locally by an exact allowlist. The user must tap Execute before one of the four safe navigation actions is run.

## Deliberate safety boundaries
- No automatic answering or remote call control.
- No call recording or microphone capture.
- No contacts harvesting, call-log reading, SMS access, or Internet permission. The opt-in AccessibilityService is declared separately and can read bounded visible text only after the operator manually enables it, adds a non-sensitive package to the allowlist, and explicitly enables Local Text Preview. Microphone permission is requested only after the user starts push-to-talk.
- No remote command execution or transmission of call metadata to ULTRON servers.
- Emergency-call behavior must remain delegated to Android/system telephony and requires device-level validation.

## Build
Requirements: JDK 17, Android SDK Platform 36, Android Build Tools 36.0.0, Gradle 8.11.1.
From this directory:
```sh
gradle --no-daemon help
gradle --no-daemon testDebugUnitTest
gradle --no-daemon lintDebug
gradle --no-daemon :app:assembleDebug
```
APK output: `app/build/outputs/apk/debug/app-debug.apk`.

## Install and enable
1. Install on an Android 10+ device with cellular telephony.
2. Open ULTRON Companion.
3. Choose **Set as default phone app** in Android's system role dialog.
4. Grant call permission only when placing an outgoing call.
5. Allow notifications so call controls can be surfaced.
6. Test with a non-emergency call. Never use emergency services for testing.

## Google Play readiness
This is an engineering baseline, not a Play-approved release. Before release, validate default-dialer qualification and behavior across OEM devices, SIM/eSIM configurations, Bluetooth, dual-SIM, emergency-call handoff, call waiting, conference calls, audio routing, lifecycle/process death, notifications, and full-screen-intent restrictions. Complete Play Console permission declarations, privacy policy, Data safety, and target API requirements. The presence of a permission in the manifest does not guarantee Play approval.

## Privacy
The app requests no Internet, contacts, SMS, call-log, or all-files permission. The AccessibilityService requires manual enablement plus a separate app allowlist and Local Text Preview confirmation; its bounded screen text remains in process RAM and is never uploaded. Microphone permission is requested only after the user taps Start Listening. Phone number display is local to the call UI. No call metadata or screen text is sent to ULTRON servers in this phase.

## Safe command routing (early implementation)
- The dashboard text command field and push-to-talk voice screen share the same exact-phrase `VoiceCommandPolicy` allowlist.
- Voice recognition only proposes a typed command; the user must tap **Execute Recognized Command** before ULTRON navigates.
- Supported navigation: open local Task Manager, Android system Settings, ULTRON privacy information, and help.
- Unknown, oversized, or unsupported text is rejected without execution.
- The command router does not send messages, place calls, delete files, change protected settings, transfer money, or trade.
- This is deterministic local command routing, not an LLM agent or unrestricted automation engine.

## Privacy Center and spoken feedback
- A dedicated, non-exported Privacy Center explains the current microphone, local task storage, calls, notification access, command allowlist, and network boundaries.
- The Privacy Center links directly to Android's app permission page; Android remains authoritative for permission state and revocation.
- Spoken feedback is generated by a deterministic local response policy for the recognized allowlisted command.
- TTS selects only an installed offline voice matching the selected language. It does not silently substitute an online voice or a different language.
- Voice recognition is stopped when the voice Activity leaves the foreground, and recognizer/TTS resources are released when the Activity is destroyed.
- Bengali speech output is not guaranteed: it requires a compatible installed offline Bengali voice on the device.

## Local Memory and approved-command history
- Local Memory is OFF by default and is controlled in the in-app Memory Center.
- When enabled, only a supported command category and timestamp are stored, and only after the user explicitly approves/runs that command.
- Raw voice audio, recognized speech transcripts, unknown commands, and message contents are never written to this history.
- History is private to the app's local SQLite database; no cloud sync or Internet access is used.
- Retention is limited to 30 days and at most 100 entries. Users can disable future saving or clear all entries from Memory Center.
- This is an opt-in activity log, not a semantic conversational memory or an AI model that learns personal facts.

- Voice navigation carries a single-use in-process approval token. The exported launcher/dialer Activity ignores command extras without a valid token; process restart invalidates outstanding approvals.
- Spoken feedback reports that a command was recognized and asks the user to tap Execute; it does not claim that navigation already happened.

## Voice-controlled local task creation
- Supported deterministic phrases include `add task [title]`, `create task [title]`, `remind me to [title] tomorrow at 9 am`, `নতুন কাজ [শিরোনাম]`, `কাজ যোগ করো [শিরোনাম]`, and `আগামীকাল সকাল ৯টায় [শিরোনাম]`.
- English and Bengali tomorrow reminders use the device's local time zone. Only explicitly supported phrase templates are parsed; ambiguous or invalid dates are rejected.
- Voice recognition only creates a review preview. The user must tap Execute to open the task manager and then tap Save to write to local SQLite. Nothing is saved on recognition or Execute alone.
- The command approval token is bound to the exact task title and reminder timestamp, preventing altered extras from changing the approved preview.
- Android reminders remain inexact and depend on notification permission. No exact-alarm permission or cloud service is used.


## Screen Assist and floating assistant (early, opt-in)
See [SCREEN_ASSIST.md](SCREEN_ASSIST.md). Accessibility screen parsing is disabled by default, requires an explicit app allowlist and manual Android Accessibility enablement, blocks common sensitive app package patterns, and retains only metadata (timestamp and text length). No automatic click or typing is enabled. Floating bubble requires the separate overlay permission and is manually started. Always-on wake word, Shizuku, Device Owner/MDM, SMS and notification replies are not enabled.


## Device Health and telemetry (read-only)
- The dashboard opens a local Device Health screen for battery level/charging, system RAM, ULTRON app files/cache size, app-private volume capacity/free space, Android API level and uptime.
- Uses Android public APIs and requests no additional permissions.
- Values are displayed locally only; there is no telemetry upload, device identifier collection or background polling.
- Refresh is user initiated.

## Screen text preview data lifecycle
- Screen Assist is opt-in and disabled by default. It requires manual Android Accessibility enablement, an explicit package allowlist and a separate Local Text Preview confirmation.
- Only the active window package matching the Accessibility event package can be read. Sensitive package-name patterns are blocked.
- Text is bounded and held temporarily in process RAM. The preview expires after 60 seconds without a fresh capture and is cleared on disable, service interruption or service destruction.
- A local timestamp and character count may be stored as metadata; screen text itself is not persisted.
- No LLM/cloud context relay or UI automation is implemented. The screen preview is a local inspection feature only.


## Foreground wake-word session (experimental)
- User must start it from the visible dashboard and grant microphone plus notification permission.
- Android 12+ on-device SpeechRecognizer is required; no cloud/network recognizer fallback is used by ULTRON.
- A persistent foreground-service notification shows that the microphone session is active and provides a Stop action.
- Recognized phrase: “Hey ULTRON” or “Hello ULTRON”. After detection, microphone capture stops and a normal notification invites the user to open ULTRON.
- Wake detection does not execute commands or trigger external actions. User must open the app and approve the next action.
- Not a dedicated low-power DSP wake-word engine. Continuous recognizer restart may increase battery use and is subject to Android/OEM restrictions. Stop the session when not needed.


## Android Keystore device identity (pairing client foundation)
- A user-opened Device Identity screen creates or loads a P-256 ECDSA signing key in Android Keystore; the private key is non-exportable by the app.
- A random local UUID identifies this app installation. The public key is shown as SPKI DER base64url and its SHA-256 fingerprint is displayed.
- The screen can sign a server-issued one-time challenge using the exact versioned canonical message expected by the backend. The generated proof can be copied as JSON after an explicit user action.
- Pairing challenge values and generated proof are kept only in Activity memory; they are not written to app storage.
- This is a local cryptographic client foundation only. No Internet permission, HTTP client, authenticated Android session, automatic challenge retrieval, or automatic proof submission is enabled. A proof does not grant API access.
- Device identity and proof format unit tests are part of Android CI. Real Android Keystore behavior still requires physical-device validation.


## One-shot HTTPS device registration
- The operator creates a short-lived pairing challenge in the authenticated ULTRON web console, then manually enters its ID and value in the Android Device Identity screen.
- Android requires a separate confirmation before sending a one-time proof over HTTPS.
- The Android client uses the platform TLS trust store and hostname verification, accepts only the fixed ULTRON Render host and exact pairing path, rejects redirects, bounds timeouts and response size, and does not log the proof.
- Android INTERNET permission is used for this explicit registration request. No device session token is issued, no authenticated device API exists, and no action executor or screen relay is enabled.
- The web console can list and revoke registered public keys. Registration/revocation only changes registry state.
- Physical-device validation, deployment verification, and future signed-request/session design remain separate work.


## User-mediated email and WhatsApp draft handoff
- The Android companion includes a local draft screen that can hand a message to an installed email app through `ACTION_SENDTO` or to Android's share chooser through `ACTION_SEND`.
- The user reviews the destination, recipient and message in the target app and decides whether to send. ULTRON does not send directly, inspect WhatsApp messages, scrape chats, or automate the Send button.
- This is a safe handoff workflow, not a WhatsApp Business Cloud API connector and not Gmail OAuth inside Android. The web server's Gmail integration remains metadata-only read access.
- Drafts are held only in the Activity fields and are not persisted or uploaded by this screen.
