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
        AssistantModule(AssistantModuleId.VOICE, "Voice & Conversation", "Bengali/English assistant, speech input and spoken replies.", "Planned capability. No microphone or speech service runs in this build. The future voice session will be visible, user-started and permission-gated."),
        AssistantModule(AssistantModuleId.DEVICE, "Device Control", "Supported phone settings, app launch and quick actions.", "Planned capability. Android restricts several device controls; ULTRON will use public APIs or open the relevant system settings instead of bypassing restrictions."),
        AssistantModule(AssistantModuleId.NOTIFICATIONS, "Notification Intelligence", "Understand selected app notifications and highlight what matters.", "Implemented opt-in local event counting. Requires Android Notification Access and a manually maintained app allowlist. Notification titles, message text and sender content are not read or stored."),
        AssistantModule(AssistantModuleId.PRODUCTIVITY, "Tasks & Productivity", "Create, complete and organize private on-device tasks.", "Local task manager is available. Tasks are stored in the app-private SQLite database; no account connection, Internet access, calendar sync or reminder alarm is enabled in this phase."),
        AssistantModule(AssistantModuleId.MEMORY, "Personal Memory", "User-controlled preferences and useful context.", "Planned capability. Memory will be opt-in, inspectable, editable and deletable. Passwords, API keys and inferred sensitive traits will not be stored."),
        AssistantModule(AssistantModuleId.COMMUNICATION, "Messages & Email", "Draft replies and organize communication.", "Planned capability. Sending, forwarding or deleting messages will require a preview and explicit confirmation. No silent sending."),
        AssistantModule(AssistantModuleId.CALLS, "Calls & Telecom", "User-initiated calls and Android Telecom call interface.", "Call foundation is present. Device/OEM, SIM, Bluetooth, call-waiting and emergency handoff testing is still required."),
        AssistantModule(AssistantModuleId.SECURITY, "Privacy & Approval Center", "Permissions, action approvals and activity history.", "Safety foundation is documented. A full in-app privacy and approval interface is still planned.")
    )
}
