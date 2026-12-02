package com.ultron.companion

import org.junit.Assert.*
import org.junit.Test

class WakeWordPolicyTest {
    @Test fun acceptsExactWakePhrases() {
        assertTrue(WakeWordPolicy.matches("Hey ULTRON"))
        assertTrue(WakeWordPolicy.matches("hello ultron"))
    }

    @Test fun rejectsPartialOrUnrelatedPhrases() {
        assertFalse(WakeWordPolicy.matches("ultron"))
        assertFalse(WakeWordPolicy.matches("hey ultra"))
        assertFalse(WakeWordPolicy.matches("open ultron"))
    }
}
