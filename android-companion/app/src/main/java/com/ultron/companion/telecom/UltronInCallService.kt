package com.ultron.companion.telecom

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.os.Build
import android.telecom.Call
import android.telecom.InCallService

class UltronInCallService : InCallService() {
    override fun onCreate() {
        super.onCreate()
        activeService = this
        createCallChannel()
    }

    override fun onCallAdded(call: Call) {
        super.onCallAdded(call)
        activeCall = call
        call.registerCallback(callCallback)
        showCallNotification(call)
    }

    override fun onCallRemoved(call: Call) {
        call.unregisterCallback(callCallback)
        if (activeCall === call) activeCall = null
        getSystemService(NotificationManager::class.java).cancel(CALL_NOTIFICATION_ID)
        super.onCallRemoved(call)
    }

    override fun onDestroy() {
        if (activeService === this) activeService = null
        super.onDestroy()
    }

    private val callCallback = object : Call.Callback() {
        override fun onStateChanged(call: Call, state: Int) {
            if (state == Call.STATE_DISCONNECTED) getSystemService(NotificationManager::class.java).cancel(CALL_NOTIFICATION_ID)
            else showCallNotification(call)
        }
    }

    private fun createCallChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(CALL_CHANNEL, "Phone calls", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Incoming and ongoing call controls"
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            }
            getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
    }

    private fun showCallNotification(call: Call) {
        val handle = call.details.handle?.schemeSpecificPart ?: "Unknown caller"
        val incoming = call.state == Call.STATE_RINGING
        val open = Intent(this, CallActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        val content = PendingIntent.getActivity(this, 1, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(this, CALL_CHANNEL)
            else @Suppress("DEPRECATION") Notification.Builder(this)
        builder.setSmallIcon(android.R.drawable.sym_action_call)
            .setContentTitle(if (incoming) "Incoming call" else "Call in progress")
            .setContentText(handle)
            .setCategory(Notification.CATEGORY_CALL)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(incoming)
            .setContentIntent(content)
            .setAutoCancel(false)
        if (incoming && Build.VERSION.SDK_INT >= 34 && getSystemService(NotificationManager::class.java).canUseFullScreenIntent()) {
            builder.setFullScreenIntent(content, true)
        }
        getSystemService(NotificationManager::class.java).notify(CALL_NOTIFICATION_ID, builder.build())
    }

    companion object {
        @Volatile var activeCall: Call? = null
            private set
        @Volatile var activeService: UltronInCallService? = null
            private set
        fun answer() { activeCall?.takeIf { it.state == Call.STATE_RINGING }?.answer(0) }
        fun reject() { activeCall?.takeIf { it.state == Call.STATE_RINGING }?.disconnect() }
        fun end() { activeCall?.disconnect() }
        private const val CALL_CHANNEL = "ultron_calls"
        private const val CALL_NOTIFICATION_ID = 4401
    }
}
