package com.ultron.companion

import android.Manifest
import android.app.Activity
import android.app.ActivityManager
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.os.StatFs
import android.os.SystemClock
import android.os.Handler
import android.os.Looper
import org.json.JSONObject
import java.net.URL
import java.util.concurrent.Executors
import javax.net.ssl.HttpsURLConnection
import android.provider.Settings
import android.text.TextUtils
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.util.Locale

/**
 * Read-only local device health and permission diagnostics. No identifiers, installed-app
 * inventory, location, contacts or device telemetry upload. A minimal HTTPS health check
 * reports server reachability and latency only.
 */
class DeviceTelemetryActivity : Activity() {
    private lateinit var report: TextView
    private val networkExecutor = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())
    private var refreshGeneration = 0

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(28), dp(20), dp(28))
            setBackgroundColor(0xFF07111D.toInt())
        }
        content.addView(TextView(this).apply {
            text = "ULTRON DEVICE HEALTH"
            textSize = 24f
            setTextColor(0xFF67E8F9.toInt())
        })
        content.addView(TextView(this).apply {
            text = "READ-ONLY · ON-DEVICE · NO EXTRA PERMISSIONS"
            textSize = 11f
            setTextColor(0xFF9AB8C9.toInt())
        })
        report = TextView(this).apply {
            textSize = 14f
            setTextColor(0xFFB8D7E5.toInt())
            setPadding(0, dp(20), 0, dp(20))
            gravity = Gravity.START
        }
        content.addView(report, match())
        content.addView(Button(this).apply {
            text = "REFRESH DEVICE HEALTH & PERMISSIONS"
            setOnClickListener { refreshReport() }
        }, match())
        content.addView(Button(this).apply {
            text = "OPEN APP PERMISSION SETTINGS"
            setOnClickListener {
                startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                    data = android.net.Uri.parse("package:$packageName")
                })
            }
        }, match())
        content.addView(Button(this).apply {
            text = "OPEN ACCESSIBILITY SETTINGS"
            setOnClickListener { startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)) }
        }, match())
        content.addView(Button(this).apply {
            text = "OPEN NOTIFICATION ACCESS SETTINGS"
            setOnClickListener { startActivity(Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS")) }
        }, match())
        content.addView(Button(this).apply {
            text = "CLOSE"
            setOnClickListener { finish() }
        }, match())
        setContentView(ScrollView(this).apply { addView(content) })
        refreshReport()
    }

    override fun onResume() {
        super.onResume()
        if (::report.isInitialized) refreshReport()
    }

    private fun refreshReport() {
        val battery = registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val level = battery?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val scale = battery?.getIntExtra(BatteryManager.EXTRA_SCALE, -1) ?: -1
        val batteryPercent = if (level >= 0 && scale > 0) (level * 100 / scale).coerceIn(0, 100) else null
        val batteryStatus = battery?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
        val charging = batteryStatus == BatteryManager.BATTERY_STATUS_CHARGING ||
            batteryStatus == BatteryManager.BATTERY_STATUS_FULL

        val memory = ActivityManager.MemoryInfo()
        (getSystemService(ACTIVITY_SERVICE) as ActivityManager).getMemoryInfo(memory)
        val stat = StatFs(filesDir.absolutePath)
        val appDataUsed = directoryBytes(filesDir) + directoryBytes(cacheDir)
        val uptime = SystemClock.elapsedRealtime()
        val power = getSystemService(POWER_SERVICE) as PowerManager
        val batteryOptimizationIgnored = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            power.isIgnoringBatteryOptimizations(packageName)
        } else true

        val generation = ++refreshGeneration
        val localReport = buildString {
            appendLine("BATTERY")
            appendLine("Level: ${batteryPercent?.let { "$it%" } ?: "Unavailable"}")
            appendLine("Power: ${if (charging) "Charging / full" else "Not charging"}")
            appendLine()
            appendLine("SYSTEM MEMORY (RAM)")
            appendLine("Available: ${formatBytes(memory.availMem)}")
            appendLine("Total: ${formatBytes(memory.totalMem)}")
            appendLine("Low-memory condition: ${if (memory.lowMemory) "Yes" else "No"}")
            appendLine()
            appendLine("ULTRON APP STORAGE")
            appendLine("App files + cache: ${formatBytes(appDataUsed)}")
            appendLine("Private data volume free: ${formatBytes(stat.availableBytes)}")
            appendLine("Private data volume total: ${formatBytes(stat.totalBytes)}")
            appendLine()
            appendLine("PERMISSION & SERVICE READINESS")
            appendLine("Microphone: ${runtimePermission(Manifest.permission.RECORD_AUDIO)}")
            appendLine("Notifications: ${if (Build.VERSION.SDK_INT >= 33) runtimePermission(Manifest.permission.POST_NOTIFICATIONS) else "Not required by this Android version"}")
            appendLine("Phone call permission: ${runtimePermission(Manifest.permission.CALL_PHONE)}")
            appendLine("Overlay permission: ${if (Settings.canDrawOverlays(this@DeviceTelemetryActivity)) "Granted" else "Not granted"}")
            appendLine("Accessibility service: ${if (isServiceEnabled("com.ultron.companion.ScreenAssistAccessibilityService")) "Enabled" else "Not enabled"}")
            appendLine("Notification listener: ${if (isNotificationListenerEnabled()) "Enabled" else "Not enabled"}")
            appendLine("Battery optimization exemption: ${if (batteryOptimizationIgnored) "Exempt" else "Standard battery optimization"}")
            appendLine("On-device speech recognition: ${if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && android.speech.SpeechRecognizer.isOnDeviceRecognitionAvailable(this@DeviceTelemetryActivity)) "Available" else "Unavailable"}")
            appendLine()
            appendLine("RUNTIME")
            appendLine("Android API: ${Build.VERSION.SDK_INT}")
            appendLine("Device uptime: ${formatDuration(uptime)}")
            appendLine("Last refreshed: ${android.text.format.DateFormat.format("dd MMM yyyy · HH:mm:ss", System.currentTimeMillis())}")
            appendLine()
            append("Privacy: local metrics stay on this screen. Only a credential-free HTTPS health check is sent to ULTRON; no device metrics or identifiers are transmitted.")
        }
        report.text = "$localReport\n\nULTRON SERVER LINK\nChecking HTTPS health endpoint…"
        networkExecutor.execute {
            val result = checkServerHealth()
            mainHandler.post {
                if (!isFinishing && generation == refreshGeneration) {
                    report.text = "$localReport\n\nULTRON SERVER LINK\n$result"
                }
            }
        }
    }

    private fun checkServerHealth(): String {
        val started = SystemClock.elapsedRealtime()
        val connection = try {
            (URL("https://ultron-ai-5ivx.onrender.com/api/health").openConnection() as HttpsURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 6000
                readTimeout = 6000
                useCaches = false
                instanceFollowRedirects = false
                setRequestProperty("Accept", "application/json")
                setRequestProperty("Cache-Control", "no-store")
            }
        } catch (_: Exception) {
            return "Unavailable · could not open secure connection"
        }
        return try {
            val code = connection.responseCode
            val latency = (SystemClock.elapsedRealtime() - started).coerceAtLeast(0)
            val body = (if (code in 200..299) connection.inputStream else connection.errorStream)
                ?.bufferedReader()?.use { it.readText().take(4096) }.orEmpty()
            if (code !in 200..299) return "HTTP $code · ${latency} ms · server or database reports degraded health"
            val json = JSONObject(body)
            val serverStatus = json.optString("status", "unknown")
            val database = json.optString("database", "unknown")
            "HTTP $code · ${latency} ms · ${serverStatus} · database: ${database}"
        } catch (_: java.net.SocketTimeoutException) {
            "Timeout · server did not respond within 6 seconds"
        } catch (_: Exception) {
            "Unavailable · network or server error"
        } finally {
            connection.disconnect()
        }
    }

    override fun onDestroy() {
        refreshGeneration++
        networkExecutor.shutdownNow()
        super.onDestroy()
    }

    private fun runtimePermission(permission: String): String =
        if (checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED) "Granted" else "Not granted"

    private fun isServiceEnabled(className: String): Boolean {
        val enabled = Settings.Secure.getString(contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES).orEmpty()
        return enabled.split(':').any { it.equals("$packageName/$className", ignoreCase = true) }
    }

    private fun isNotificationListenerEnabled(): Boolean {
        val enabled = Settings.Secure.getString(contentResolver, "enabled_notification_listeners").orEmpty()
        return enabled.split(':').any { it.contains(packageName, ignoreCase = true) }
    }

    private fun directoryBytes(directory: java.io.File): Long =
        runCatching { directory.walkTopDown().filter { it.isFile }.sumOf { it.length() } }.getOrDefault(0L)

    private fun formatBytes(value: Long): String {
        if (value < 0L) return "Unavailable"
        val units = arrayOf("B", "KB", "MB", "GB", "TB")
        var amount = value.toDouble()
        var index = 0
        while (amount >= 1024.0 && index < units.lastIndex) { amount /= 1024.0; index++ }
        return String.format(Locale.US, "%.1f %s", amount, units[index])
    }

    private fun formatDuration(milliseconds: Long): String {
        val seconds = milliseconds / 1000
        val days = seconds / 86400
        val hours = (seconds % 86400) / 3600
        val minutes = (seconds % 3600) / 60
        return if (days > 0) "${days}d ${hours}h ${minutes}m" else "${hours}h ${minutes}m"
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()
    private fun match() = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
}
