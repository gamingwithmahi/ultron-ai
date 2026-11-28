package com.ultron.companion

object TaskReminderPolicy {
    fun isFuture(triggerAtMillis: Long, nowMillis: Long): Boolean = triggerAtMillis > nowMillis
}
