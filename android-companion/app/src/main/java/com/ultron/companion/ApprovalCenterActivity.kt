package com.ultron.companion

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.os.Bundle
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/**
 * Central Android safety workspace. External approvals are displayed as policy states only:
 * approving a record never enables an executor or sends data to another service.
 */
class ApprovalCenterActivity : Activity() {
    private lateinit var packageInput: EditText
    private lateinit var labelInput: EditText
    private lateinit var status: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(28), dp(20), dp(28))
            setBackgroundColor(0xFF07111D.toInt())
        }
        root.addView(label("ULTRON APPROVAL CONTROL WORKSPACE", 23f, 0xFF67E8F9.toInt()))
        root.addView(label("REVIEW · POLICY · USER CONTROL", 11f, 0xFF9AB8C9.toInt()).apply {
            setPadding(0, dp(4), 0, dp(14))
        })
        root.addView(label(
            "Approval is not execution. This Android workspace can approve only one exact, safe, visible click in an allowlisted non-sensitive app. External account, communication, financial and publishing actions remain blocked or user-mediated.",
            13f, 0xFFB8D7E5.toInt()
        ))
        root.addView(section("EXTERNAL ACTION POLICY"))
        val policies = listOf(
            "Gmail send / modify" to "BLOCKED · read-only connection only",
            "WhatsApp send" to "USER HANDOFF ONLY · review and tap Send in WhatsApp",
            "Calendar write" to "BLOCKED · read-only",
            "YouTube publish" to "BLOCKED · draft only",
            "Money transfer" to "PROHIBITED · no executor",
            "Real trading" to "PROHIBITED · simulation only",
            "Permanent file deletion" to "BLOCKED · no executor"
        )
        policies.forEach { (name, state) ->
            val item = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(12), dp(10), dp(12), dp(10))
                setBackgroundColor(0xFF102235.toInt())
            }
            item.addView(label(name, 14f, 0xFF67E8F9.toInt()))
            item.addView(label(state, 11f, 0xFFFFC979.toInt()).apply { setPadding(0, dp(4), 0, 0) })
            root.addView(item, match().apply { bottomMargin = dp(7) })
        }
        root.addView(Button(this).apply {
            text = "OPEN EMAIL & WHATSAPP DRAFT HANDOFF"
            setOnClickListener { startActivity(Intent(this@ApprovalCenterActivity, CommunicationDraftActivity::class.java)) }
        }, match())
        root.addView(Button(this).apply {
            text = "OPEN PRIVACY & PERMISSIONS"
            setOnClickListener { startActivity(Intent(this@ApprovalCenterActivity, PrivacyCenterActivity::class.java)) }
        }, match())
        root.addView(Button(this).apply {
            text = "OPEN FULL WEB APPROVAL QUEUE"
            setOnClickListener {
                startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse("https://ultron-ai-5ivx.onrender.com/admin#approvals")))
            }
        }, match())

        root.addView(section("LOCAL SCREEN ACTION APPROVAL"))
        root.addView(label(
            "Single-use, 15-second approval for one exact visible button label. No coordinates, typing, scrolling, form submission, message-send controls, financial apps or destructive actions. The target app must be explicitly allowlisted and Local Text Preview enabled.",
            12f, 0xFFB8D7E5.toInt()
        ))
        packageInput = field("Allowlisted package, e.g. com.example.reader")
        labelInput = field("Exact visible safe button label")
        root.addView(packageInput, match())
        root.addView(labelInput, match())
        status = label("No pending screen action approval.", 12f, 0xFFB8D7E5.toInt()).apply {
            setPadding(0, dp(12), 0, dp(12))
        }
        root.addView(status, match())
        root.addView(Button(this).apply {
            text = "REVIEW & APPROVE ONE SAFE CLICK"
            setOnClickListener { reviewAndApprove() }
        }, match())
        root.addView(Button(this).apply {
            text = "CANCEL PENDING SCREEN APPROVAL"
            setOnClickListener {
                ScreenActionApprovalGate.clear()
                status.text = "Pending screen approval cancelled."
            }
        }, match())
        root.addView(Button(this).apply {
            text = "OPEN ACCESSIBILITY SETTINGS"
            setOnClickListener { startActivity(Intent(android.provider.Settings.ACTION_ACCESSIBILITY_SETTINGS)) }
        }, match())
        root.addView(Button(this).apply { text = "CLOSE"; setOnClickListener { finish() } }, match())
        setContentView(ScrollView(this).apply { addView(root) })
    }

    private fun reviewAndApprove() {
        val packageName = packageInput.text.toString().trim()
        val exactLabel = labelInput.text.toString().trim()
        val prefs = getSharedPreferences(ScreenAssistAccessibilityService.PREFS, MODE_PRIVATE)
        val allowlisted = packageName in ScreenAssistAccessibilityService.allowedPackages(prefs)
        if (!allowlisted || !prefs.getBoolean(ScreenAssistAccessibilityService.KEY_PREVIEW_ENABLED, false)) {
            status.text = "Blocked: allowlist this non-sensitive app and enable Local Text Preview first."
            return
        }
        if (!ScreenActionApprovalGate.isSafeLabel(exactLabel)) {
            status.text = "Blocked: label is empty, too long, or resembles a sensitive/consequential action."
            return
        }
        AlertDialog.Builder(this)
            .setTitle("Approve this exact click?")
            .setMessage("App: $packageName\nButton: $exactLabel\n\nOne matching visible clickable control may be clicked within 15 seconds. This approval cannot authorize any external communication or financial action.")
            .setPositiveButton("APPROVE ONCE") { _, _ ->
                val stillAllowed = packageName in ScreenAssistAccessibilityService.allowedPackages(prefs) &&
                    prefs.getBoolean(ScreenAssistAccessibilityService.KEY_PREVIEW_ENABLED, false)
                if (stillAllowed && ScreenActionApprovalGate.approve(packageName, exactLabel)) {
                    status.text = "Approved once. Switch to the exact allowlisted app within 15 seconds."
                } else status.text = "Approval failed or permission state changed."
            }
            .setNegativeButton("CANCEL", null)
            .show()
    }

    private fun section(value: String) = label(value, 14f, 0xFF67E8F9.toInt()).apply {
        setPadding(0, dp(18), 0, dp(8))
    }
    private fun label(value: String, size: Float, color: Int) = TextView(this).apply {
        text = value; textSize = size; setTextColor(color)
    }
    private fun field(hintText: String) = EditText(this).apply {
        hint = hintText; setSingleLine(true); setTextColor(0xFFFFFFFF.toInt())
        setHintTextColor(0xFF7893A5.toInt())
    }
    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
    private fun match() = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
}
