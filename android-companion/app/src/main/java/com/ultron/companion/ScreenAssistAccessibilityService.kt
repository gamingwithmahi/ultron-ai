package com.ultron.companion

import android.accessibilityservice.AccessibilityService
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

data class ScreenAssistSnapshot(
    val packageName: String,
    val capturedAt: Long,
    val text: String
)

/** Process-memory-only handoff. Never writes screen content to preferences, files, logs or network. */
object ScreenAssistTransientBuffer {
    @Volatile private var current: ScreenAssistSnapshot? = null

    fun publish(packageName: String, text: String, capturedAt: Long) {
        if (packageName.isBlank() || text.isBlank() || text.length > 3000 || capturedAt <= 0L) {
            clear()
            return
        }
        current = ScreenAssistSnapshot(packageName, capturedAt, text)
    }

    fun snapshot(now: Long = System.currentTimeMillis()): ScreenAssistSnapshot? {
        val value = current ?: return null
        if (now < value.capturedAt || now - value.capturedAt > 60_000L) {
            clear()
            return null
        }
        return value
    }

    fun clear() {
        current = null
    }
}

object ScreenAssistPolicy {
    private val packagePattern = Regex("^[A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z][A-Za-z0-9_]*)+$")
    private val sensitiveFragments = listOf(
        "bank", "wallet", "payment", "pay", "finance",
        "bkash", "nagad", "rocket", "upay", "surecash", "cellfin", "okwallet", "mcash",
        "otp", "authenticator", "password", "1password", "bitwarden", "keepass", "vault"
    )

    fun isValidPackage(value: String): Boolean =
        value.length in 3..255 && packagePattern.matches(value)

    fun isSensitivePackage(value: String): Boolean {
        val normalized = value.lowercase()
        return sensitiveFragments.any { normalized.contains(it) }
    }

    fun mayRead(packageName: String, allowed: Set<String>): Boolean =
        isValidPackage(packageName) && !isSensitivePackage(packageName) && packageName in allowed

    fun mayReadWindow(eventPackage: String, rootPackage: String?, allowed: Set<String>): Boolean =
        rootPackage != null && eventPackage == rootPackage && mayRead(eventPackage, allowed)

    fun extractVisibleText(root: AccessibilityNodeInfo?, maxChars: Int = 3000): String {
        if (root == null || maxChars !in 1..10000) return ""
        val output = StringBuilder()
        fun visit(node: AccessibilityNodeInfo?, depth: Int) {
            if (node == null || depth > 20 || output.length >= maxChars) return
            val value = node.text?.toString()?.trim().orEmpty()
            if (value.isNotEmpty() && output.length < maxChars) {
                if (output.isNotEmpty()) output.append('\n')
                output.append(value.take((maxChars - output.length).coerceAtLeast(0)))
            }
            for (index in 0 until minOf(node.childCount, 100)) {
                if (output.length >= maxChars) break
                val child = node.getChild(index) ?: continue
                try {
                    visit(child, depth + 1)
                } finally {
                    child.recycle()
                }
            }
        }
        visit(root, 0)
        return output.toString().take(maxChars)
    }
}

class ScreenAssistAccessibilityService : AccessibilityService() {
    companion object {
        const val PREFS = "ultron_screen_assist"
        const val KEY_ALLOWED = "allowed_packages"
        const val KEY_LAST_CAPTURE_AT = "last_capture_at"
        const val KEY_LAST_TEXT_LENGTH = "last_text_length"
        const val KEY_PREVIEW_ENABLED = "preview_enabled"

        fun allowedPackages(prefs: android.content.SharedPreferences): Set<String> =
            prefs.getStringSet(KEY_ALLOWED, emptySet())?.toSet().orEmpty()
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event == null || event.eventType !in setOf(
                AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED,
                AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED
            )) return
        val eventPackage = event.packageName?.toString()
        if (eventPackage == null) {
            ScreenAssistTransientBuffer.clear()
            return
        }
        // Keep the last approved preview while ULTRON itself is foreground so the user can inspect it.
        // Do not read ULTRON's own UI or any other non-allowlisted app.
        if (eventPackage == packageName) return
        val prefs = getSharedPreferences(PREFS, MODE_PRIVATE)
        val allowed = allowedPackages(prefs)
        if (!ScreenAssistPolicy.mayRead(eventPackage, allowed) ||
            !prefs.getBoolean(KEY_PREVIEW_ENABLED, false)) {
            ScreenAssistTransientBuffer.clear()
            return
        }

        val root = rootInActiveWindow ?: run {
            ScreenAssistTransientBuffer.clear()
            return
        }
        try {
            val rootPackage = root.packageName?.toString()
            if (!ScreenAssistPolicy.mayReadWindow(eventPackage, rootPackage, allowed)) {
                ScreenAssistTransientBuffer.clear()
                return
            }
            // Only an explicitly approved, exact visible label can trigger one safe click.
            // Consume the approval before attempting the click, so failures never retry.
            val approvedAction = ScreenActionApprovalGate.peekForPackage(eventPackage)
            if (approvedAction != null) {
                val clicked = performExactApprovedClick(root, approvedAction.exactLabel)
                ScreenActionApprovalGate.clear()
                if (clicked) return
            }
            val text = ScreenAssistPolicy.extractVisibleText(root)
            if (text.isEmpty()) {
                ScreenAssistTransientBuffer.clear()
                return
            }
            ScreenAssistTransientBuffer.publish(eventPackage, text, System.currentTimeMillis())
            prefs.edit()
                .putLong(KEY_LAST_CAPTURE_AT, System.currentTimeMillis())
                .putInt(KEY_LAST_TEXT_LENGTH, text.length)
                .apply()
        } finally {
            root.recycle()
        }
    }

    /**
     * Fail closed unless exactly one visible node resolves to an actionable target.
     * The action is performed only after the entire bounded tree has been inspected.
     */
    private fun performExactApprovedClick(root: AccessibilityNodeInfo, exactLabel: String): Boolean {
        if (!ScreenActionApprovalGate.isSafeLabel(exactLabel)) return false
        var matchCount = 0
        var candidate: AccessibilityNodeInfo? = null

        fun visit(node: AccessibilityNodeInfo?, depth: Int) {
            if (node == null || depth > 20) return
            val text = node.text?.toString()?.trim().orEmpty()
            val description = node.contentDescription?.toString()?.trim().orEmpty()
            val exactMatch = text.equals(exactLabel, ignoreCase = true) ||
                description.equals(exactLabel, ignoreCase = true)

            if (exactMatch) {
                var target: AccessibilityNodeInfo? = AccessibilityNodeInfo.obtain(node)
                var levels = 0
                while (target != null && !target.isClickable && levels < 5) {
                    val parent = target.parent
                    target.recycle()
                    target = parent
                    levels++
                }
                if (target?.isClickable == true) {
                    matchCount++
                    if (matchCount == 1) {
                        candidate = target
                        target = null
                    }
                }
                target?.recycle()
            }

            for (index in 0 until minOf(node.childCount, 100)) {
                val child = node.getChild(index) ?: continue
                try {
                    visit(child, depth + 1)
                } finally {
                    child.recycle()
                }
            }
        }

        try {
            visit(root, 0)
            if (!ScreenActionApprovalGate.isUniqueMatchCount(matchCount)) return false
            return candidate?.performAction(AccessibilityNodeInfo.ACTION_CLICK) == true
        } finally {
            candidate?.recycle()
        }
    }

    override fun onInterrupt() {
        ScreenAssistTransientBuffer.clear()
        ScreenActionApprovalGate.clear()
    }

    override fun onDestroy() {
        ScreenAssistTransientBuffer.clear()
        ScreenActionApprovalGate.clear()
        super.onDestroy()
    }
}
