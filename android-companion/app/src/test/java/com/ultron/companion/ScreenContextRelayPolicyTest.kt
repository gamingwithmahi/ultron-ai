package com.ultron.companion

import org.junit.Assert.*
import org.junit.Test

class ScreenContextRelayPolicyTest {
    @Test fun redactsCredentialLikeValuesAndLongNumbers() {
        val result = ScreenContextRelayPolicy.redact("OTP: 123456 Password: secret123 Card 4111111111111111")
        assertTrue(result.contains("OTP: [REDACTED]"))
        assertTrue(result.contains("Password: [REDACTED]"))
        assertFalse(result.contains("4111111111111111"))
    }

    @Test fun boundsTextAndRejectsBlankPayloads() {
        assertEquals(ScreenContextRelayPolicy.MAX_CHARS, ScreenContextRelayPolicy.redact("x".repeat(4000)).length)
        assertFalse(ScreenContextRelayPolicy.isShareable(" "))
        assertTrue(ScreenContextRelayPolicy.isShareable("Reviewed screen text"))
    }
}
