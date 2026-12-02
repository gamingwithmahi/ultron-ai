package com.ultron.companion

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/**
 * User-mediated communication handoff. ULTRON never sends directly:
 * the user reviews the draft in their chosen mail or messaging app and taps Send there.
 */
class CommunicationDraftActivity : Activity() {
    private lateinit var recipient: EditText
    private lateinit var subject: EditText
    private lateinit var message: EditText
    private lateinit var status: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(28), dp(20), dp(28))
            setBackgroundColor(0xFF07111D.toInt())
        }
        root.addView(TextView(this).apply {
            text = "ULTRON COMMUNICATION DRAFTS"
            textSize = 23f
            setTextColor(0xFF67E8F9.toInt())
        })
        root.addView(TextView(this).apply {
            text = "USER-MEDIATED · NO DIRECT SEND · REVIEW IN THE TARGET APP"
            textSize = 11f
            setTextColor(0xFF9AB8C9.toInt())
            setPadding(0, dp(6), 0, dp(16))
        })
        recipient = field("Email recipient (optional name@domain.com)", true)
        subject = field("Email subject", true)
        message = EditText(this).apply {
            hint = "Write your message draft"
            minLines = 6
            maxLines = 12
            gravity = android.view.Gravity.TOP
            setTextColor(0xFFFFFFFF.toInt())
            setHintTextColor(0xFF7893A5.toInt())
            setPadding(dp(12), dp(12), dp(12), dp(12))
        }
        root.addView(recipient, match())
        root.addView(subject, match())
        root.addView(message, match())
        status = TextView(this).apply {
            text = "Drafts stay in this screen until you choose a handoff. Nothing is sent by ULTRON."
            textSize = 12f
            setTextColor(0xFFB8D7E5.toInt())
            setPadding(0, dp(12), 0, dp(12))
        }
        root.addView(status, match())
        root.addView(Button(this).apply {
            text = "REVIEW EMAIL DRAFT IN MAIL APP"
            setOnClickListener { openEmailDraft() }
        }, match())
        root.addView(Button(this).apply {
            text = "REVIEW WHATSAPP DRAFT IN SHARE SHEET"
            setOnClickListener { shareWhatsAppDraft() }
        }, match())
        root.addView(Button(this).apply {
            text = "CLEAR DRAFT"
            setOnClickListener {
                recipient.text.clear()
                subject.text.clear()
                message.text.clear()
                status.text = "Draft cleared."
            }
        }, match())
        root.addView(Button(this).apply {
            text = "CLOSE"
            setOnClickListener { finish() }
        }, match())
        setContentView(ScrollView(this).apply { addView(root) })
    }

    private fun openEmailDraft() {
        val address = recipient.text.toString().trim()
        val title = subject.text.toString().trim().take(180)
        val body = message.text.toString().trim()
        if (address.isNotEmpty() && (address.length > 254 ||
            !Regex("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$").matches(address))) {
            status.text = "Invalid email address. Correct it or leave the recipient blank."
            return
        }
        if (body.isBlank() || body.length > MAX_DRAFT_CHARS) {
            status.text = "Message must contain 1–4,000 characters."
            return
        }
        val mailto = Uri.fromParts("mailto", address, null)
        val intent = Intent(Intent.ACTION_SENDTO, mailto).apply {
            putExtra(Intent.EXTRA_SUBJECT, title)
            putExtra(Intent.EXTRA_TEXT, body)
        }
        launchChooser(intent, "Review email draft")
    }

    private fun shareWhatsAppDraft() {
        val body = message.text.toString().trim()
        if (body.isBlank() || body.length > MAX_DRAFT_CHARS) {
            status.text = "Message must contain 1–4,000 characters."
            return
        }
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, body)
        }
        launchChooser(intent, "Choose WhatsApp or another app")
    }

    private fun launchChooser(intent: Intent, title: String) {
        try {
            startActivity(Intent.createChooser(intent, title))
            status.text = "Draft handed to Android's app chooser. Check recipient and content, then decide whether to send in that app."
        } catch (_: Exception) {
            status.text = "No compatible app is available. Your draft remains on this screen."
        }
    }

    private fun field(hintText: String, singleLine: Boolean) = EditText(this).apply {
        hint = hintText
        setSingleLine(singleLine)
        setTextColor(0xFFFFFFFF.toInt())
        setHintTextColor(0xFF7893A5.toInt())
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
    private fun match() = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)

    companion object {
        private const val MAX_DRAFT_CHARS = 4000
    }
}
