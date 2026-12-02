package com.ultron.companion

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.MessageDigest
import java.security.PrivateKey
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.util.UUID

/** Non-exportable P-256 signing identity held by Android Keystore. */
class DeviceIdentityStore(context: Context) {
    private val appContext = context.applicationContext
    private val preferences = appContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    data class IdentitySummary(
        val deviceId: String,
        val publicKeyDer: String,
        val fingerprintSha256: String
    )

    data class PairingProof(
        val challengeId: String,
        val challenge: String,
        val deviceId: String,
        val publicKeyDer: String,
        val signature: String,
        val fingerprintSha256: String
    )

    @Synchronized
    fun getOrCreateIdentity(): IdentitySummary {
        val keyStore = loadKeyStore()
        if (!keyStore.containsAlias(KEY_ALIAS)) {
            val generator = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, ANDROID_KEYSTORE)
            val spec = KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_SIGN or KeyProperties.PURPOSE_VERIFY
            )
                .setAlgorithmParameterSpec(ECGenParameterSpec(CURVE))
                .setDigests(KeyProperties.DIGEST_SHA256)
                .setUserAuthenticationRequired(false)
                .build()
            generator.initialize(spec)
            generator.generateKeyPair()
        }

        val certificate = keyStore.getCertificate(KEY_ALIAS)
            ?: throw IllegalStateException("Android Keystore public certificate is unavailable.")
        val publicKeyDer = certificate.publicKey.encoded
            ?: throw IllegalStateException("Android Keystore public key encoding is unavailable.")
        val deviceId = preferences.getString(KEY_DEVICE_ID, null) ?: UUID.randomUUID().toString()
        if (!preferences.edit().putString(KEY_DEVICE_ID, deviceId).commit()) {
            throw IllegalStateException("Unable to save the local device identity.")
        }
        return IdentitySummary(
            deviceId = deviceId,
            publicKeyDer = Base64.encodeToString(publicKeyDer, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP),
            fingerprintSha256 = sha256Hex(publicKeyDer)
        )
    }

    @Synchronized
    fun createPairingProof(challengeId: String, challenge: String): PairingProof {
        require(DevicePairingProtocol.isValidUuid(challengeId)) { "Invalid pairing challenge ID." }
        require(DevicePairingProtocol.isValidChallenge(challenge)) { "Invalid or expired-format pairing challenge." }
        val identity = getOrCreateIdentity()
        val keyStore = loadKeyStore()
        val privateKey = keyStore.getKey(KEY_ALIAS, null) as? PrivateKey
            ?: throw IllegalStateException("Android Keystore private key is unavailable.")
        val signer = Signature.getInstance(SIGNATURE_ALGORITHM)
        signer.initSign(privateKey)
        signer.update(DevicePairingProtocol.canonicalMessage(challenge, identity.deviceId))
        val signature = signer.sign()
        return PairingProof(
            challengeId = challengeId,
            challenge = challenge,
            deviceId = identity.deviceId,
            publicKeyDer = identity.publicKeyDer,
            signature = Base64.encodeToString(signature, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP),
            fingerprintSha256 = identity.fingerprintSha256
        )
    }

    private fun loadKeyStore(): KeyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }

    private fun sha256Hex(bytes: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

    companion object {
        private const val PREFS = "ultron_device_identity_v1"
        private const val KEY_DEVICE_ID = "device_id"
        private const val KEY_ALIAS = "ultron_device_signing_p256_v1"
        private const val ANDROID_KEYSTORE = "AndroidKeyStore"
        private const val CURVE = "secp256r1"
        private const val SIGNATURE_ALGORITHM = "SHA256withECDSA"
    }
}

object DevicePairingProtocol {
    private val UUID_PATTERN = Regex("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$")
    private val CHALLENGE_PATTERN = Regex("^[A-Za-z0-9_-]{43}$")

    fun isValidUuid(value: String): Boolean = UUID_PATTERN.matches(value)
    fun isValidChallenge(value: String): Boolean = CHALLENGE_PATTERN.matches(value)

    fun canonicalMessage(challenge: String, deviceId: String): ByteArray {
        require(isValidChallenge(challenge)) { "Invalid challenge." }
        require(isValidUuid(deviceId)) { "Invalid device ID." }
        return "ULTRON_DEVICE_PAIR_V1\n$challenge\n$deviceId".toByteArray(Charsets.UTF_8)
    }
}
