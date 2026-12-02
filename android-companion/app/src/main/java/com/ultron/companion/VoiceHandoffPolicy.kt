package com.ultron.companion

/**
 * Pure validation rules for an explicit, user-reviewed voice transcript handoff.
 * This policy never sends a transcript or grants permission to execute a command.
 */
object VoiceHandoffPolicy {
    const val MAX_TRANSCRIPT_CHARS = 2000
    private val supportedLanguages = setOf("bn", "en")

    fun isValidTranscript(value: String): Boolean =
        value.isNotBlank() &&
            value.length <= MAX_TRANSCRIPT_CHARS &&
            value.none { it.isISOControl() }

    fun isSupportedLanguage(language: String): Boolean =
        language in supportedLanguages
}
