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

    @Test fun redactsEmailAddressesAndPhoneNumbers() {
        val result = ScreenContextRelayPolicy.redact(
            "Contact mahi@example.com or +880 1712-345678; ref 12345"
        )
        assertFalse(result.contains("mahi@example.com"))
        assertFalse(result.contains("+880 1712-345678"))
        assertTrue(result.contains("[REDACTED EMAIL]"))
        assertTrue(result.contains("[REDACTED PHONE]"))
        assertTrue(result.contains("12345"))
    }

    @Test fun boundsTextAndRejectsBlankPayloads() {
        assertEquals(ScreenContextRelayPolicy.MAX_CHARS, ScreenContextRelayPolicy.redact("x".repeat(4000)).length)
        assertFalse(ScreenContextRelayPolicy.isShareable(" "))
        assertTrue(ScreenContextRelayPolicy.isShareable("Reviewed screen text"))
    }

    @Test fun sharingRequiresCurrentExplicitPermissionAndAllowlist() {
        val now = 100_000L
        assertTrue(ScreenContextRelayPolicy.isAuthorizedToShare(
            "com.example.reader", setOf("com.example.reader"), true, now - 1_000L, now
        ))
        assertFalse(ScreenContextRelayPolicy.isAuthorizedToShare(
            "com.example.reader", setOf("com.example.reader"), false, now - 1_000L, now
        ))
        assertFalse(ScreenContextRelayPolicy.isAuthorizedToShare(
            "com.example.reader", emptySet(), true, now - 1_000L, now
        ))
    }

    @Test fun sharingRejectsExpiredFutureOrSensitiveSourceSnapshots() {
        val now = 100_000L
        assertFalse(ScreenContextRelayPolicy.isAuthorizedToShare(
            "com.example.reader", setOf("com.example.reader"), true, now - 60_001L, now
        ))
        assertFalse(ScreenContextRelayPolicy.isAuthorizedToShare(
            "com.example.reader", setOf("com.example.reader"), true, now + 1L, now
        ))
        assertFalse(ScreenContextRelayPolicy.isAuthorizedToShare(
            "com.example.bank", setOf("com.example.bank"), true, now - 1L, now
        ))
    }

    @Test fun shareableTextRejectsControlCharacters() {
        assertFalse(ScreenContextRelayPolicy.isShareable("Visible\\u0000text"))
        assertFalse(ScreenContextRelayPolicy.isShareable("Visible\\ntext"))
        assertTrue(ScreenContextRelayPolicy.isShareable("Visible screen text"))
    }
}
