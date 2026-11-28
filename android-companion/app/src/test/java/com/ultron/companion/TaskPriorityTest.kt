package com.ultron.companion

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class TaskPriorityTest {
    @Test fun acceptsOnlySupportedPriorityValues() {
        assertTrue(TaskPriority.isValid(TaskPriority.LOW))
        assertTrue(TaskPriority.isValid(TaskPriority.NORMAL))
        assertTrue(TaskPriority.isValid(TaskPriority.HIGH))
        assertFalse(TaskPriority.isValid(-1))
        assertFalse(TaskPriority.isValid(3))
    }

    @Test fun priorityLabelsAreStable() {
        assertEquals("Low", TaskPriority.label(TaskPriority.LOW))
        assertEquals("Normal", TaskPriority.label(TaskPriority.NORMAL))
        assertEquals("High", TaskPriority.label(TaskPriority.HIGH))
    }
}
