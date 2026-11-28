package com.ultron.companion

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class TaskPolicyTest {
    @Test fun trimsValidTitles() { assertEquals("Prepare report", TaskPolicy.normalizeTitle("  Prepare report  ")) }
    @Test fun rejectsEmptyTitles() { assertNull(TaskPolicy.normalizeTitle("   ")) }
    @Test fun rejectsOverlongTitles() { assertNull(TaskPolicy.normalizeTitle("x".repeat(TaskPolicy.MAX_TITLE_LENGTH + 1))) }
    @Test fun rejectsControlCharacters() { assertNull(TaskPolicy.normalizeTitle("task\nwith newline")) }
}
