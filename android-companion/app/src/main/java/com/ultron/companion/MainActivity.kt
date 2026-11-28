package com.ultron.companion

import android.Manifest
import android.app.Activity
import android.app.role.RoleManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.telecom.TelecomManager
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView

class MainActivity : Activity() {
    private lateinit var status: TextView
    private lateinit var number: EditText
    private var pendingCallNumber: String? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        pendingCallNumber = savedInstanceState?.getString(STATE_PENDING_CALL)
        render()
        handleDialIntent(intent)
        requestNotificationPermissionIfNeeded()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        outState.putString(STATE_PENDING_CALL, pendingCallNumber)
        super.onSaveInstanceState(outState)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleDialIntent(intent)
    }

    private fun render() {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(28, 36, 28, 36)
            setBackgroundColor(0xFF07111D.toInt())
        }
        root.addView(label("ULTRON", 30f, 0xFF67E8F9.toInt()))
        root.addView(label("ANDROID COMPANION  •  CALL CONTROL", 12f))
        status = label("", 14f, 0xFF9AD9E8.toInt()).apply { setPadding(0, 22, 0, 22) }
        root.addView(status)
        root.addView(Button(this).apply {
            text = "SET AS DEFAULT PHONE APP"
            setOnClickListener { requestDialerRole() }
        }, match())
        number = EditText(this).apply {
            hint = "Phone number"
            setSingleLine(true)
            inputType = android.text.InputType.TYPE_CLASS_PHONE
            setTextColor(0xFFFFFFFF.toInt())
            setHintTextColor(0xFF7893A5.toInt())
        }
        root.addView(number, match())
        val keypadRows = listOf(listOf("1", "2", "3"), listOf("4", "5", "6"), listOf("7", "8", "9"), listOf("*", "0", "#"))
        keypadRows.forEach { keys ->
            val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
            keys.forEach { key ->
                row.addView(Button(this).apply {
                    text = key
                    setOnClickListener { number.append(key) }
                }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
            }
            root.addView(row, match())
        }
        root.addView(Button(this).apply {
            text = "⌫ BACKSPACE"
            setOnClickListener {
                val current = number.text
                if (current.isNotEmpty()) current.delete(current.length - 1, current.length)
            }
        }, match())
        root.addView(Button(this).apply {
            text = "PLACE CALL"
            setOnClickListener { placeCall(number.text.toString()) }
        }, match())
        root.addView(Button(this).apply {
            text = "CHECK CALL PERMISSIONS"
            setOnClickListener { requestCallPermission() }
        }, match())
        root.addView(label("Calls are never auto-answered. Emergency calls are handled by Android/system telephony.", 12f, 0xFF8FA9B8.toInt()).apply {
            setPadding(0, 24, 0, 0)
        })
        setContentView(root)
        refreshStatus()
    }

    private fun label(value: String, size: Float, color: Int = 0xFFE8F7FF.toInt()) =
        TextView(this).apply { text = value; textSize = size; setTextColor(color); gravity = Gravity.CENTER }

    private fun match() = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { topMargin = 12 }

    private fun requestDialerRole() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val roles = getSystemService(RoleManager::class.java)
            if (!roles.isRoleHeld(RoleManager.ROLE_DIALER)) {
                startActivityForResult(roles.createRequestRoleIntent(RoleManager.ROLE_DIALER), REQUEST_DIALER_ROLE)
            } else refreshStatus()
        }
    }

    @Deprecated("Android role selection callback")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQUEST_DIALER_ROLE) refreshStatus()
    }

    private fun refreshStatus() {
        val isDefault = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
            getSystemService(RoleManager::class.java).isRoleHeld(RoleManager.ROLE_DIALER)
        status.text = if (isDefault) "PHONE ROLE: ACTIVE" else "PHONE ROLE: NOT ENABLED — choose ULTRON as default phone app"
    }

    private fun requestCallPermission() {
        if (checkSelfPermission(Manifest.permission.CALL_PHONE) == PackageManager.PERMISSION_GRANTED) {
            status.text = "CALL_PHONE permission is already granted."
        } else {
            requestPermissions(arrayOf(Manifest.permission.CALL_PHONE), REQUEST_CALL_PERMISSION)
        }
    }

    @Deprecated("Permission callback for the platform Activity API")
    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQUEST_CALL_PERMISSION) {
            val requestedNumber = pendingCallNumber
            pendingCallNumber = null
            if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED && !requestedNumber.isNullOrBlank()) {
                placeCall(requestedNumber)
            } else if (!requestedNumber.isNullOrBlank()) {
                status.text = "Call permission denied. No call was placed."
            } else if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) {
                status.text = "CALL_PHONE permission granted."
            }
        }
    }

    private fun placeCall(raw: String) {
        val value = raw.trim()
        if (value.isBlank()) { number.error = "Enter a phone number"; return }
        if (value.length > MAX_NUMBER_LENGTH || !PHONE_NUMBER_PATTERN.matches(value)) {
            number.error = "Use a valid phone number (digits and + * # only)"
            return
        }
        if (checkSelfPermission(Manifest.permission.CALL_PHONE) != PackageManager.PERMISSION_GRANTED) {
            pendingCallNumber = value
            requestCallPermission()
            return
        }
        try {
            val telecom = getSystemService(Context.TELECOM_SERVICE) as TelecomManager
            telecom.placeCall(Uri.fromParts("tel", value, null), Bundle())
        } catch (_: SecurityException) {
            status.text = "Call permission denied. Use the system dialer or grant permission."
        } catch (_: Exception) {
            status.text = "Could not start call. Check SIM and phone service."
        }
    }

    private fun handleDialIntent(intent: Intent?) {
        if (intent?.action == Intent.ACTION_DIAL) {
            val dialString = intent.data?.schemeSpecificPart.orEmpty()
            if (dialString.length <= MAX_NUMBER_LENGTH && PHONE_NUMBER_PATTERN.matches(dialString)) {
                number.setText(dialString)
            }
        }
    }

    private fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQUEST_NOTIFICATIONS)
        }
    }

    companion object {
        private const val REQUEST_DIALER_ROLE = 700
        private const val REQUEST_CALL_PERMISSION = 701
        private const val REQUEST_NOTIFICATIONS = 702
        private const val STATE_PENDING_CALL = "pending_call_number"
        private const val MAX_NUMBER_LENGTH = 40
        private val PHONE_NUMBER_PATTERN = Regex("[+0-9*#().,; -]+")
    }
}
