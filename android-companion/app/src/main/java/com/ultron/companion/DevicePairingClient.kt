package com.ultron.companion

import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.URL
import javax.net.ssl.HttpsURLConnection

/** One-shot HTTPS registration only. No device session or token is created. */
object DevicePairingClient {
    const val SERVER_HOST = "ultron-ai-5ivx.onrender.com"
    private const val PAIRING_PATH = "/api/devices/pairing/complete"
    private const val MAX_RESPONSE_BYTES = 8192

    data class RegistrationResult(val deviceId: String, val fingerprint: String)

    fun endpointIsPinnedToExpectedHost(value: String): Boolean = runCatching {
        val url = URL(value)
        url.protocol == "https" &&
            url.host.equals(SERVER_HOST, ignoreCase = true) &&
            (url.port == -1 || url.port == 443) &&
            url.path == PAIRING_PATH &&
            url.query == null && url.userInfo == null
    }.getOrDefault(false)

    fun submit(proof: DeviceIdentityStore.PairingProof, deviceName: String): RegistrationResult {
        val url = URL("https://$SERVER_HOST$PAIRING_PATH")
        require(endpointIsPinnedToExpectedHost(url.toString()))
        require(DevicePairingProtocol.isValidUuid(proof.challengeId))
        require(DevicePairingProtocol.isValidChallenge(proof.challenge))
        require(DevicePairingProtocol.isValidUuid(proof.deviceId))
        val payload = JSONObject()
            .put("challengeId", proof.challengeId)
            .put("challenge", proof.challenge)
            .put("deviceId", proof.deviceId)
            .put("publicKeyDer", proof.publicKeyDer)
            .put("signature", proof.signature)
            .put("deviceName", deviceName.take(64))
            .toString().toByteArray(Charsets.UTF_8)
        val connection = (url.openConnection() as HttpsURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 12000
            readTimeout = 12000
            doOutput = true
            useCaches = false
            instanceFollowRedirects = false
            setRequestProperty("Accept", "application/json")
            setRequestProperty("Content-Type", "application/json; charset=utf-8")
            setFixedLengthStreamingMode(payload.size)
        }
        try {
            connection.outputStream.use { it.write(payload) }
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val body = stream?.use { readBounded(it) }.orEmpty()
            if (status != 201) {
                val message = runCatching { JSONObject(body).optString("error") }.getOrNull()
                throw IllegalStateException(message?.takeIf { it.isNotBlank() } ?: "Pairing rejected (HTTP $status).")
            }
            val response = JSONObject(body)
            require(response.optBoolean("paired", false))
            require(!response.optBoolean("apiAccessGranted", true))
            require(!response.optBoolean("externalActionsEnabled", true))
            val returnedId = response.optString("deviceId")
            val fingerprint = response.optString("fingerprint")
            require(returnedId == proof.deviceId && fingerprint.matches(Regex("^[0-9a-f]{64}$")))
            return RegistrationResult(returnedId, fingerprint)
        } finally {
            connection.disconnect()
            payload.fill(0)
        }
    }

    private fun readBounded(input: java.io.InputStream): String {
        val output = ByteArrayOutputStream()
        val buffer = ByteArray(1024)
        while (true) {
            val count = input.read(buffer)
            if (count < 0) break
            require(output.size() + count <= MAX_RESPONSE_BYTES) { "Server response exceeded size limit." }
            output.write(buffer, 0, count)
        }
        return output.toString("UTF-8")
    }
}
