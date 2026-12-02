package com.ultron.companion

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NotificationPackagePolicyTest {
    @Test
    fun acceptsNormalAndroidPackageNames() {
        assertTrue(NotificationPackagePolicy.isValid("com.example.app"))
        assertTrue(NotificationPackagePolicy.isValid("com.whatsapp"))
        assertTrue(NotificationPackagePolicy.isValid("org.example_app.client2"))
    }

    @Test
    fun rejectsMalformedPackageNames() {
        listOf("", "com", ".example.app", "com..app", "com.example.", "com example.app", "com/example").forEach {
            assertFalse("Should reject: $it", NotificationPackagePolicy.isValid(it))
        }
    }

    @Test
    fun onlyExplicitlyAllowlistedPackagesAreAccepted() {
        val allowed = setOf("com.whatsapp", "com.example.mail")
        assertTrue(NotificationPackagePolicy.isAllowed("com.whatsapp", allowed))
        assertFalse(NotificationPackagePolicy.isAllowed("com.other.app", allowed))
        assertFalse(NotificationPackagePolicy.isAllowed("com.other.app", emptySet()))
    }

    @Test
    fun financialAndCredentialPackagesStayBlockedEvenWhenAllowlisted() {
        listOf("com.bKash.customerapp", "com.nagad.app", "com.example.bank", "com.example.passwordmanager").forEach {
            assertFalse("$it must remain blocked", NotificationPackagePolicy.isAllowed(it, setOf(it)))
        }
    }
}
