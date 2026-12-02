package com.ultron.companion

import org.junit.Assert.*
import org.junit.Test

class ScreenAssistPolicyTest {
    @Test fun allowlistDefaultsToExplicitPackageMatch() {
        assertTrue(ScreenAssistPolicy.mayRead("com.example.reader", setOf("com.example.reader")))
        assertFalse(ScreenAssistPolicy.mayRead("com.example.reader", emptySet()))
        assertFalse(ScreenAssistPolicy.mayRead("com.example.other", setOf("com.example.reader")))
    }

    @Test fun sensitivePackagesAreAlwaysBlocked() {
        listOf(
            "com.example.bank", "com.wallet.app", "com.example.passwordmanager",
            "com.authenticator.app", "com.bKash.customerapp", "com.nagad.app",
            "com.dbbl.rocket", "com.upay.wallet", "com.example.otp"
        ).forEach { assertTrue("Expected $it to be blocked", ScreenAssistPolicy.isSensitivePackage(it)) }
    }

    @Test fun packageNamesAreValidated() {
        assertFalse(ScreenAssistPolicy.isValidPackage("com..bad"))
        assertFalse(ScreenAssistPolicy.isValidPackage("com.example;evil"))
        assertTrue(ScreenAssistPolicy.isValidPackage("com.example.reader"))
    }

    @Test fun eventAndWindowPackageMustMatch() {
        val allowed = setOf("com.example.reader", "com.example.other")
        assertTrue(ScreenAssistPolicy.mayReadWindow("com.example.reader", "com.example.reader", allowed))
        assertFalse(ScreenAssistPolicy.mayReadWindow("com.example.reader", "com.example.other", allowed))
        assertFalse(ScreenAssistPolicy.mayReadWindow("com.example.reader", null, allowed))
        assertFalse(ScreenAssistPolicy.mayReadWindow("com.example.bank", "com.example.bank", allowed))
    }

    @Test fun textExtractionIsBoundedAndHandlesNull() {
        assertEquals("", ScreenAssistPolicy.extractVisibleText(null))
        assertTrue(ScreenAssistPolicy.extractVisibleText(null, 20).length <= 20)
        assertEquals("", ScreenAssistPolicy.extractVisibleText(null, 0))
    }

    @Test fun transientPreviewExpiresAfterSixtySeconds() {
        ScreenAssistTransientBuffer.publish("com.example.reader", "hello", 10_000L)
        assertEquals("hello", ScreenAssistTransientBuffer.snapshot(69_999L)?.text)
        assertNull(ScreenAssistTransientBuffer.snapshot(70_001L))
    }

    @Test fun invalidTransientPreviewClearsPreviousValue() {
        ScreenAssistTransientBuffer.publish("com.example.reader", "hello", 10_000L)
        ScreenAssistTransientBuffer.publish("com.example.reader", "x".repeat(3001), 11_000L)
        assertNull(ScreenAssistTransientBuffer.snapshot(11_001L))
    }

    @Test fun explicitClearRemovesTransientPreview() {
        ScreenAssistTransientBuffer.publish("com.example.reader", "hello", 10_000L)
        ScreenAssistTransientBuffer.clear()
        assertNull(ScreenAssistTransientBuffer.snapshot(10_001L))
    }

}
