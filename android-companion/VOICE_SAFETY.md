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
