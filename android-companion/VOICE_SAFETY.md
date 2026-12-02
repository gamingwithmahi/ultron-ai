# Voice command safety foundation

VoiceCommandPolicy is a deterministic, local-only classifier for a small set of exact Bengali and English phrases. It is not speech recognition and does not execute commands.

## Current supported classifications
- Show local tasks
- Open Android device settings (classification only)
- Show privacy information
- Help

Anything outside the allowlist—including sending messages, deleting files, money transfers, trading, or arbitrary shell commands—returns UNKNOWN.

## Required execution contract
1. A visible user action starts the future push-to-talk session; no always-on microphone.
2. Request microphone permission only when needed and explain why.
3. Show the recognized transcript before executing a command with meaningful impact.
4. Pass the typed classification through a capability allowlist and permission check.
5. Require explicit confirmation for high-impact actions.
6. Never interpret model-generated text as executable shell input.
7. Work without a cloud API for local commands; disclose separately when audio/text is sent to an external provider.

This policy is only the first safety layer. No platform action is connected to it yet.


## Android-to-Gemini voice handoff
The companion uses Android on-device speech recognition for push-to-talk. A user may explicitly choose **Review Transcript in Gemini Chat**; the companion opens the authenticated ULTRON web app with the transcript in a URL fragment (not a query string or HTTP request body). The web app strips the fragment, requires the Voice Input & Output privacy setting to be enabled, and places the text in the chat draft only. The operator must review and press Send. Audio is not uploaded by the companion and the transcript is not auto-submitted.

## Offline text-to-speech selection
The companion lists only installed, non-network Android TTS voices for the selected language. Voice names and any male/female variants depend on the device's TTS provider; ULTRON does not infer gender or download a voice. A selected voice name is stored locally in app preferences.


## Wake phrase handoff
When the foreground on-device recognizer detects the wake phrase, it stops microphone capture and posts a one-time notification. Tapping that notification is an explicit user gesture that opens the voice session and starts the next visible push-to-talk capture (subject to microphone permission). The wake phrase itself never sends a command or contacts Gemini.
