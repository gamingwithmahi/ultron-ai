package com.ultron.companion

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/**
 * Transparent, local privacy information for the Android companion.
 * This screen does not inspect or transmit personal data.
 */
class PrivacyCenterActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(28), dp(20), dp(28))
            setBackgroundColor(0xFF07111D.toInt())
        }
        content.addView(label("ULTRON PRIVACY CENTER", 25f, 0xFF67E8F9.toInt()))
        content.addView(label("YOUR DATA. YOUR DEVICE. YOUR CONTROL.", 11f, 0xFF9AB8C9.toInt()))
        section(content, "VOICE & MICROPHONE",
            "Push-to-talk requests the microphone only after you tap START LISTENING. Optional wake phrase is a separate user-started foreground microphone service with a persistent notification; it uses Android's on-device recognizer where supported, stops listening after detecting the phrase and asks you to open ULTRON. It does not execute a command. ULTRON does not intentionally upload audio. Availability and offline language models depend on your Android speech provider.")
        section(content, "LOCAL TASKS",
            "Tasks and reminders are stored in the app's private local database. This build does not sync task data to a cloud account.")
        section(content, "CALLS",
            "Calls use Android Telecom and system permission controls. ULTRON does not record calls or silently answer them. Phone details remain within the local call interface in this phase.")
        section(content, "ACCESSIBILITY & SCREEN READING",
            "Screen reading is disabled until you manually enable ULTRON in Android Accessibility settings, add an app to the local allowlist and separately enable Local Text Preview. Before reading, ULTRON checks that the accessibility event and active window package match. Banking, Bangladesh wallet apps (bKash, Nagad, Rocket, upay, SureCash, CellFin, OK Wallet and mCash), payment, OTP, password-manager and authenticator packages are excluded. Only the latest bounded text from the currently allowlisted foreground app is held in process RAM for local viewing; it is not written to disk or uploaded and is cleared when disabled or the service stops. A timestamp and character count may be retained locally. Screen Action Approval is a separate optional, one-time control: the user must approve an exact visible label for one allowlisted package; approval expires after 15 seconds and the click is attempted only when exactly one clickable target matches. Ambiguous matches fail closed. Sensitive action labels are blocked. ULTRON does not type, use coordinates, perform gestures or submit forms.")
        section(content, "OVERLAY",
            "The floating assistant bubble is optional and requires the Android Display over other apps permission. It only opens ULTRON and can be stopped from the app. It does not capture screen content.")
        section(content, "DEVICE HEALTH",
            "Battery, RAM, ULTRON app files/cache size, app-private storage availability and uptime are read locally on demand through public Android APIs. A separate credential-free HTTPS health check reports server status and latency only; local device metrics and identifiers are never uploaded.")
        section(content, "NOTIFICATIONS",
            "Notification access is optional and user-controlled in Android Settings. The current foundation stores limited event metadata for explicitly allowlisted non-sensitive apps. It never reads message content, sender, OTP, actions or attachments. Financial and credential-related apps are blocked.")
        section(content, "COMMAND SAFETY",
            "Commands are matched against a fixed local allowlist. Unknown commands are ignored. Voice navigation requires an explicit Execute tap. Messaging, financial transfers, trading, file deletion and arbitrary shell commands are not available.")
        section(content, "LOCAL MEMORY",
            "Approved command history is OFF by default. If you enable it in Local Memory, ULTRON stores only the command category and timestamp after you approve a supported action. Raw speech transcripts and audio are not stored. You can disable saving or clear the history at any time.")
        section(content, "NETWORK & THIRD-PARTY SERVICES",
            "The Android companion uses HTTPS for device pairing, server health checks, and user-initiated handoffs. Voice recognition itself is on-device and audio is not uploaded by the companion. If you explicitly choose Review Transcript in Gemini Chat, the recognized text is placed in a browser draft; the web app requires Voice Input & Output to be enabled, and nothing is sent until you review the draft and press Send. Screen Context Relay similarly requires its separate privacy toggle and a manual Send action. Android speech and Text-to-Speech providers are system components; their own privacy behavior is governed by your device and provider settings.")
        content.addView(Button(this).apply {
            text = "OPEN ANDROID APP PERMISSIONS"
            setOnClickListener {
                runCatching {
                    startActivity(Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.parse("package:$packageName")))
                }
            }
        }, match())
        content.addView(Button(this).apply {
            text = "CLOSE PRIVACY CENTER"
            setOnClickListener { finish() }
        }, match())
        setContentView(ScrollView(this).apply { addView(content) })
    }

    private fun section(parent: LinearLayout, heading: String, body: String) {
        parent.addView(label(heading, 13f, 0xFF67E8F9.toInt()).apply {
            setPadding(0, dp(20), 0, dp(6))
        })
        parent.addView(label(body, 14f, 0xFFB8D7E5.toInt()).apply {
            setPadding(0, 0, 0, dp(4))
        })
    }

    private fun label(value: String, size: Float, color: Int) = TextView(this).apply {
        text = value
        textSize = size
        setTextColor(color)
        gravity = Gravity.START
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()
    private fun match() = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT
    )
}
