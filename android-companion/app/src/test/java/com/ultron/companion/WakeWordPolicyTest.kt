package com.ultron.companion

import org.junit.Assert.*
import org.junit.Test

class WakeWordPolicyTest {
    @Test fun acceptsExactWakePhrases() {
        assertTrue(WakeWordPolicy.matches("Hey ULTRON"))
        assertTrue(WakeWordPolicy.matches("hello ultron"))
    }

    @Test fun wakeRecognitionRetriesAreBoundedAndBackedOff() {
        assertTrue(WakeWordRetryPolicy.shouldRetry(1))
        assertTrue(WakeWordRetryPolicy.shouldRetry(5))
        assertFalse(WakeWordRetryPolicy.shouldRetry(6))
        assertEquals(650L, WakeWordRetryPolicy.delayMillis(1))
        assertEquals(1300L, WakeWordRetryPolicy.delayMillis(2))
        assertEquals(5200L, WakeWordRetryPolicy.delayMillis(4))
        assertEquals(8000L, WakeWordRetryPolicy.delayMillis(5))
    }

    @Test fun rejectsPartialOrUnrelatedPhrases() {
        assertFalse(WakeWordPolicy.matches("ultron"))
        assertFalse(WakeWordPolicy.matches("hey ultra"))
        assertFalse(WakeWordPolicy.matches("open ultron"))
    }
}
