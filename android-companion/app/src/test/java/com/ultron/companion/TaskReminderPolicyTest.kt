package com.ultron.companion

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class TaskReminderPolicyTest {
    @Test fun rejectsReminderTimesThatAreNotInTheFuture() {
        assertFalse(TaskReminderPolicy.isFuture(1000L, 1000L))
        assertFalse(TaskReminderPolicy.isFuture(999L, 1000L))
    }

    @Test fun acceptsFutureReminderTimes() {
        assertTrue(TaskReminderPolicy.isFuture(1001L, 1000L))
    }
}
