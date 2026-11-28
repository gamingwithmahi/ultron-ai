package com.ultron.companion

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LocalMemoryPolicyTest {
    @Test fun memoryIsOptInAndUnknownCommandsAreNeverStored() {
        assertFalse(LocalMemoryPolicy.shouldStore(false, VoiceCommand.SHOW_TASKS))
        assertFalse(LocalMemoryPolicy.shouldStore(true, VoiceCommand.UNKNOWN))
        assertTrue(LocalMemoryPolicy.shouldStore(true, VoiceCommand.SHOW_TASKS))
    }

    @Test fun historyLimitIsBounded() {
        assertEquals(1, LocalMemoryPolicy.historyLimit(0))
        assertEquals(100, LocalMemoryPolicy.historyLimit(500))
        assertEquals(25, LocalMemoryPolicy.historyLimit(25))
    }

    @Test fun retentionWindowIsThirtyDays() {
        assertEquals(30L * 24L * 60L * 60L * 1000L, LocalMemoryPolicy.RETENTION_MILLIS)
    }
}
