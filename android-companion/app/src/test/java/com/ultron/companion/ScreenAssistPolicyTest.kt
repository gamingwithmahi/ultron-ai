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
        listOf("com.example.bank", "com.wallet.app", "com.example.passwordmanager", "com.authenticator.app")
            .forEach { assertTrue(ScreenAssistPolicy.isSensitivePackage(it)) }
    }
    @Test fun packageNamesAreValidated() {
        assertFalse(ScreenAssistPolicy.isValidPackage("com..bad"))
        assertFalse(ScreenAssistPolicy.isValidPackage("com.example;evil"))
        assertTrue(ScreenAssistPolicy.isValidPackage("com.example.reader"))
    }
    @Test fun textExtractionIsBoundedAndHandlesNull() {
        assertEquals("", ScreenAssistPolicy.extractVisibleText(null))
        assertTrue(ScreenAssistPolicy.extractVisibleText(null, 20).length <= 20)
    }
}
