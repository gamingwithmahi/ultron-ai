package com.ultron.companion

import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

object NotificationPackagePolicy {
    private val packagePattern = Regex("^[A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z][A-Za-z0-9_]*)+$")

    fun isValid(packageName: String): Boolean =
        packageName.length in 3..255 && packagePattern.matches(packageName)

    fun isAllowed(packageName: String, allowedPackages: Set<String>): Boolean =
        isValid(packageName) &&
            !ScreenAssistPolicy.isSensitivePackage(packageName) &&
            packageName in allowedPackages
}

object NotificationIntelligence {
    const val PREFS = "ultron_notification_intelligence"
    const val KEY_ALLOWED = "allowed_packages"
    const val KEY_COUNT = "event_count"
    const val KEY_LAST_PACKAGE = "last_package"
    const val KEY_LAST_TIMESTAMP = "last_timestamp"

    fun allowedPackages(prefs: android.content.SharedPreferences): Set<String> =
        prefs.getStringSet(KEY_ALLOWED, emptySet())?.toSet().orEmpty()
}

/**
 * Opt-in listener. It deliberately never reads notification title, text,
 * messages, sender identity, actions, or attachments. Only local event counts
 * for explicitly allowlisted, non-sensitive package names are retained.
 */
class NotificationIntelligenceService : NotificationListenerService() {
    override fun onNotificationPosted(sbn: StatusBarNotification) {
        val prefs = getSharedPreferences(NotificationIntelligence.PREFS, MODE_PRIVATE)
        val allowed = NotificationIntelligence.allowedPackages(prefs)
        if (!NotificationPackagePolicy.isAllowed(sbn.packageName, allowed)) return

        synchronized(NotificationIntelligenceService::class.java) {
            val count = prefs.getLong(NotificationIntelligence.KEY_COUNT, 0L)
            prefs.edit()
                .putLong(NotificationIntelligence.KEY_COUNT, count + 1L)
                .putString(NotificationIntelligence.KEY_LAST_PACKAGE, sbn.packageName)
                .putLong(NotificationIntelligence.KEY_LAST_TIMESTAMP, System.currentTimeMillis())
                .apply()
        }
    }
}
