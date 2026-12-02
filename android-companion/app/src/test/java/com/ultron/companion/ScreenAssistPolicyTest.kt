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
}
