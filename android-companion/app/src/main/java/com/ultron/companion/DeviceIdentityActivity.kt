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
import org.json.JSONObject

/** User-initiated local key creation and pairing-proof preview. Does not make network requests. */
class DeviceIdentityActivity : Activity() {
    private lateinit var identityReport: TextView
    private lateinit var proofReport: TextView
    private lateinit var challengeIdInput: EditText
    private lateinit var challengeInput: EditText
    private var proofJson: String? = null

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
            text = "ANDROID KEYSTORE · P-256 · LOCAL ONLY"
            textSize = 11f
            setTextColor(0xFF9AB8C9.toInt())
            setPadding(0, dp(4), 0, dp(16))
        })
        root.addView(TextView(this).apply {
            text = "Create a non-exportable signing key on this phone. ULTRON stores the private key inside Android Keystore; only its public key is included in a pairing proof. No network request is made on this screen."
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
            setTextColor(0xFFFFFFFF.toInt())
            setHintTextColor(0xFF7893A5.toInt())
        }
        challengeInput = EditText(this).apply {
            hint = "43-character one-time challenge"
            setSingleLine(true)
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
            proofReport.text = "Pairing proof rejected: ${it.message ?: "invalid challenge"}"
        }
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
