package com.ultron.companion

data class TaskStatistics(
    val total: Int,
    val pending: Int,
    val completed: Int,
    val overdue: Int,
    val highPriority: Int
)

object TaskStatisticsPolicy {
    fun summarize(tasks: List<LocalTask>, now: Long): TaskStatistics {
        val pendingTasks = tasks.filterNot { it.isCompleted }
        return TaskStatistics(
            total = tasks.size,
            pending = pendingTasks.size,
            completed = tasks.count { it.isCompleted },
            overdue = pendingTasks.count { it.dueAt?.let { due -> due < now } == true },
            highPriority = pendingTasks.count { it.priority == TaskPriority.HIGH }
        )
    }
}