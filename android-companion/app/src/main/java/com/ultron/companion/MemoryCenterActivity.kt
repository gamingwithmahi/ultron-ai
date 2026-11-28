package com.ultron.companion

import android.app.Activity
import android.app.AlertDialog
import android.os.Bundle
import android.text.format.DateFormat
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Switch
import android.widget.TextView

/** User-controlled, on-device history of approved command categories only. */
class MemoryCenterActivity : Activity() {
    private lateinit var status: TextView
    private lateinit var historyView: TextView
    private lateinit var saveSwitch: Switch
    private lateinit var store: LocalMemoryStore

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = LocalMemoryStore(this)
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(26), dp(20), dp(30))
            setBackgroundColor(0xFF07111D.toInt())
        }
        content.addView(label("ULTRON LOCAL MEMORY", 25f, 0xFF67E8F9.toInt()))
        content.addView(label("PRIVATE · ON THIS DEVICE · USER CONTROLLED", 11f, 0xFF9AB8C9.toInt()))
        content.addView(label(
            "Memory is OFF by default. When enabled, ULTRON records only the category and time of commands you explicitly approve. It never stores raw voice audio or speech transcripts here.",
            14f, 0xFFB8D7E5.toInt()
        ).apply { setPadding(0, dp(18), 0, dp(14)) })
        saveSwitch = Switch(this).apply {
            text = "SAVE APPROVED COMMAND HISTORY"
            isChecked = LocalMemoryPreferences.isEnabled(this@MemoryCenterActivity)
            setOnCheckedChangeListener { _, enabled ->
                LocalMemoryPreferences.setEnabled(this@MemoryCenterActivity, enabled)
                updateStatus()
            }
        }
        content.addView(saveSwitch, match())
        status = label("", 12f, 0xFF9AB8C9.toInt()).apply {
            setPadding(0, dp(10), 0, dp(14))
        }
        content.addView(status, match())
        content.addView(label("RECENT ACTIVITY", 13f, 0xFF67E8F9.toInt()).apply {
            setPadding(0, dp(16), 0, dp(8))
        })
        historyView = label("", 14f, 0xFFB8D7E5.toInt())
        content.addView(historyView, match())
        content.addView(Button(this).apply {
            text = "CLEAR ALL LOCAL MEMORY"
            setOnClickListener {
                AlertDialog.Builder(this@MemoryCenterActivity)
                    .setTitle("Clear local command history?")
                    .setMessage("This permanently deletes all approved command history stored by ULTRON on this device. It does not delete tasks or Android system data.")
                    .setPositiveButton("CLEAR HISTORY") { _, _ ->
                        store.clearHistory()
                        renderHistory()
                    }
                    .setNegativeButton("CANCEL", null)
                    .show()
            }
        }, match())
        content.addView(Button(this).apply {
            text = "CLOSE"
            setOnClickListener { finish() }
        }, match())
        setContentView(ScrollView(this).apply { addView(content) })
        updateStatus()
        renderHistory()
    }

    override fun onResume() {
        super.onResume()
        if (::historyView.isInitialized) {
            updateStatus()
            renderHistory()
        }
    }

    override fun onDestroy() {
        if (::store.isInitialized) store.close()
        super.onDestroy()
    }

    private fun updateStatus() {
        val enabled = LocalMemoryPreferences.isEnabled(this)
        status.text = if (enabled) {
            "Saving is ON. Only approved command categories are stored. Maximum ${LocalMemoryPolicy.MAX_ENTRIES} entries; automatic retention ${LocalMemoryPolicy.RETENTION_DAYS} days."
        } else {
            "Saving is OFF. New commands will not be added to local memory. Existing entries remain until you clear them."
        }
    }

    private fun renderHistory() {
        val entries = store.history()
        historyView.text = if (entries.isEmpty()) {
            "No approved command history saved."
        } else {
            entries.joinToString("\n\n") { entry ->
                val command = runCatching { VoiceCommand.valueOf(entry.command) }.getOrNull()
                    ?.let { it.name.replace('_', ' ') } ?: "UNKNOWN ENTRY"
                val time = DateFormat.format("dd MMM yyyy · HH:mm", entry.createdAt)
                "• $command\n  $time"
            }
        }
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
