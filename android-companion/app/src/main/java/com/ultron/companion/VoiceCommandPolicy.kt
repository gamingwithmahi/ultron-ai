package com.ultron.companion

/**
 * Deterministic, local-only voice/text command classification.
 * This layer only classifies text. The Activity-level router separately applies
 * an explicit user confirmation before opening one of the allowlisted destinations.
 */
enum class VoiceCommand {
    SHOW_TASKS,
    OPEN_DEVICE_SETTINGS,
    SHOW_PRIVACY,
    HELP,
    CREATE_TASK,
    UNKNOWN
}

object VoiceCommandPolicy {
    private val commands: Map<String, VoiceCommand> = buildMap {
        listOf("show tasks", "my tasks", "open tasks", "দেখাও কাজ", "আমার কাজ", "কাজ দেখাও")
            .forEach { put(it, VoiceCommand.SHOW_TASKS) }
        listOf("device settings", "open settings", "phone settings", "সেটিংস খোলো", "ফোন সেটিংস")
            .forEach { put(it, VoiceCommand.OPEN_DEVICE_SETTINGS) }
        listOf("privacy", "privacy settings", "show privacy", "প্রাইভেসি", "গোপনীয়তা সেটিংস")
            .forEach { put(it, VoiceCommand.SHOW_PRIVACY) }
        listOf("help", "what can you do", "সাহায্য", "কি করতে পারো")
            .forEach { put(it, VoiceCommand.HELP) }
    }

    fun classify(input: String): VoiceCommand {
        if (TaskVoiceIntentPolicy.parse(input) != null) return VoiceCommand.CREATE_TASK
        val normalized = input.trim()
            .lowercase()
            .replace(Regex("\\s+"), " ")
        if (normalized.isEmpty() || normalized.length > MAX_INPUT_LENGTH) return VoiceCommand.UNKNOWN
        return commands[normalized] ?: VoiceCommand.UNKNOWN
    }

    const val MAX_INPUT_LENGTH = 240
}
