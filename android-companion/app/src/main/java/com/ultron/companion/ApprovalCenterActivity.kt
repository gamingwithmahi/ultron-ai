package com.ultron.companion

import android.app.Activity
import android.app.AlertDialog
import android.os.Bundle
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/** Review-first screen interaction. Each click is exact-label, allowlist-bound and single-use. */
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
        root.addView(TextView(this).apply {
            text = "ULTRON APPROVAL CENTER"
            textSize = 24f
            setTextColor(0xFF67E8F9.toInt())
        })
        root.addView(TextView(this).apply {
            text = "ONE ACTION · ONE REVIEW · ONE USE"
            textSize = 11f
            setTextColor(0xFF9AB8C9.toInt())
            setPadding(0, dp(4), 0, dp(16))
        })
        root.addView(TextView(this).apply {
            text = "This prototype can approve one exact visible button label in one allowlisted app. The action expires after 15 seconds. No coordinates, typing, scrolling, form submission or background action. Financial, account, authentication, destructive and message-send labels are blocked. Use only in a trusted test app."
            textSize = 13f
            setTextColor(0xFFB8D7E5.toInt())
        })
        packageInput = EditText(this).apply {
            hint = "Allowlisted package, e.g. com.example.reader"
            setSingleLine(true)
            setTextColor(0xFFFFFFFF.toInt())
            setHintTextColor(0xFF7893A5.toInt())
        }
        labelInput = EditText(this).apply {
            hint = "Exact visible safe button label"
            setSingleLine(true)
            setTextColor(0xFFFFFFFF.toInt())
            setHintTextColor(0xFF7893A5.toInt())
        }
        root.addView(packageInput, match())
        root.addView(labelInput, match())
        status = TextView(this).apply {
            text = "No pending action."
            textSize = 13f
            setTextColor(0xFFB8D7E5.toInt())
            setPadding(0, dp(12), 0, dp(12))
        }
        root.addView(status, match())
        root.addView(Button(this).apply {
            text = "REVIEW & APPROVE ONE CLICK"
            setOnClickListener { reviewAndApprove() }
        }, match())
        root.addView(Button(this).apply {
            text = "CANCEL PENDING APPROVAL"
            setOnClickListener {
                ScreenActionApprovalGate.clear()
                status.text = "Pending approval cancelled."
            }
        }, match())
        root.addView(Button(this).apply {
            text = "OPEN ACCESSIBILITY SETTINGS"
            setOnClickListener {
                runCatching { startActivity(android.content.Intent(android.provider.Settings.ACTION_ACCESSIBILITY_SETTINGS)) }
            }
        }, match())
        root.addView(Button(this).apply {
            text = "CLOSE"
            setOnClickListener { finish() }
        }, match())
        setContentView(ScrollView(this).apply { addView(root) })
    }

    private fun reviewAndApprove() {
        val packageName = packageInput.text.toString().trim()
        val label = labelInput.text.toString().trim()
        val prefs = getSharedPreferences(ScreenAssistAccessibilityService.PREFS, MODE_PRIVATE)
        val allowlisted = packageName in ScreenAssistAccessibilityService.allowedPackages(prefs)
        if (!allowlisted || !prefs.getBoolean(ScreenAssistAccessibilityService.KEY_PREVIEW_ENABLED, false)) {
            status.text = "Blocked: add this non-sensitive app to Screen Assist allowlist and enable Local Text Preview first."
            return
        }
        if (!ScreenActionApprovalGate.isSafeLabel(label)) {
            status.text = "Blocked: this label is empty, too long, or resembles a sensitive/consequential action."
            return
        }
        AlertDialog.Builder(this)
            .setTitle("Approve this exact click?")
            .setMessage("App: $packageName\nButton text: $label\n\nOne matching visible clickable control may be clicked within 15 seconds. Review the target carefully.")
            .setPositiveButton("APPROVE ONCE") { _, _ ->
                val stillAllowed = packageName in ScreenAssistAccessibilityService.allowedPackages(prefs) &&
                    prefs.getBoolean(ScreenAssistAccessibilityService.KEY_PREVIEW_ENABLED, false)
                if (stillAllowed && ScreenActionApprovalGate.approve(packageName, label)) {
                    status.text = "Approved once. Switch to the exact allowlisted app within 15 seconds. Approval is consumed on the next matching accessibility event."
                } else {
                    status.text = "Approval failed or permission state changed."
                }
            }
            .setNegativeButton("CANCEL", null)
            .show()
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
    private fun match() = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
}
