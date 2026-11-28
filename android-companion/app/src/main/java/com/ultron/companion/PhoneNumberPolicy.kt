package com.ultron.companion

/**
 * Validates dial strings before passing them to Android Telecom.
 * It intentionally rejects alphabetic input and limits length.
 */
object PhoneNumberPolicy {
    private const val MAX_LENGTH = 40
    private val allowedCharacters = Regex("[+0-9*#().,; -]+")

    fun isValid(raw: String): Boolean {
        val value = raw.trim()
        return value.isNotEmpty() &&
            value.length <= MAX_LENGTH &&
            allowedCharacters.matches(value) &&
            value.any { it.isDigit() || it == '*' || it == '#' }
    }
}
