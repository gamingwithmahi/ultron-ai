package com.ultron.companion

enum class AssistantModuleId { VOICE, DEVICE, NOTIFICATIONS, PRODUCTIVITY, MEMORY, COMMUNICATION, CALLS, SECURITY }

data class AssistantModule(
    val id: AssistantModuleId,
    val title: String,
    val description: String,
    val details: String
)

object AssistantModuleCatalog {
    val modules = listOf(
        AssistantModule(AssistantModuleId.VOICE, "Voice & Conversation", "Bengali/English assistant, speech input and spoken replies.", "Early implementation: visible push-to-talk screen, Android on-device speech recognition on Android 12+ when available, Bengali/English language selection, local command classification and local-only TTS voice selection. Recognition and command execution depend on device support; commands are not executed yet."),
        AssistantModule(AssistantModuleId.DEVICE, "Device Control", "Supported phone settings, app launch and quick actions.", "Read-only Device Health screen reports battery, RAM, ULTRON app files/cache size, app-private volume free space and uptime using public APIs with no extra permission. Existing device settings shortcuts remain hand-offs to Android Settings; privileged toggles are not bypassed."),
        AssistantModule(AssistantModuleId.NOTIFICATIONS, "Notification Intelligence", "Understand selected app notifications and highlight what matters.", "Implemented opt-in local event counting. Requires Android Notification Access and a manually maintained app allowlist. Notification titles, message text and sender content are not read or stored."),
        AssistantModule(AssistantModuleId.PRODUCTIVITY, "Tasks & Reminders", "Create tasks, set local reminders and track completion.", "Local SQLite tasks and optional date/time reminders are available. Reminders use Android inexact alarms and require notification permission on Android 13+. Data stays on-device; no account sync, Internet or calendar access."),
        AssistantModule(AssistantModuleId.MEMORY, "Personal Memory", "User-controlled preferences and useful context.", "Planned capability. Memory will be opt-in, inspectable, editable and deletable. Passwords, API keys and inferred sensitive traits will not be stored."),
        AssistantModule(AssistantModuleId.COMMUNICATION, "Messages & Email", "Draft replies and organize communication.", "Planned capability. Sending, forwarding or deleting messages will require a preview and explicit confirmation. No silent sending."),
        AssistantModule(AssistantModuleId.CALLS, "Calls & Telecom", "User-initiated calls and Android Telecom call interface.", "Call foundation is present. Device/OEM, SIM, Bluetooth, call-waiting and emergency handoff testing is still required."),
        AssistantModule(AssistantModuleId.SECURITY, "Privacy & Approval Center", "Permissions, action approvals and activity history.", "Safety foundation is documented. A full in-app privacy and approval interface is still planned.")
    )
}
