package com.ultron.companion

import org.junit.Assert.*
import org.junit.Test

class DevicePairingProtocolTest {
    private val validId = "123e4567-e89b-42d3-a456-426614174000"
    private val validChallenge = "A".repeat(43)

    @Test fun acceptsServerUuidAndBase64UrlChallengeShapes() {
        assertTrue(DevicePairingProtocol.isValidUuid(validId))
        assertTrue(DevicePairingProtocol.isValidChallenge(validChallenge))
    }

    @Test fun rejectsMalformedUuidAndChallengeValues() {
        assertFalse(DevicePairingProtocol.isValidUuid("not-a-uuid"))
        assertFalse(DevicePairingProtocol.isValidUuid("123e4567-e89b-02d3-a456-426614174000"))
        assertFalse(DevicePairingProtocol.isValidChallenge("too-short"))
        assertFalse(DevicePairingProtocol.isValidChallenge("A".repeat(42) + "="))
        assertFalse(DevicePairingProtocol.isValidChallenge("A".repeat(42) + "+"))
    }

    @Test fun canonicalMessageMatchesServerProtocolExactly() {
        val expected = "ULTRON_DEVICE_PAIR_V1\n$validChallenge\n$validId"
        assertArrayEquals(expected.toByteArray(Charsets.UTF_8), DevicePairingProtocol.canonicalMessage(validChallenge, validId))
    }

    @Test fun canonicalMessageRejectsInvalidInputs() {
        assertThrows(IllegalArgumentException::class.java) {
            DevicePairingProtocol.canonicalMessage("bad", validId)
        }
        assertThrows(IllegalArgumentException::class.java) {
            DevicePairingProtocol.canonicalMessage(validChallenge, "bad")
        }
    }

    @Test fun pairingEndpointAcceptsOnlyFixedHttpsHostAndExactPath() {
        assertTrue(DevicePairingClient.endpointIsPinnedToExpectedHost(
            "https://ultron-ai-5ivx.onrender.com/api/devices/pairing/complete"
        ))
        assertTrue(DevicePairingClient.endpointIsPinnedToExpectedHost(
            "https://ULTRON-AI-5IVX.ONRENDER.COM:443/api/devices/pairing/complete"
        ))
        assertFalse(DevicePairingClient.endpointIsPinnedToExpectedHost(
            "http://ultron-ai-5ivx.onrender.com/api/devices/pairing/complete"
        ))
        assertFalse(DevicePairingClient.endpointIsPinnedToExpectedHost(
            "https://example.com/api/devices/pairing/complete"
        ))
        assertFalse(DevicePairingClient.endpointIsPinnedToExpectedHost(
            "https://ultron-ai-5ivx.onrender.com.evil.example/api/devices/pairing/complete"
        ))
        assertFalse(DevicePairingClient.endpointIsPinnedToExpectedHost(
            "https://ultron-ai-5ivx.onrender.com/api/devices/pairing/complete?redirect=1"
        ))
        assertFalse(DevicePairingClient.endpointIsPinnedToExpectedHost(
            "https://ultron-ai-5ivx.onrender.com/api/devices/pairing/complete/extra"
        ))
    }

}
