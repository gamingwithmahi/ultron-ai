package com.ultron.companion.telecom

import android.annotation.SuppressLint
import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.Bundle
import android.telecom.Call
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

class CallActivity : Activity() {
    private val callStateReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action == UltronInCallService.ACTION_CALL_STATE_CHANGED) render()
        }
    }

    @SuppressLint("UnspecifiedRegisterReceiverFlag")
    override fun onStart() {
        super.onStart()
        val filter = IntentFilter(UltronInCallService.ACTION_CALL_STATE_CHANGED)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(callStateReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            @Suppress("DEPRECATION")
            registerReceiver(callStateReceiver, filter)
        }
        render()
    }

    override fun onStop() {
        unregisterReceiver(callStateReceiver)
        super.onStop()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        }
        render()
    }

    override fun onResume() {
        super.onResume()
        render()
    }

    private fun Int?.toUltronCallState(): UltronCallState = when (this) {
        Call.STATE_RINGING -> UltronCallState.RINGING
        Call.STATE_ACTIVE -> UltronCallState.ACTIVE
        Call.STATE_DIALING -> UltronCallState.DIALING
        Call.STATE_CONNECTING -> UltronCallState.CONNECTING
        Call.STATE_HOLDING -> UltronCallState.HOLDING
        Call.STATE_DISCONNECTING -> UltronCallState.DISCONNECTING
        Call.STATE_DISCONNECTED -> UltronCallState.DISCONNECTED
        else -> UltronCallState.OTHER
    }

    private fun render() {
        val call = UltronInCallService.activeCall
        val state = call?.state
        val incoming = state == Call.STATE_RINGING
        val policyState = state.toUltronCallState()
        val audioState = UltronInCallService.currentAudioState
        val audioControlsAvailable = CallUiPolicy.canControlAudio(policyState, audioState != null)
        val canEnd = CallUiPolicy.canEndCall(policyState)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(28, 40, 28, 40)
            setBackgroundColor(0xFF07111D.toInt())
        }
        val number = call?.details?.handle?.schemeSpecificPart ?: "Call service not connected"
        root.addView(TextView(this).apply {
            text = if (incoming) "INCOMING CALL" else "ULTRON CALL"
            textSize = 20f
            setTextColor(0xFF67E8F9.toInt())
            gravity = Gravity.CENTER
        })
        root.addView(TextView(this).apply {
            text = number
            textSize = 24f
            setTextColor(0xFFFFFFFF.toInt())
            gravity = Gravity.CENTER
            setPadding(0, 24, 0, 24)
        })
        root.addView(TextView(this).apply {
            text = when (state) {
                Call.STATE_RINGING -> "Ringing"
                Call.STATE_DIALING -> "Dialing"
                Call.STATE_CONNECTING -> "Connecting"
                Call.STATE_ACTIVE -> "Connected"
                Call.STATE_HOLDING -> "On hold"
                Call.STATE_DISCONNECTING -> "Ending call"
                Call.STATE_DISCONNECTED -> "Call ended"
                else -> if (call == null) "No active call session" else "Call state unavailable"
            }
            textSize = 14f
            setTextColor(0xFF9AD9E8.toInt())
            gravity = Gravity.CENTER
            setPadding(0, 8, 0, 16)
        })

        if (call == null) {
            root.addView(TextView(this).apply {
                text = "Open the phone app or wait for Android Telecom to connect ULTRON. Call controls are disabled until a valid call session is available."
                textSize = 13f
                setTextColor(0xFF8FA9B8.toInt())
                gravity = Gravity.CENTER
                setPadding(0, 8, 0, 16)
            })
            root.addView(Button(this).apply {
                text = "CLOSE"
                setOnClickListener { finish() }
            })
        } else if (incoming) {
            root.addView(Button(this).apply {
                text = "ANSWER"
                setOnClickListener { UltronInCallService.answer(); render() }
            })
            root.addView(Button(this).apply {
                text = "DECLINE"
                setOnClickListener { UltronInCallService.reject(); finish() }
            })
        } else if (audioControlsAvailable) {
            val audio = audioState
            root.addView(TextView(this).apply {
                text = if (audio?.isMuted == true) "Microphone: muted" else "Microphone: on"
                textSize = 13f
                setTextColor(0xFF9AD9E8.toInt())
                gravity = Gravity.CENTER
                setPadding(0, 4, 0, 12)
            })
            root.addView(Button(this).apply {
                text = "MUTE / UNMUTE"
                setOnClickListener { UltronInCallService.toggleMute(); render() }
            })
            root.addView(Button(this).apply {
                text = "SPEAKER / EARPIECE"
                setOnClickListener { UltronInCallService.toggleSpeaker(); render() }
            })
        }

        if (canEnd) {
            root.addView(Button(this).apply {
                text = "END CALL"
                setOnClickListener { UltronInCallService.end(); finish() }
            })
        }
        setContentView(root)
    }
}
