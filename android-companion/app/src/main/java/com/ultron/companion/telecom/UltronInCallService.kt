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
    private val calls = linkedSetOf<Call>()

    override fun onCreate() {
        super.onCreate()
        activeService = this
        createCallChannel()
    }

    override fun onCallAudioStateChanged(audioState: android.telecom.CallAudioState) {
        super.onCallAudioStateChanged(audioState)
        currentAudioState = audioState
        notifyCallUiChanged()
    }

    override fun onCallAdded(call: Call) {
        super.onCallAdded(call)
        calls.add(call)
        call.registerCallback(callCallback)
        selectActiveCall()
        showCallNotification(call)
        notifyCallUiChanged()
    }

    override fun onCallRemoved(call: Call) {
        call.unregisterCallback(callCallback)
        calls.remove(call)
        selectActiveCall()
        if (calls.isEmpty()) getSystemService(NotificationManager::class.java).cancel(CALL_NOTIFICATION_ID)
        else activeCall?.let(::showCallNotification)
        notifyCallUiChanged()
        super.onCallRemoved(call)
    }

    override fun onDestroy() {
        calls.forEach { it.unregisterCallback(callCallback) }
        calls.clear()
        if (activeService === this) {
            activeService = null
            activeCall = null
            currentAudioState = null
        }
        getSystemService(NotificationManager::class.java).cancel(CALL_NOTIFICATION_ID)
        super.onDestroy()
    }

    private fun selectActiveCall() {
        activeCall = calls.firstOrNull { it.state == Call.STATE_RINGING }
            ?: calls.firstOrNull { it.state == Call.STATE_ACTIVE }
            ?: calls.lastOrNull { it.state != Call.STATE_DISCONNECTED && it.state != Call.STATE_DISCONNECTING }
    }

    private val callCallback = object : Call.Callback() {
        override fun onStateChanged(call: Call, state: Int) {
            selectActiveCall()
            if (calls.isEmpty()) getSystemService(NotificationManager::class.java).cancel(CALL_NOTIFICATION_ID)
            else showCallNotification(activeCall ?: call)
            notifyCallUiChanged()
        }
    }

    private fun notifyCallUiChanged() {
        // Package-scoped broadcast: no call number or other call metadata is sent.
        sendBroadcast(Intent(ACTION_CALL_STATE_CHANGED).setPackage(packageName))
    }

    private fun createCallChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(CALL_CHANNEL, "Phone calls", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Incoming and ongoing call controls"
                lockscreenVisibility = Notification.VISIBILITY_PRIVATE
            }
            getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
    }

    private fun showCallNotification(call: Call) {
        // Keep phone numbers out of notification text, including on lock screens.
        val incoming = call.state == Call.STATE_RINGING
        val open = Intent(this, CallActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        val content = PendingIntent.getActivity(
            this, CALL_NOTIFICATION_ID, open,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val builder = Notification.Builder(this, CALL_CHANNEL)
            .setSmallIcon(android.R.drawable.sym_action_call)
            .setContentTitle(if (incoming) "Incoming call" else "Call in progress")
            .setContentText("ULTRON Companion")
            .setCategory(Notification.CATEGORY_CALL)
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(content)
            .setAutoCancel(false)

        val manager = getSystemService(NotificationManager::class.java)
        val fullScreenAllowed = Build.VERSION.SDK_INT < 34 || manager.canUseFullScreenIntent()
        if (incoming && fullScreenAllowed) builder.setFullScreenIntent(content, true)
        manager.notify(CALL_NOTIFICATION_ID, builder.build())
    }

    companion object {
        @Volatile var activeCall: Call? = null
            private set
        @Volatile var activeService: UltronInCallService? = null
            private set
        @Volatile var currentAudioState: android.telecom.CallAudioState? = null
            private set

            private fun Call.policyState(): UltronCallState = when (state) {
                Call.STATE_RINGING -> UltronCallState.RINGING
                Call.STATE_ACTIVE -> UltronCallState.ACTIVE
                Call.STATE_DIALING -> UltronCallState.DIALING
                Call.STATE_CONNECTING -> UltronCallState.CONNECTING
                Call.STATE_HOLDING -> UltronCallState.HOLDING
                Call.STATE_DISCONNECTING -> UltronCallState.DISCONNECTING
                Call.STATE_DISCONNECTED -> UltronCallState.DISCONNECTED
                else -> UltronCallState.OTHER
            }
        
        

        fun toggleMute() {
            val service = activeService ?: return
            val current = currentAudioState ?: return
            service.setMuted(!current.isMuted)
        }

        fun toggleSpeaker() {
            val service = activeService ?: return
            val current = currentAudioState ?: return
            val target = if (current.route == android.telecom.CallAudioState.ROUTE_SPEAKER) {
                android.telecom.CallAudioState.ROUTE_EARPIECE
            } else android.telecom.CallAudioState.ROUTE_SPEAKER
            if (current.supportedRouteMask and target != 0) service.setAudioRoute(target)
        }

        fun answer() {
            val call = activeCall ?: return
            if (CallActionPolicy.isAllowed(call.policyState(), UltronCallAction.ANSWER)) call.answer(0)
        }

        fun reject() {
            val call = activeCall ?: return
            if (CallActionPolicy.isAllowed(call.policyState(), UltronCallAction.REJECT)) call.disconnect()
        }

        fun end() {
            val call = activeCall ?: return
            if (CallActionPolicy.isAllowed(call.policyState(), UltronCallAction.END)) call.disconnect()
        }

        const val ACTION_CALL_STATE_CHANGED = "com.ultron.companion.ACTION_CALL_STATE_CHANGED"
        private const val CALL_CHANNEL = "ultron_calls"
        private const val CALL_NOTIFICATION_ID = 4401
    }
}
