package com.ultron.companion

import org.junit.Assert.assertEquals
import org.junit.Test

class TaskStatisticsPolicyTest {
    @Test fun countsPendingCompletedOverdueAndHighPriority() {
        val tasks = listOf(
            LocalTask(1, "Overdue high", 1, 90, false, TaskPriority.HIGH),
            LocalTask(2, "Future normal", 2, 200, false, TaskPriority.NORMAL),
            LocalTask(3, "No reminder", 3, null, false, TaskPriority.LOW),
            LocalTask(4, "Completed overdue", 4, 50, true, TaskPriority.HIGH)
        )

        assertEquals(
            TaskStatistics(total = 4, pending = 3, completed = 1, overdue = 1, highPriority = 1),
            TaskStatisticsPolicy.summarize(tasks, now = 100)
        )
    }

    @Test fun dueAtExactlyNowIsNotOverdue() {
        val tasks = listOf(LocalTask(1, "Due now", 1, 100, false))
        assertEquals(0, TaskStatisticsPolicy.summarize(tasks, now = 100).overdue)
    }

    @Test fun emptyListHasZeroCounts() {
        assertEquals(
            TaskStatistics(0, 0, 0, 0, 0),
            TaskStatisticsPolicy.summarize(emptyList(), now = 100)
        )
    }

    @Test fun completedHighPriorityTasksAreNotCountedAsPendingHighPriority() {
        val tasks = listOf(LocalTask(1, "Done", 1, null, true, TaskPriority.HIGH))
        assertEquals(0, TaskStatisticsPolicy.summarize(tasks, now = 100).highPriority)
    }
}