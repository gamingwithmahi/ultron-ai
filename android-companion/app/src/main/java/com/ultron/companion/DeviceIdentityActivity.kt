package com.ultron.companion

import android.app.Activity
import android.app.AlertDialog
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.os.Bundle
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import android.os.Handler
import android.os.Looper
import java.util.concurrent.Executors
import org.json.JSONObject

/** User-initiated Android Keystore identity creation and explicit HTTPS public-key registration. */
class DeviceIdentityActivity : Activity() {
    private lateinit var identityReport: TextView
    private lateinit var proofReport: TextView
    private lateinit var challengeIdInput: EditText
    private lateinit var challengeInput: EditText
    private var proofJson: String? = null
    private var currentProof: DeviceIdentityStore.PairingProof? = null
    private var submitting = false
    private val pairingExecutor = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(28), dp(20), dp(28))
            setBackgroundColor(0xFF07111D.toInt())
        }
        root.addView(TextView(this).apply {
            text = "ULTRON DEVICE IDENTITY"
            textSize = 24f
            setTextColor(0xFF67E8F9.toInt())
        })
        root.addView(TextView(this).apply {
            text = "ANDROID KEYSTORE · P-256 · HTTPS PAIRING"
            textSize = 11f
            setTextColor(0xFF9AB8C9.toInt())
            setPadding(0, dp(4), 0, dp(16))
        })
        root.addView(TextView(this).apply {
            text = "Create a non-exportable signing key on this phone, then register its public key with your fixed ULTRON HTTPS server. The private key never leaves Android Keystore. Registration does not grant API access or enable device actions."
            textSize = 13f
            setTextColor(0xFFB8D7E5.toInt())
        })
        identityReport = bodyText("No device identity created yet.")
        root.addView(identityReport, match())
        root.addView(Button(this).apply {
            text = "CREATE / LOAD SECURE DEVICE IDENTITY"
            setOnClickListener { loadIdentity() }
        }, match())

        root.addView(section("PAIRING CHALLENGE"))
        challengeIdInput = EditText(this).apply {
            hint = "Challenge ID (UUID from ULTRON web session)"
            setSingleLine(true)
            isSaveEnabled = false
            setTextColor(0xFFFFFFFF.toInt())
            setHintTextColor(0xFF7893A5.toInt())
        }
        challengeInput = EditText(this).apply {
            hint = "43-character one-time challenge"
            setSingleLine(true)
            isSaveEnabled = false
            setTextColor(0xFFFFFFFF.toInt())
            setHintTextColor(0xFF7893A5.toInt())
        }
        root.addView(challengeIdInput, match())
        root.addView(challengeInput, match())
        root.addView(Button(this).apply {
            text = "GENERATE SIGNED PAIRING PROOF"
            setOnClickListener { generateProof() }
        }, match())
        proofReport = bodyText("No pairing proof generated. Challenge values are not saved.")
        root.addView(proofReport, match())
        root.addView(Button(this).apply {
            text = "REGISTER DEVICE WITH ULTRON (HTTPS)"
            setOnClickListener { confirmAndSubmitPairing() }
        }, match())
        root.addView(Button(this).apply {
            text = "COPY PAIRING PROOF JSON"
            setOnClickListener {
                val value = proofJson
                if (value.isNullOrBlank()) {
                    Toast.makeText(this@DeviceIdentityActivity, "Generate a proof first.", Toast.LENGTH_SHORT).show()
                } else {
                    val clipboard = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                    clipboard.setPrimaryClip(ClipData.newPlainText("ULTRON pairing proof", value))
                    Toast.makeText(this@DeviceIdentityActivity, "Proof copied. Treat it as sensitive and submit only to your trusted ULTRON server.", Toast.LENGTH_LONG).show()
                }
            }
        }, match())
        root.addView(TextView(this).apply {
            text = "SECURITY LIMITS\n• Private key cannot be exported by this app.\n• Proof is bound to the challenge and device UUID.\n• Challenge expires server-side and must be used once.\n• This screen does not authenticate the device or grant API access.\n• Do not share the proof with anyone except your own ULTRON server.\n• Resetting Android or clearing app data may require a new device identity."
            textSize = 12f
            setTextColor(0xFFFFC979.toInt())
            setPadding(0, dp(18), 0, dp(16))
        })
        root.addView(Button(this).apply { text = "CLOSE"; setOnClickListener { finish() } }, match())
        setContentView(ScrollView(this).apply { isFillViewport = true; addView(root) })
    }

    private fun loadIdentity() {
        runCatching { DeviceIdentityStore(this).getOrCreateIdentity() }
            .onSuccess { identity ->
                identityReport.text = "STATUS: KEY READY\nDevice ID: ${identity.deviceId}\nPublic key SHA-256 fingerprint:\n${identity.fingerprintSha256}\n\nPublic key (SPKI DER, base64url):\n${identity.publicKeyDer}\n\nPrivate key: non-exportable Android Keystore entry."
            }
            .onFailure {
                identityReport.text = "Unable to create/load Android Keystore identity: ${it.javaClass.simpleName}"
            }
    }

    private fun generateProof() {
        val id = challengeIdInput.text.toString().trim()
        val challenge = challengeInput.text.toString().trim()
        val result = runCatching { DeviceIdentityStore(this).createPairingProof(id, challenge) }
        result.onSuccess { proof ->
            currentProof = proof
            proofJson = JSONObject()
                .put("challengeId", proof.challengeId)
                .put("challenge", proof.challenge)
                .put("deviceId", proof.deviceId)
                .put("publicKeyDer", proof.publicKeyDer)
                .put("signature", proof.signature)
                .put("deviceName", android.os.Build.MANUFACTURER + " " + android.os.Build.MODEL)
                .toString()
            proofReport.text = "PROOF READY · NOT SUBMITTED\nDevice ID: ${proof.deviceId}\nFingerprint: ${proof.fingerprintSha256}\nSignature: generated with Android Keystore.\n\nCopy the JSON only when you are ready to submit it to your own ULTRON server. The proof is not stored by ULTRON."
        }.onFailure {
            proofJson = null
            currentProof = null
            proofReport.text = "Pairing proof rejected: ${it.message ?: "invalid challenge"}"
        }
    }


    private fun confirmAndSubmitPairing() {
        val proof = currentProof
        if (proof == null || submitting) {
            Toast.makeText(this, "Generate a fresh pairing proof first.", Toast.LENGTH_SHORT).show()
            return
        }
        AlertDialog.Builder(this)
            .setTitle("Register this Android device?")
            .setMessage(
                "Send a one-time signed proof to:\nhttps://${DevicePairingClient.SERVER_HOST}\n\n" +
                    "Device: ${proof.deviceId}\nFingerprint: ${proof.fingerprintSha256}\n\n" +
                    "This registers the public key only. It does NOT grant API access, screen access, or permission to execute actions."
            )
            .setNegativeButton("CANCEL", null)
            .setPositiveButton("REGISTER ONCE") { _, _ -> submitPairing(proof) }
            .show()
    }

    private fun submitPairing(proof: DeviceIdentityStore.PairingProof) {
        submitting = true
        proofReport.text = "CONNECTING TO ULTRON OVER HTTPS…\nNo API token or action permission will be requested."
        pairingExecutor.execute {
            val result = runCatching {
                DevicePairingClient.submit(proof, android.os.Build.MANUFACTURER + " " + android.os.Build.MODEL)
            }
            mainHandler.post {
                submitting = false
                if (isFinishing || isDestroyed) return@post
                result.onSuccess { registered ->
                    currentProof = null
                    proofJson = null
                    challengeIdInput.text.clear()
                    challengeInput.text.clear()
                    proofReport.text =
                        "DEVICE REGISTERED SUCCESSFULLY\nDevice ID: ${registered.deviceId}\n" +
                            "Server fingerprint: ${registered.fingerprint}\n\n" +
                            "STATUS: REGISTERED · NO API SESSION · NO DEVICE ACTIONS ENABLED"
                    Toast.makeText(this, "ULTRON device registered.", Toast.LENGTH_LONG).show()
                }.onFailure { error ->
                    proofReport.text = "REGISTRATION FAILED · ${error.message ?: "Network or server error"}\n" +
                        "Your key remains on this phone. Generate a new challenge and proof before retrying."
                }
            }
        }
    }

    override fun onDestroy() {
        pairingExecutor.shutdownNow()
        super.onDestroy()
    }

    private fun section(value: String) = TextView(this).apply {
        text = value
        textSize = 12f
        setTextColor(0xFF67E8F9.toInt())
        setPadding(0, dp(18), 0, dp(6))
    }

    private fun bodyText(value: String) = TextView(this).apply {
        text = value
        textSize = 13f
        gravity = Gravity.START
        setTextColor(0xFFB8D7E5.toInt())
        setPadding(0, dp(12), 0, dp(12))
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
    private fun match() = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
}
