package com.ultron.companion

import android.Manifest
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build

object TaskReminderScheduler {
    const val EXTRA_TASK_ID = "ultron_task_id"
    const val EXTRA_TASK_TITLE = "ultron_task_title"
    fun canPostNotifications(context: Context): Boolean =
        Build.VERSION.SDK_INT < 33 ||
            context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    fun schedule(context: Context, taskId: Long, title: String, triggerAtMillis: Long): Boolean {
        if (triggerAtMillis <= System.currentTimeMillis()) return false
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val pendingIntent = reminderPendingIntent(context, taskId, title)
        // Inexact, idle-aware alarm: no SCHEDULE_EXACT_ALARM privilege is requested.
        alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pendingIntent)
        return true
    }

    fun cancel(context: Context, taskId: Long) {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val intent = Intent(context, TaskReminderReceiver::class.java).apply {
            action = ACTION_SHOW_REMINDER
            data = android.net.Uri.parse("ultron://task-reminder/$taskId")
        }
        val pending = PendingIntent.getBroadcast(
            context, taskId.hashCode(), intent,
            PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
        )
        if (pending != null) {
            alarmManager.cancel(pending)
            pending.cancel()
        }
        val notifications = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        notifications.cancel(taskId.hashCode())
    }

    private fun reminderPendingIntent(context: Context, taskId: Long, title: String): PendingIntent {
        val intent = Intent(context, TaskReminderReceiver::class.java).apply {
            action = ACTION_SHOW_REMINDER
            data = android.net.Uri.parse("ultron://task-reminder/$taskId")
            putExtra(EXTRA_TASK_ID, taskId)
            putExtra(EXTRA_TASK_TITLE, title)
        }
        return PendingIntent.getBroadcast(
            context, taskId.hashCode(), intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    const val ACTION_SHOW_REMINDER = "com.ultron.companion.SHOW_TASK_REMINDER"
}

class TaskReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val taskId = intent.getLongExtra(TaskReminderScheduler.EXTRA_TASK_ID, -1L)
        if (taskId <= 0L || !TaskReminderScheduler.canPostNotifications(context)) return
        val store = TaskStore(context)
        val task = try {
            store.list().firstOrNull { it.id == taskId && !it.isCompleted && it.dueAt != null }
        } finally {
            store.close()
        } ?: return
        val title = task.title

        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= 26) {
            manager.createNotificationChannel(
                NotificationChannel(
                    "ultron_task_reminders",
                    "Task reminders",
                    NotificationManager.IMPORTANCE_DEFAULT
                ).apply { description = "Notifications for reminders you create in ULTRON." }
            )
        }
        val openApp = Intent(context, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }
        val contentIntent = PendingIntent.getActivity(
            context, taskId.hashCode(), openApp,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val notification = if (Build.VERSION.SDK_INT >= 26) {
            Notification.Builder(context, "ultron_task_reminders")
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(context)
        }.setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("ULTRON task reminder")
            .setContentText(title)
            .setContentIntent(contentIntent)
            .setAutoCancel(true)
            .build()
        manager.notify(taskId.hashCode(), notification)
    }
}

class TaskReminderBootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED) return
        val store = TaskStore(context)
        try {
            store.list().filter { !it.isCompleted && it.dueAt != null && it.dueAt > System.currentTimeMillis() }
                .forEach { task -> TaskReminderScheduler.schedule(context, task.id, task.title, task.dueAt!!) }
        } finally {
            store.close()
        }
    }
}
