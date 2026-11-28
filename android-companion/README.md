# ULTRON Android Companion

Native Android companion for ULTRON. This first implementation phase establishes a user-controlled default dialer foundation.

## Current scope
- Android Telecom default-dialer role request.
- ACTION_DIAL handling and a minimal dialer entry surface.
- Outgoing calls through TelecomManager.placeCall after explicit user action.
- InCallService integration for incoming and ongoing calls.
- Incoming/ongoing call notification and call UI with explicit Answer, Decline, and End controls.
- No automatic answering, call recording, microphone capture, contacts harvesting, call-log reading, SMS access, or remote command execution.

## Build
Open this directory in Android Studio (JDK 17, Android SDK 35), or run:
```sh
gradle :app:assembleDebug
```
APK output: `app/build/outputs/apk/debug/app-debug.apk`.

## Install and enable
1. Install on an Android 10+ device with cellular telephony.
2. Open ULTRON Companion.
3. Choose **Set as default phone app** in Android's system role dialog.
4. Grant call permission only when placing an outgoing call.
5. Allow notifications so call controls can be surfaced.
6. Test with a non-emergency call. Emergency calls always use the preloaded/system dialer.

## Google Play readiness
This is an engineering baseline, not a Play-approved release. A production dialer must be tested across OEM devices, SIM/eSIM configurations, Bluetooth, dual-SIM, emergency-call handoff, call waiting, conference calls, audio routing, lifecycle/process death, and Android notification/full-screen-intent behavior. Play Console requires declarations for restricted permissions when applicable. This baseline intentionally omits call-log and SMS permissions.

## Privacy
No Internet, contacts, SMS, call-log, microphone, accessibility, or all-files permissions are requested. Phone number handling is local to the device. No call metadata is sent to ULTRON servers in this phase.
