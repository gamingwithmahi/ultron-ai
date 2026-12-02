package com.ultron.companion

import java.util.Locale

data class ApprovedScreenAction(
    val packageName: String,
    val exactLabel: String,
    val expiresAt: Long
)

/** A single-use, foreground-package-bound approval. No coordinates, typing or gestures. */
object ScreenActionApprovalGate {
    private var pending: ApprovedScreenAction? = null

    private val blockedLabels = listOf(
        "send", "submit", "pay", "payment", "transfer", "confirm", "purchase",
        "buy", "delete", "remove", "withdraw", "deposit", "login", "log in",
        "sign in", "password", "otp", "verify", "authorize", "allow", "install",
        "uninstall", "call", "answer", "decline", "post", "publish",
        "পাঠান", "জমা", "পেমেন্ট", "টাকা", "ট্রান্সফার", "নিশ্চিত", "মুছুন",
        "কিনুন", "লগইন", "পাসওয়ার্ড", "অনুমতি", "প্রকাশ"
    )

    fun isUniqueMatchCount(matchCount: Int): Boolean = matchCount == 1

    fun isSafeLabel(label: String): Boolean {
        val normalized = label.trim().lowercase(Locale.ROOT)
        if (normalized.length !in 1..80) return false
        if (normalized.any { it.isISOControl() }) return false
        return blockedLabels.none { normalized.contains(it) }
    }

    @Synchronized
    fun approve(packageName: String, exactLabel: String, now: Long = System.currentTimeMillis()): Boolean {
        if (!ScreenAssistPolicy.isValidPackage(packageName) ||
            ScreenAssistPolicy.isSensitivePackage(packageName) ||
            !ScreenActionApprovalGate.isSafeLabel(exactLabel) ||
            now <= 0L
        ) {
            pending = null
            return false
        }
        pending = ApprovedScreenAction(packageName, exactLabel.trim(), now + 15_000L)
        return true
    }

    @Synchronized
    fun peekForPackage(packageName: String, now: Long = System.currentTimeMillis()): ApprovedScreenAction? {
        val action = pending ?: return null
        if (now > action.expiresAt || packageName != action.packageName) {
            if (now > action.expiresAt) pending = null
            return null
        }
        return action
    }

    @Synchronized
    fun consume(packageName: String, visibleLabel: String, now: Long = System.currentTimeMillis()): Boolean {
        val action = pending ?: return false
        if (now > action.expiresAt) {
            pending = null
            return false
        }
        // A background app must not consume an approval intended for another package.
        if (packageName != action.packageName) return false
        pending = null
        return visibleLabel.trim().equals(action.exactLabel, ignoreCase = true) &&
            isSafeLabel(visibleLabel)
    }

    @Synchronized
    fun clear() { pending = null }
}
