package com.ultron.companion

object TaskQueryPolicy {
    const val FILTER_ALL = 0
    const val FILTER_PENDING = 1
    const val FILTER_COMPLETED = 2

    fun filter(tasks: List<LocalTask>, query: String, status: Int): List<LocalTask> {
        val normalized = query.trim()
        return tasks.asSequence()
            .filter { task ->
                when (status) {
                    FILTER_PENDING -> !task.isCompleted
                    FILTER_COMPLETED -> task.isCompleted
                    else -> true
                }
            }
            .filter { it.title.contains(normalized, ignoreCase = true) }
            .sortedWith(
                compareBy<LocalTask> { it.isCompleted }
                    .thenBy { it.dueAt ?: Long.MAX_VALUE }
                    .thenByDescending { it.createdAt }
            )
            .toList()
    }
}
