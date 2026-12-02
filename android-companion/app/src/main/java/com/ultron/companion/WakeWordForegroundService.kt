package com.ultron.companion

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import java.util.Locale

/**
 * Explicitly started, visible foreground microphone session.
 * On-device speech only; phrase detection never performs an external action.
 */
class WakeWordForegroundService : Service() {
    private val handler = Handler(Looper.getMainLooper())
    private var recognizer: SpeechRecognizer? = null
    private var active = false
    private var retryAttempt = 0

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> stopSession()
            ACTION_START -> startSession()
        }
        return START_NOT_STICKY
    }

    private fun startSession() {
        if (active) return
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
            !SpeechRecognizer.isOnDeviceRecognitionAvailable(this)) {
            stopSelf()
            return
        }
        val manager = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= 26) {
            manager.createNotificationChannel(NotificationChannel(
                CHANNEL_ID, "ULTRON Wake Word", NotificationManager.IMPORTANCE_LOW
            ).apply { description = "Visible status for the user-started wake-word microphone session" })
        }
        active = true
        val notification = buildNotification("Listening for “Hey ULTRON” on this device")
        if (Build.VERSION.SDK_INT >= 29) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
        startRecognition()
    }

    private fun startRecognition() {
        if (!active) return
        // createOnDeviceSpeechRecognizer is API 31+. Keep minSdk 29 without
        // silently falling back to a network-capable recognizer on older devices.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
            !SpeechRecognizer.isOnDeviceRecognitionAvailable(this)) {
            stopForUnavailableOnDeviceRecognition()
            return
        }
        try {
            recognizer?.destroy()
            recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(this).also { speech ->
                speech.setRecognitionListener(object : RecognitionListener {
                    override fun onReadyForSpeech(params: Bundle?) = Unit
                    override fun onBeginningOfSpeech() = Unit
                    override fun onRmsChanged(rmsdB: Float) = Unit
                    override fun onBufferReceived(buffer: ByteArray?) = Unit
                    override fun onEndOfSpeech() = Unit
                    override fun onEvent(eventType: Int, params: Bundle?) = Unit
                    override fun onPartialResults(partialResults: Bundle?) = Unit

                    override fun onResults(results: Bundle?) {
                        val heard = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                            ?.any { WakeWordPolicy.matches(it) } == true
                        if (heard) {
                            onWakePhraseDetected()
                        } else {
                            retryAttempt = 0 // A completed recognition cycle resets consecutive error backoff.
                            scheduleNextListeningCycle()
                        }
                    }

                    override fun onError(error: Int) {
                        if (active) scheduleNextListeningCycle()
                    }
                })
            }
            val request = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.US.toLanguageTag())
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
                putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
            }
            recognizer?.startListening(request)
        } catch (_: Exception) {
            scheduleNextListeningCycle()
        }
    }

    private fun scheduleNextListeningCycle() {
        if (!active) return
        retryAttempt += 1
        if (!WakeWordRetryPolicy.shouldRetry(retryAttempt)) {
            stopAfterRepeatedErrors()
            return
        }
        val delay = WakeWordRetryPolicy.delayMillis(retryAttempt)
        handler.removeCallbacksAndMessages(null)
        handler.postDelayed({ if (active) startRecognition() }, delay)
    }

    private fun stopForUnavailableOnDeviceRecognition() {
        active = false
        handler.removeCallbacksAndMessages(null)
        recognizer?.destroy()
        recognizer = null
        stopForeground(STOP_FOREGROUND_REMOVE)
        (getSystemService(NOTIFICATION_SERVICE) as NotificationManager)
            .notify(NOTIFICATION_ID, buildNotification("On-device wake recognition is unavailable on this device."))
        stopSelf()
    }

    private fun stopAfterRepeatedErrors() {
        active = false
        retryAttempt = 0
        handler.removeCallbacksAndMessages(null)
        recognizer?.cancel()
        recognizer?.destroy()
        recognizer = null
        stopForeground(STOP_FOREGROUND_REMOVE)
        (getSystemService(NOTIFICATION_SERVICE) as NotificationManager)
            .notify(NOTIFICATION_ID, buildNotification("Wake listening stopped after repeated recognition errors. Tap ULTRON to restart."))
        stopSelf()
    }

    private fun onWakePhraseDetected() {
        if (!active) return
        active = false
        handler.removeCallbacksAndMessages(null)
        recognizer?.destroy()
        recognizer = null
        stopForeground(STOP_FOREGROUND_REMOVE)
        val manager = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        manager.notify(NOTIFICATION_ID, buildNotification("Wake phrase detected. Tap to start a visible voice session.", startVoiceSession = true).apply {
            flags = Notification.FLAG_AUTO_CANCEL
        })
        stopSelf()
    }

    private fun stopSession() {
        active = false
        handler.removeCallbacksAndMessages(null)
        recognizer?.cancel()
        recognizer?.destroy()
        recognizer = null
        stopForeground(STOP_FOREGROUND_REMOVE)
        (getSystemService(NOTIFICATION_SERVICE) as NotificationManager).cancel(NOTIFICATION_ID)
        stopSelf()
    }

    private fun buildNotification(message: String, startVoiceSession: Boolean = false): Notification {
        val openIntent = Intent(this, VoiceSessionActivity::class.java).apply {
            if (startVoiceSession) putExtra(VoiceSessionActivity.EXTRA_START_LISTENING, true)
        }
        val open = PendingIntent.getActivity(
            this, 1, openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val stop = PendingIntent.getService(
            this, 2, Intent(this, WakeWordForegroundService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return if (Build.VERSION.SDK_INT >= 26) {
            Notification.Builder(this, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_btn_speak_now)
                .setContentTitle("ULTRON Wake Word")
                .setContentText(message)
                .setContentIntent(open)
                .setOngoing(active)
                .addAction(Notification.Action.Builder(null, "STOP", stop).build())
                .build()
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
                .setSmallIcon(android.R.drawable.ic_btn_speak_now)
                .setContentTitle("ULTRON Wake Word")
                .setContentText(message)
                .setContentIntent(open)
                .setOngoing(active)
                .build()
        }
    }

    override fun onDestroy() {
        active = false
        handler.removeCallbacksAndMessages(null)
        recognizer?.cancel()
        recognizer?.destroy()
        recognizer = null
        super.onDestroy()
    }

    companion object {
        const val ACTION_START = "com.ultron.companion.WAKE_START"
        const val ACTION_STOP = "com.ultron.companion.WAKE_STOP"
        private const val CHANNEL_ID = "ultron_wake_word"
        private const val NOTIFICATION_ID = 7310
        }
}

object WakeWordRetryPolicy {
    const val MAX_ATTEMPTS = 5
    private const val BASE_DELAY_MS = 650L
    private const val MAX_DELAY_MS = 8_000L

    fun shouldRetry(attempt: Int): Boolean = attempt in 1..MAX_ATTEMPTS

    fun delayMillis(attempt: Int): Long {
        if (attempt <= 0) return BASE_DELAY_MS
        val multiplier = 1L shl (attempt - 1).coerceAtMost(10)
        return (BASE_DELAY_MS * multiplier).coerceAtMost(MAX_DELAY_MS)
    }
}

object WakeWordPolicy {
    fun matches(phrase: String): Boolean {
        val normalized = phrase.lowercase(Locale.ROOT)
            .replace(Regex("[^a-z0-9 ]"), " ")
            .trim()
            .replace(Regex("\\s+"), " ")
        return normalized == "hey ultron" || normalized == "hello ultron"
    }
}
