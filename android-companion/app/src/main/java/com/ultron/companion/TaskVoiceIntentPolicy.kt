package com.ultron.companion

import java.util.Calendar

/** Strict local phrase parser. Parsed intents are previews only and never write to storage. */
data class TaskVoiceIntent(val title: String, val dueAt: Long?)

object TaskVoiceIntentPolicy {
    private val englishReminder = Regex(
        "^remind me to (.+) tomorrow at ([0-9]{1,2})(?::([0-9]{2}))?\\s*(am|pm)$",
        RegexOption.IGNORE_CASE
    )
    private val bengaliReminder = Regex(
        "^আগামীকাল\\s+(সকাল|দুপুর|বিকাল|বিকেলে|রাত)\\s*([0-9]{1,2})(?::([0-9]{2}))?\\s*টায়\\s+(.+)$"
    )
    private val taskPrefixes = listOf("add task ", "create task ", "নতুন কাজ ", "কাজ যোগ করো ", "কাজ যোগ করুন ")

    fun parse(input: String, nowMillis: Long = System.currentTimeMillis()): TaskVoiceIntent? {
        if (input.length > VoiceCommandPolicy.MAX_INPUT_LENGTH || input.any { it.isISOControl() }) return null
        val rawNormalized = input.trim().replace(Regex("\\s+"), " ")
        val normalized = rawNormalized.lowercase()
        if (normalized.isBlank()) return null

        englishReminder.matchEntire(rawNormalized)?.let { match ->
            val title = safeTitle(match.groupValues[1].trim()) ?: return null
            val hour = match.groupValues[2].toIntOrNull() ?: return null
            val minute = match.groupValues[3].takeIf { it.isNotBlank() }?.toIntOrNull() ?: 0
            val meridiem = match.groupValues[4].lowercase()
            if (hour !in 1..12 || minute !in 0..59) return null
            val hour24 = when {
                meridiem == "am" && hour == 12 -> 0
                meridiem == "pm" && hour != 12 -> hour + 12
                else -> hour
            }
            return tomorrowAt(title, hour24, minute, nowMillis)
        }

        val bengaliNormalized = rawNormalized
            .replace('০', '0').replace('১', '1').replace('২', '2').replace('৩', '3')
            .replace('৪', '4').replace('৫', '5').replace('৬', '6').replace('৭', '7')
            .replace('৮', '8').replace('৯', '9')
            .replace("টায়", "টায়")
        bengaliReminder.matchEntire(bengaliNormalized)?.let { match ->
            val period = match.groupValues[1]
            val hour = match.groupValues[2].toIntOrNull() ?: return null
            val minute = match.groupValues[3].takeIf { it.isNotBlank() }?.toIntOrNull() ?: 0
            val title = safeTitle(match.groupValues[4].trim()) ?: return null
            if (hour !in 1..12 || minute !in 0..59) return null
            val hour24 = when (period) {
                "সকাল" -> if (hour == 12) 0 else hour
                "দুপুর", "বিকাল", "বিকেলে" -> if (hour == 12) 12 else hour + 12
                "রাত" -> if (hour == 12) 0 else hour + 12
                else -> return null
            }
            return tomorrowAt(title, hour24, minute, nowMillis)
        }

        val prefix = taskPrefixes.firstOrNull { normalized.startsWith(it) } ?: return null
        val title = safeTitle(rawNormalized.substring(prefix.length).trim()) ?: return null
        return TaskVoiceIntent(title, null)
    }

    fun approvalPayload(title: String, dueAt: Long?): String = "${title.length}:$title:${dueAt ?: 0L}"

    private fun safeTitle(raw: String): String? = TaskPolicy.normalizeTitle(raw)

    private fun tomorrowAt(title: String, hour: Int, minute: Int, nowMillis: Long): TaskVoiceIntent? {
        val due = Calendar.getInstance().apply {
            timeInMillis = nowMillis
            add(Calendar.DAY_OF_YEAR, 1)
            set(Calendar.HOUR_OF_DAY, hour)
            set(Calendar.MINUTE, minute)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }.timeInMillis
        if (!TaskReminderPolicy.isFuture(due, nowMillis)) return null
        return TaskVoiceIntent(title, due)
    }
}
