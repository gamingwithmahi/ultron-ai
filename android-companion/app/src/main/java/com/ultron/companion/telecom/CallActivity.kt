package com.ultron.companion.telecom

import android.app.Activity
import android.os.Bundle
import android.telecom.Call
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

class CallActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (android.os.Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(true); setTurnScreenOn(true) }
        render()
    }

    override fun onResume() { super.onResume(); render() }

    private fun render() {
        val call = UltronInCallService.activeCall
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(28, 40, 28, 40)
            setBackgroundColor(0xFF07111D.toInt())
        }
        val number = call?.details?.handle?.schemeSpecificPart ?: "No active call"
        val incoming = call?.state == Call.STATE_RINGING
        root.addView(TextView(this).apply {
            text = if (incoming) "INCOMING CALL" else "ULTRON CALL"
            textSize = 20f; setTextColor(0xFF67E8F9.toInt()); gravity = Gravity.CENTER
        })
        root.addView(TextView(this).apply {
            text = number; textSize = 24f; setTextColor(0xFFFFFFFF.toInt())
            gravity = Gravity.CENTER; setPadding(0, 24, 0, 24)
        })
        if (incoming) {
            root.addView(Button(this).apply { text = "ANSWER"; setOnClickListener { UltronInCallService.answer(); render() } })
            root.addView(Button(this).apply { text = "DECLINE"; setOnClickListener { UltronInCallService.reject(); finish() } })
        } else if (call != null && call.state != Call.STATE_DISCONNECTED) {
            root.addView(Button(this).apply { text = "MUTE / UNMUTE"; setOnClickListener { UltronInCallService.toggleMute() } })
            root.addView(Button(this).apply { text = "SPEAKER / EARPIECE"; setOnClickListener { UltronInCallService.toggleSpeaker() } })
            root.addView(Button(this).apply { text = "END CALL"; setOnClickListener { UltronInCallService.end(); finish() } })
        }
        setContentView(root)
    }
}
