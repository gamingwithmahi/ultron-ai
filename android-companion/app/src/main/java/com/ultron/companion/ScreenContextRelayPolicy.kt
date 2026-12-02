package com.ultron.companion

/** Conservative redaction before the operator reviews and shares visible screen text. */
object ScreenContextRelayPolicy {
    const val MAX_CHARS = 3000

    private val credentialLabels = Regex(
        "(?i)(\\b(?:otp|one[- ]time(?: password| code)?|verification code|password|passcode|security code|cvv|cvc|pin)\\b\\s*[:#-]?\\s*)([A-Za-z0-9-]{4,16})"
    )
    private val longNumeric = Regex("\\b\\d{13,19}\\b")
    private val emailAddress = Regex("(?i)\\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}\\b")
    private val phoneLike = Regex("(?<![A-Za-z0-9])\\+?\\d[\\d .()\\-]{6,}\\d(?![A-Za-z0-9])")

    fun redact(input: String): String {
        val bounded = input.take(MAX_CHARS)
        val withoutCredentials = bounded.replace(credentialLabels, "$1[REDACTED]")
        val withoutEmails = withoutCredentials.replace(emailAddress, "[REDACTED EMAIL]")
        val withoutLongNumbers = withoutEmails.replace(longNumeric, "[REDACTED NUMBER]")
        return phoneLike.replace(withoutLongNumbers) { match ->
            if (match.value.count(Char::isDigit) >= 8) "[REDACTED PHONE]" else match.value
        }
    }

    fun isShareable(input: String): Boolean =
        input.isNotBlank() &&
            input.length <= MAX_CHARS &&
            input.none { it.isISOControl() }

    /**
     * Re-check authorization at the moment of sharing, not only when the preview screen opens.
     * Revoking the allowlist or preview toggle immediately invalidates an already-open review.
     */
    fun isAuthorizedToShare(
        packageName: String,
        allowedPackages: Set<String>,
        previewEnabled: Boolean,
        capturedAt: Long,
        now: Long = System.currentTimeMillis()
    ): Boolean =
        previewEnabled &&
            ScreenAssistPolicy.mayRead(packageName, allowedPackages) &&
            capturedAt > 0L &&
            now >= capturedAt &&
            now - capturedAt <= 60_000L
}
