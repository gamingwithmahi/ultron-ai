package com.ultron.companion

import org.junit.Assert.*
import org.junit.Test

class ScreenActionApprovalGateTest {
    @Test fun blocksSensitiveButtonLabels() {
        listOf("Send", "Pay now", "Submit", "Delete", "Confirm transfer", "OTP", "পেমেন্ট করুন", "টাকা পাঠান")
            .forEach { assertFalse(it, ScreenActionApprovalGate.isSafeLabel(it)) }
    }

    @Test fun permitsBenignExactLabels() {
        assertTrue(ScreenActionApprovalGate.isSafeLabel("Open details"))
        assertTrue(ScreenActionApprovalGate.isSafeLabel("Next page"))
    }

    @Test fun approvalIsBoundToPackageAndExactLabelAndSingleUse() {
        assertTrue(ScreenActionApprovalGate.approve("com.example.reader", "Open details", 1000L))
        assertFalse(ScreenActionApprovalGate.consume("com.example.other", "Open details", 1001L))
        assertTrue(ScreenActionApprovalGate.consume("com.example.reader", "Open details", 1002L))
        assertFalse(ScreenActionApprovalGate.consume("com.example.reader", "Open details", 1003L))
    }

    @Test fun approvalExpiresAfterFifteenSeconds() {
        assertTrue(ScreenActionApprovalGate.approve("com.example.reader", "Open details", 1000L))
        assertNull(ScreenActionApprovalGate.peekForPackage("com.example.reader", 16001L))
    }

    @Test fun rejectsSensitivePackagesAndMalformedLabels() {
        assertFalse(ScreenActionApprovalGate.approve("com.example.bank", "Open details", 1000L))
        assertFalse(ScreenActionApprovalGate.approve("com.example.reader", "x".repeat(81), 1000L))
    }
}
