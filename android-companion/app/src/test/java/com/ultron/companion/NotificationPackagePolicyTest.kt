package com.ultron.companion

import org.junit.Assert.*
import org.junit.Test

class NotificationPackagePolicyTest {
    @Test fun requiresValidExplicitlyAllowedPackage() {
        assertTrue(NotificationPackagePolicy.isAllowed("com.whatsapp", setOf("com.whatsapp")))
        assertFalse(NotificationPackagePolicy.isAllowed("com.whatsapp", emptySet()))
        assertFalse(NotificationPackagePolicy.isAllowed("com..bad", setOf("com..bad")))
    }

    @Test fun blocksFinancialAndCredentialPackagesEvenWhenAllowlisted() {
        listOf("com.bKash.customerapp", "com.nagad.app", "com.example.bank", "com.example.passwordmanager")
            .forEach { assertFalse("$it must remain blocked", NotificationPackagePolicy.isAllowed(it, setOf(it))) }
    }
}
