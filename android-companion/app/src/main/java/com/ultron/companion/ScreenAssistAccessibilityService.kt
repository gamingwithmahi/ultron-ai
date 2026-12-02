package com.ultron.companion

import android.accessibilityservice.AccessibilityService
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

object ScreenAssistPolicy {
    private val packagePattern = Regex("^[A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z][A-Za-z0-9_]*)+$")
    private val sensitiveFragments = listOf("bank", "wallet", "payment", "pay", "finance", "authenticator", "password", "1password", "bitwarden", "keepass", "vault")

    fun isValidPackage(value: String): Boolean = value.length in 3..255 && packagePattern.matches(value)
    fun isSensitivePackage(value: String): Boolean {
        val normalized = value.lowercase()
        return sensitiveFragments.any { normalized.contains(it) }
    }
    fun mayRead(packageName: String, allowed: Set<String>): Boolean =
        isValidPackage(packageName) && !isSensitivePackage(packageName) && packageName in allowed

    fun extractVisibleText(root: AccessibilityNodeInfo?, maxChars: Int = 3000): String {
        if (root == null || maxChars !in 1..10000) return ""
        val output = StringBuilder()
        fun visit(node: AccessibilityNodeInfo?, depth: Int) {
            if (node == null || depth > 20 || output.length >= maxChars) return
            val value = node.text?.toString()?.trim().orEmpty()
            if (value.isNotEmpty() && output.length < maxChars) {
                if (output.isNotEmpty()) output.append('\n')
                output.append(value.take(maxChars - output.length))
            }
            for (index in 0 until minOf(node.childCount, 100)) {
                if (output.length >= maxChars) break
                visit(node.getChild(index), depth + 1)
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
        fun allowedPackages(prefs: android.content.SharedPreferences): Set<String> =
            prefs.getStringSet(KEY_ALLOWED, emptySet())?.toSet().orEmpty()
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event == null || event.eventType !in setOf(
                AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED,
                AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED
            )) return
        val packageName = event.packageName?.toString() ?: return
        val prefs = getSharedPreferences(PREFS, MODE_PRIVATE)
        if (!ScreenAssistPolicy.mayRead(packageName, allowedPackages(prefs))) return
        val text = ScreenAssistPolicy.extractVisibleText(rootInActiveWindow)
        if (text.isEmpty()) return
        // Deliberately retain only timestamp and length, never the screen text itself.
        prefs.edit().putLong(KEY_LAST_CAPTURE_AT, System.currentTimeMillis())
            .putInt(KEY_LAST_TEXT_LENGTH, text.length).apply()
    }

    override fun onInterrupt() = Unit
}
