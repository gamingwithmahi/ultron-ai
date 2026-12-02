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
        assertTrue(ScreenActionApprovalGate.approve("org.ultron.reader", "Open details", 1000L))
        assertFalse(ScreenActionApprovalGate.consume("org.ultron.other", "Open details", 1001L))
        assertTrue(ScreenActionApprovalGate.consume("com.example.reader", "Open details", 1002L))
        assertFalse(ScreenActionApprovalGate.consume("com.example.reader", "Open details", 1003L))
    }

    @Test fun duplicateVisibleTargetsAreRejected() {\n        assertFalse(ScreenActionApprovalGate.isUniqueMatchCount(0))\n        assertTrue(ScreenActionApprovalGate.isUniqueMatchCount(1))\n        assertFalse(ScreenActionApprovalGate.isUniqueMatchCount(2))\n    }\n\n    @Test fun approvalExpiresAfterFifteenSeconds() {
        assertTrue(ScreenActionApprovalGate.approve("com.example.reader", "Open details", 1000L))
        assertNull(ScreenActionApprovalGate.peekForPackage("com.example.reader", 16001L))
    }

    @Test fun rejectsSensitivePackagesAndMalformedLabels() {
        assertFalse(ScreenActionApprovalGate.approve("com.example.bank", "Open details", 1000L))
        assertFalse(ScreenActionApprovalGate.approve("com.example.reader", "x".repeat(81), 1000L))
    }
}
