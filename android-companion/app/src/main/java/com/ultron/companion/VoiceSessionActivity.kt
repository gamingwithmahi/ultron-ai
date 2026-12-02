package com.ultron.companion

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.net.Uri
import android.util.Base64
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.util.Locale
import org.json.JSONObject

/**
 * Visible, user-started voice session. Recognition is restricted to Android's on-device
 * recognizer; this Activity never falls back to a network recognizer.
 */
class VoiceSessionActivity : Activity(), TextToSpeech.OnInitListener {
    private lateinit var status: TextView
    private lateinit var transcript: TextView
    private lateinit var result: TextView
    private lateinit var listenButton: Button
    private lateinit var languageButton: Button
    private lateinit var voiceButton: Button
    private var selectedVoiceName: String? = null
    private var recognizer: SpeechRecognizer? = null
    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private var listening = false
    private var recognizedCommand: VoiceCommand = VoiceCommand.UNKNOWN
    private var recognizedTranscript: String = ""
    private lateinit var geminiDraftButton: Button
    private var recognizedTask: TaskVoiceIntent? = null
    private lateinit var executeButton: Button
    private var selectedLanguage = LANG_BENGALI

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        selectedLanguage = savedInstanceState?.getString(STATE_LANGUAGE) ?: LANG_BENGALI
        selectedVoiceName = getSharedPreferences(VOICE_PREFS, MODE_PRIVATE).getString(VOICE_PREF_NAME, null)
        tts = TextToSpeech(this, this)
        render()
        updateAvailability()
        if (intent.getBooleanExtra(EXTRA_START_LISTENING, false)) {
            intent.removeExtra(EXTRA_START_LISTENING)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                SpeechRecognizer.isOnDeviceRecognitionAvailable(this)) {
                startVoiceSession()
            }
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        outState.putString(STATE_LANGUAGE, selectedLanguage)
        super.onSaveInstanceState(outState)
    }

    private fun render() {
        status = TextView(this).apply {
            textSize = 13f
            setTextColor(0xFFB8D7E5.toInt())
            text = "Checking offline speech support…"
        }
        transcript = TextView(this).apply {
            textSize = 18f
            setTextColor(0xFFFFFFFF.toInt())
            text = "Your recognized speech will appear here."
            setPadding(0, dp(16), 0, dp(16))
        }
        result = TextView(this).apply {
            textSize = 14f
            setTextColor(0xFF67E8F9.toInt())
            text = "No command processed."
            setPadding(0, dp(12), 0, dp(12))
        }
        languageButton = Button(this).apply {
            setOnClickListener {
                selectedLanguage = if (selectedLanguage == LANG_BENGALI) LANG_ENGLISH else LANG_BENGALI
                selectedVoiceName = null
                updateLanguageLabel()
                updateVoiceLabel()
            }
        }
        voiceButton = Button(this).apply {
            text = "SELECT INSTALLED OFFLINE VOICE"
            setOnClickListener { showLocalVoiceChoices() }
        }
        listenButton = Button(this).apply {
            text = "START LISTENING"
            setOnClickListener { startVoiceSession() }
        }
        geminiDraftButton = Button(this).apply {
            text = "REVIEW TRANSCRIPT IN GEMINI CHAT"
            isEnabled = false
            setOnClickListener { confirmGeminiDraft() }
        }
        executeButton = Button(this).apply {
            text = "EXECUTE RECOGNIZED COMMAND"
            isEnabled = false
            setOnClickListener {
                if (recognizedCommand != VoiceCommand.UNKNOWN) {
                    val task = recognizedTask
                    val payload = task?.let { TaskVoiceIntentPolicy.approvalPayload(it.title, it.dueAt) }.orEmpty()
                    val approvalToken = CommandApprovalGate.issue(recognizedCommand, payload)
                    startActivity(Intent(this@VoiceSessionActivity, MainActivity::class.java).apply {
                        putExtra(MainActivity.EXTRA_ASSISTANT_COMMAND, recognizedCommand.name)
                        putExtra(MainActivity.EXTRA_COMMAND_APPROVAL_TOKEN, approvalToken)
                        task?.let {
                            putExtra(MainActivity.EXTRA_TASK_TITLE, it.title)
                            putExtra(MainActivity.EXTRA_TASK_DUE_AT, it.dueAt ?: 0L)
                        }
                    })
                    status.text = "Command sent to ULTRON. You approved this navigation action."
                    isEnabled = false
                }
            }
        }
        updateLanguageLabel()
        updateVoiceLabel()

        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(dp(20), dp(28), dp(20), dp(28))
            setBackgroundColor(0xFF07111D.toInt())
            addView(TextView(this@VoiceSessionActivity).apply {
                text = "ULTRON VOICE"
                textSize = 28f
                setTextColor(0xFF67E8F9.toInt())
                gravity = Gravity.CENTER
            }, match())
            addView(TextView(this@VoiceSessionActivity).apply {
                text = "ON-DEVICE PUSH-TO-TALK"
                textSize = 11f
                setTextColor(0xFF9AB8C9.toInt())
                gravity = Gravity.CENTER
                setPadding(0, dp(4), 0, dp(20))
            }, match())
            addView(status, match())
            addView(languageButton, match())
            addView(voiceButton, match())
            addView(listenButton, match())
            addView(transcript, match())
            addView(result, match())
            addView(geminiDraftButton, match())
            addView(executeButton, match())
            addView(Button(this@VoiceSessionActivity).apply {
                text = "SPEAK RESPONSE"
                setOnClickListener { speakLocalResponse() }
            }, match())
            addView(Button(this@VoiceSessionActivity).apply {
                text = "STOP / CLOSE"
                setOnClickListener {
                    stopRecognition()
                    finish()
                }
            }, match())
            addView(TextView(this@VoiceSessionActivity).apply {
                text = "Privacy: microphone is used only after you tap Start Listening. This screen uses on-device recognition only. No audio is uploaded by ULTRON."
                textSize = 12f
                setTextColor(0xFF9AB8C9.toInt())
                setPadding(0, dp(18), 0, 0)
            }, match())
        }
        setContentView(ScrollView(this).apply { addView(content) })
    }

    private fun updateLanguageLabel() {
        languageButton.text = if (selectedLanguage == LANG_BENGALI) {
            "LANGUAGE: বাংলা"
        } else {
            "LANGUAGE: ENGLISH"
        }
    }

    private fun updateVoiceLabel() {
        val selected = selectedVoiceName?.takeIf { name ->
            tts?.voices?.any { it.name == name && !it.isNetworkConnectionRequired && it.locale.language == selectedLanguage } == true
        }
        voiceButton.text = if (selected == null) {
            "VOICE: AUTOMATIC · ${selectedLanguage.uppercase(Locale.ROOT)}"
        } else {
            "VOICE: ${selected}"
        }
    }

    private fun showLocalVoiceChoices() {
        val engine = tts
        if (!ttsReady || engine == null) {
            status.text = "Text-to-Speech is still initializing."
            return
        }
        val choices = engine.voices.orEmpty()
            .filter { !it.isNetworkConnectionRequired && it.locale.language == selectedLanguage }
            .sortedBy { it.name.lowercase(Locale.ROOT) }
        if (choices.isEmpty()) {
            status.text = "No installed offline voice is available for this language. Check Android Text-to-Speech settings."
            return
        }
        val labels = choices.map { it.name }.toTypedArray()
        AlertDialog.Builder(this)
            .setTitle("Choose installed offline voice")
            .setMessage("Only offline voices for the selected language are shown. Male/female variants appear only if your Android TTS provider exposes them.")
            .setItems(labels) { _, which ->
                selectedVoiceName = choices[which].name
                getSharedPreferences(VOICE_PREFS, MODE_PRIVATE).edit()
                    .putString(VOICE_PREF_NAME, selectedVoiceName).apply()
                updateVoiceLabel()
                status.text = "Selected offline voice: ${selectedVoiceName}"
            }
            .setNegativeButton("CANCEL", null)
            .show()
    }

    private fun updateAvailability() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            status.text = "Offline speech recognition requires Android 12 or newer. No network recognizer will be used."
            listenButton.isEnabled = false
            return
        }
        if (!SpeechRecognizer.isOnDeviceRecognitionAvailable(this)) {
            status.text = "No on-device speech recognition service is available. Install an offline-capable speech service or try another device. ULTRON will not use cloud fallback."
            listenButton.isEnabled = false
            return
        }
        status.text = "Offline speech recognition is available. Tap Start Listening when ready."
        listenButton.isEnabled = true
    }

    private fun startVoiceSession() {
        if (listening) return
        recognizedCommand = VoiceCommand.UNKNOWN
        recognizedTask = null
        recognizedTranscript = ""
        geminiDraftButton.isEnabled = false
        executeButton.isEnabled = false
        result.text = "No action has been executed."
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
            !SpeechRecognizer.isOnDeviceRecognitionAvailable(this)
        ) {
            updateAvailability()
            return
        }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQUEST_MICROPHONE)
            return
        }
        try {
            recognizer?.destroy()
            recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(this).also { service ->
                service.setRecognitionListener(object : RecognitionListener {
                    override fun onReadyForSpeech(params: Bundle?) {
                        status.text = "Listening on this device…"
                    }
                    override fun onBeginningOfSpeech() {
                        status.text = "Hearing speech…"
                    }
                    override fun onRmsChanged(rmsdB: Float) = Unit
                    override fun onBufferReceived(buffer: ByteArray?) = Unit
                    override fun onEndOfSpeech() {
                        listening = false
                        listenButton.text = "START LISTENING"
                        status.text = "Processing speech on this device…"
                    }
                    override fun onError(error: Int) {
                        listening = false
                        recognizedCommand = VoiceCommand.UNKNOWN
                        executeButton.isEnabled = false
                        listenButton.text = "START LISTENING"
                        status.text = recognitionError(error)
                    }
                    override fun onResults(results: Bundle?) {
                        listening = false
                        listenButton.text = "START LISTENING"
                        val spoken = results
                            ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                            ?.firstOrNull()
                            .orEmpty()
                        showRecognizedCommand(spoken)
                    }
                    override fun onPartialResults(partialResults: Bundle?) {
                        val partial = partialResults
                            ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                            ?.firstOrNull()
                        if (!partial.isNullOrBlank()) transcript.text = partial
                    }
                    override fun onEvent(eventType: Int, params: Bundle?) = Unit
                })
            }
            val locale = if (selectedLanguage == LANG_BENGALI) Locale("bn", "BD") else Locale.US
            val request = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, locale.toLanguageTag())
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
            }
            listening = true
            listenButton.text = "LISTENING…"
            transcript.text = "Waiting for speech…"
            result.text = "No action has been executed."
            recognizer?.startListening(request)
        } catch (_: SecurityException) {
            listening = false
            listenButton.text = "START LISTENING"
            status.text = "Microphone permission was denied. No audio was processed."
        } catch (_: Exception) {
            listening = false
            listenButton.text = "START LISTENING"
            status.text = "Could not start the offline speech service on this device."
        }
    }

    private fun showRecognizedCommand(spoken: String) {
        recognizedTranscript = spoken.trim().take(MAX_TRANSCRIPT_CHARS)
        transcript.text = if (spoken.isBlank()) "No speech was recognized." else recognizedTranscript
        geminiDraftButton.isEnabled = recognizedTranscript.isNotBlank()
        val task = TaskVoiceIntentPolicy.parse(spoken)
        val command = if (task != null) VoiceCommand.CREATE_TASK else VoiceCommandPolicy.classify(spoken)
        recognizedTask = task
        recognizedCommand = command
        executeButton.isEnabled = command != VoiceCommand.UNKNOWN
        result.text = when (command) {
            VoiceCommand.CREATE_TASK -> {
                val dueText = task?.dueAt?.let {
                    android.text.format.DateFormat.format("EEE, dd MMM yyyy · HH:mm", it).toString()
                }
                if (selectedLanguage == LANG_BENGALI) {
                    "কাজ: ${task?.title}\\n" + (dueText?.let { "রিমাইন্ডার: $it" } ?: "রিমাইন্ডার নির্ধারিত নেই।") +
                        "\\nপর্যালোচনা করতে Execute চাপুন। Save না করা পর্যন্ত কাজটি তৈরি হবে না।"
                } else {
                    "Task preview: ${task?.title}\\n" + (dueText?.let { "Reminder: $it" } ?: "No reminder selected.") +
                        "\\nTap Execute to review. The task is not saved yet."
                }
            }
            VoiceCommand.SHOW_TASKS -> "Recognized: SHOW TASKS. Tap Execute to open the local task manager."
            VoiceCommand.OPEN_DEVICE_SETTINGS -> "Recognized: OPEN DEVICE SETTINGS. Tap Execute to open Android system settings."
            VoiceCommand.SHOW_PRIVACY -> "Recognized: SHOW PRIVACY. Tap Execute to review ULTRON privacy information."
            VoiceCommand.HELP -> "Recognized: HELP. Tap Execute to view supported commands."
            VoiceCommand.UNKNOWN -> "Unknown command. ULTRON did not execute anything."
        }
        status.text = if (command == VoiceCommand.UNKNOWN) "Recognition finished. No action is available." else "Recognition finished. Review the result, then tap Execute if you want."
    }

    private fun confirmGeminiDraft() {
        val text = recognizedTranscript.trim()
        if (!VoiceHandoffPolicy.isValidTranscript(text)) {
            status.text = "No valid recognized transcript is available to share."
            return
        }
        AlertDialog.Builder(this)
            .setTitle("Review transcript in ULTRON Gemini Chat?")
            .setMessage("Your recognized transcript will be placed into the ULTRON web chat draft. It is not sent automatically. Privacy Settings must have Voice Input & Output enabled. Review the draft and press Send in the web app only if you choose.")
            .setPositiveButton("OPEN GEMINI CHAT") { _, _ -> openGeminiDraft(text) }
            .setNegativeButton("CANCEL", null)
            .show()
    }

    private fun openGeminiDraft(text: String) {
        if (!VoiceHandoffPolicy.isSupportedLanguage(selectedLanguage) ||
            !VoiceHandoffPolicy.isValidTranscript(text)
        ) {
            status.text = "Transcript validation failed. Nothing was shared."
            return
        }
        val payload = JSONObject()
            .put("version", 1)
            .put("language", selectedLanguage)
            .put("capturedAt", System.currentTimeMillis())
            .put("transcript", text)
            .toString()
        val encoded = Base64.encodeToString(
            payload.toByteArray(Charsets.UTF_8),
            Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP
        )
        if (encoded.length > MAX_ENCODED_TRANSCRIPT_CHARS) {
            status.text = "Transcript is too large to share safely."
            return
        }
        val target = Uri.parse("https://ultron-ai-5ivx.onrender.com/admin#voice-draft=$encoded")
        try {
            startActivity(Intent(Intent.ACTION_VIEW, target))
            status.text = "Transcript opened as a draft. ULTRON will not send it until you review and press Send in the web chat."
        } catch (_: ActivityNotFoundException) {
            status.text = "No browser is available. Your transcript remains on this device."
        }
    }

    private fun speakLocalResponse() {
        val engine = tts
        if (!ttsReady || engine == null) {
            status.text = "Text-to-Speech engine is not ready."
            return
        }
        if (recognizedCommand == VoiceCommand.UNKNOWN) {
            status.text = "Recognize a supported command before requesting a spoken response."
            return
        }
        val locale = if (selectedLanguage == LANG_BENGALI) Locale("bn", "BD") else Locale.US
        val localVoices = engine.voices
            ?.filterNot { it.isNetworkConnectionRequired }
            ?.filter { it.locale.language == locale.language }
            .orEmpty()
        val localVoice = localVoices.firstOrNull { it.name == selectedVoiceName } ?: localVoices.firstOrNull()
        if (localVoice == null) {
            status.text = if (selectedLanguage == LANG_BENGALI) {
                "No offline Bengali voice is installed. ULTRON will not switch to a network voice."
            } else {
                "No offline English voice is installed. Install a local voice in Android Text-to-Speech settings."
            }
            return
        }
        engine.voice = localVoice
        val message = VoiceResponsePolicy.response(recognizedCommand, selectedLanguage)
        val resultCode = engine.speak(message, TextToSpeech.QUEUE_FLUSH, null, "ultron-command-response")
        status.text = if (resultCode == TextToSpeech.SUCCESS) {
            "Speaking the recognized result using an installed offline voice."
        } else {
            "The local speech engine could not start playback."
        }
    }

    override fun onInit(statusCode: Int) {
        ttsReady = statusCode == TextToSpeech.SUCCESS
        if (!ttsReady && ::status.isInitialized) status.text = "Text-to-Speech is unavailable on this device."
        if (ttsReady && ::voiceButton.isInitialized) updateVoiceLabel()
    }

    private fun stopRecognition() {
        try {
            recognizer?.stopListening()
            recognizer?.cancel()
            recognizer?.destroy()
        } catch (_: Exception) {
            // Release is best-effort during lifecycle shutdown.
        }
        recognizer = null
        listening = false
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQUEST_MICROPHONE) {
            if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) {
                startVoiceSession()
            } else {
                status.text = "Microphone permission denied. Voice session remains off."
            }
        }
    }

    override fun onStop() {
        stopRecognition()
        recognizedCommand = VoiceCommand.UNKNOWN
        if (::executeButton.isInitialized) executeButton.isEnabled = false
        super.onStop()
    }

    override fun onDestroy() {
        stopRecognition()
        tts?.stop()
        tts?.shutdown()
        tts = null
        super.onDestroy()
    }

    private fun recognitionError(error: Int): String = when (error) {
        SpeechRecognizer.ERROR_AUDIO -> "Microphone audio error. Try again."
        SpeechRecognizer.ERROR_CLIENT -> "Speech session stopped."
        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Microphone permission is required."
        SpeechRecognizer.ERROR_NETWORK,
        SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "Offline recognizer reported a service error. No cloud fallback was attempted."
        SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED -> "This offline speech service does not support the selected language."
        SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE -> "The selected offline language model is not installed or ready on this device."
        SpeechRecognizer.ERROR_SERVER,
        SpeechRecognizer.ERROR_SERVER_DISCONNECTED -> "The Android speech recognition service failed or disconnected. Check the selected system speech provider."
        SpeechRecognizer.ERROR_NO_MATCH -> "No speech match found. Try again."
        SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "Speech service is busy. Try again in a moment."
        SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "No speech detected. Tap Start Listening to retry."
        else -> "Speech recognition failed (code $error)."
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()
    private fun match() = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.WRAP_CONTENT
    )

    companion object {
        const val EXTRA_START_LISTENING = "com.ultron.companion.EXTRA_START_LISTENING"
        private const val REQUEST_MICROPHONE = 810
        private const val STATE_LANGUAGE = "voice_language"
        private const val VOICE_PREFS = "ultron_voice_preferences"
        private const val VOICE_PREF_NAME = "selected_offline_voice"
        private const val MAX_TRANSCRIPT_CHARS = VoiceHandoffPolicy.MAX_TRANSCRIPT_CHARS
        private const val MAX_ENCODED_TRANSCRIPT_CHARS = 5000
        private const val LANG_BENGALI = "bn"
        private const val LANG_ENGLISH = "en"
    }
}
