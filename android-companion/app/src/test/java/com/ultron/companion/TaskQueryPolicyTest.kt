package com.ultron.companion

import org.junit.Assert.assertEquals
import org.junit.Test

class TaskQueryPolicyTest {
    private val tasks = listOf(
        LocalTask(1, "Pay bills", 100, null, false),
        LocalTask(2, "Prepare report", 200, 900, false),
        LocalTask(3, "Read report", 300, null, true),
        LocalTask(4, "Call supplier", 400, 700, false)
    )

    @Test fun searchIsCaseInsensitiveAndMatchesTitle() {
        assertEquals(listOf(2L, 3L), TaskQueryPolicy.filter(tasks, "REPORT", TaskQueryPolicy.FILTER_ALL).map { it.id })
    }

    @Test fun pendingFilterExcludesCompletedTasks() {
        assertEquals(listOf(4L, 2L, 1L), TaskQueryPolicy.filter(tasks, "", TaskQueryPolicy.FILTER_PENDING).map { it.id })
    }

    @Test fun completedFilterOnlyReturnsCompletedTasks() {
        assertEquals(listOf(3L), TaskQueryPolicy.filter(tasks, "", TaskQueryPolicy.FILTER_COMPLETED).map { it.id })
    }

    @Test fun blankSearchKeepsAllTasks() {
        assertEquals(4, TaskQueryPolicy.filter(tasks, "   ", TaskQueryPolicy.FILTER_ALL).size)
    }
}
