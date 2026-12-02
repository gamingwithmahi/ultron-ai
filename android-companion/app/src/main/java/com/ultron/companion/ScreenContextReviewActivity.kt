package com.ultron.companion

import android.app.Activity
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.util.Base64
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import org.json.JSONObject

/**
 * User-mediated screen context relay. The snapshot remains local until the operator reviews it,
 * confirms the share, and then manually presses Send in the authenticated ULTRON web chat.
 */
class ScreenContextReviewActivity : Activity() {
    private var redactedText = ""
    private var sourcePackage = ""
    private var capturedAt = 0L
    private lateinit var status: TextView
    private lateinit var shareButton: Button

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val snapshot = ScreenAssistTransientBuffer.snapshot()
        redactedText = snapshot?.let { ScreenContextRelayPolicy.redact(it.text) }.orEmpty()
        sourcePackage = snapshot?.packageName.orEmpty()
        capturedAt = snapshot?.capturedAt ?: 0L

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(26), dp(20), dp(28))
            setBackgroundColor(0xFF07111D.toInt())
        }
        root.addView(TextView(this).apply {
            text = "ULTRON SCREEN CONTEXT REVIEW"
            textSize = 22f
            setTextColor(0xFF67E8F9.toInt())
        })
        root.addView(TextView(this).apply {
            text = "LOCAL PREVIEW · EXPLICIT CONSENT · MANUAL SEND"
            textSize = 11f
            setTextColor(0xFF9AB8C9.toInt())
            setPadding(0, dp(5), 0, dp(12))
        })
        status = TextView(this).apply {
            textSize = 12f
            setTextColor(0xFFFFC979.toInt())
            text = if (snapshot == null) {
                "No recent screen context is available. Open an allowlisted app with Local Text Preview enabled, then return here."
            } else {
                "Source app: $sourcePackage\nCaptured: ${android.text.format.DateFormat.format("dd MMM yyyy · HH:mm:ss", capturedAt)}\n\nCredential-like values and long numeric identifiers are redacted before sharing. Review the complete preview below."
            }
        }
        root.addView(status, match())
        val preview = TextView(this).apply {
            text = redactedText.ifBlank { "No screen text available." }
            textSize = 14f
            setTextColor(0xFFFFFFFF.toInt())
            setTextIsSelectable(true)
            setPadding(dp(12), dp(12), dp(12), dp(12))
            setBackgroundColor(0xFF102235.toInt())
        }
        root.addView(preview, match())
        shareButton = Button(this).apply {
            text = "REVIEW & OPEN ULTRON GEMINI CHAT"
            isEnabled = snapshot != null && isCurrentShareAuthorized()
            setOnClickListener { confirmShare() }
        }
        root.addView(shareButton, match())
        root.addView(Button(this).apply {
            text = "CLEAR LOCAL SCREEN CONTEXT"
            setOnClickListener {
                ScreenAssistTransientBuffer.clear()
                redactedText = ""
                preview.text = "Local screen context cleared."
                shareButton.isEnabled = false
                status.text = "Cleared from ULTRON's in-memory screen context buffer."
            }
        }, match())
        root.addView(Button(this).apply { text = "CLOSE"; setOnClickListener { finish() } }, match())
        root.addView(TextView(this).apply {
            text = "The text is placed into the ULTRON web chat draft through a URL fragment, not sent in the page request. The web app removes the fragment after import. It is sent to Gemini only if you review the draft and tap SEND COMMAND. Screen content is never executed as an instruction."
            textSize = 11f
            setTextColor(0xFF9AB8C9.toInt())
            setPadding(0, dp(14), 0, 0)
        }, match())
        setContentView(ScrollView(this).apply { addView(root) })
    }

    private fun confirmShare() {
        if (!isCurrentShareAuthorized()) {
            revokePreview("Sharing blocked: screen preview permission was disabled, the app was removed from the allowlist, or the snapshot expired.")
            return
        }
        AlertDialog.Builder(this)
            .setTitle("Share this screen context with ULTRON?")
            .setMessage("The reviewed, redacted text from $sourcePackage will be placed in your ULTRON web chat draft. It will not be sent until you review and press Send in the web app. Continue?")
            .setPositiveButton("OPEN ULTRON CHAT") { _, _ ->
                if (isCurrentShareAuthorized()) openWebChatDraft()
                else revokePreview("Sharing blocked because permission changed or the screen snapshot expired.")
            }
            .setNegativeButton("CANCEL", null)
            .show()
    }

    private fun isCurrentShareAuthorized(): Boolean {
        val prefs = getSharedPreferences(ScreenAssistAccessibilityService.PREFS, MODE_PRIVATE)
        return ScreenContextRelayPolicy.isShareable(redactedText) &&
            ScreenContextRelayPolicy.isAuthorizedToShare(
                packageName = sourcePackage,
                allowedPackages = ScreenAssistAccessibilityService.allowedPackages(prefs),
                previewEnabled = prefs.getBoolean(ScreenAssistAccessibilityService.KEY_PREVIEW_ENABLED, false),
                capturedAt = capturedAt
            )
    }

    private fun revokePreview(message: String) {
        ScreenAssistTransientBuffer.clear()
        redactedText = ""
        shareButton.isEnabled = false
        status.text = message
    }

    private fun openWebChatDraft() {
        if (!isCurrentShareAuthorized()) {
            revokePreview("Sharing blocked because permission changed or the screen snapshot expired.")
            return
        }
        val payload = JSONObject()
            .put("version", 1)
            .put("packageName", sourcePackage)
            .put("capturedAt", capturedAt)
            .put("text", redactedText)
            .toString()
        val encoded = Base64.encodeToString(
            payload.toByteArray(Charsets.UTF_8),
            Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP
        )
        if (encoded.length > 6000) {
            status.text = "Screen context is too large to share safely."
            return
        }
        val target = Uri.parse("https://ultron-ai-5ivx.onrender.com/admin#screen-context=$encoded")
        try {
            startActivity(Intent(Intent.ACTION_VIEW, target))
            // Clear the in-memory snapshot once the explicit handoff has succeeded.
            ScreenAssistTransientBuffer.clear()
            redactedText = ""
            shareButton.isEnabled = false
            status.text = "Opened ULTRON chat draft. Local screen context has been cleared from memory."
        } catch (_: ActivityNotFoundException) {
            status.text = "No browser is available to open ULTRON. Your screen text remains on this device."
        }
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
    private fun match() = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
}
