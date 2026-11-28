package com.ultron.companion

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper

data class LocalTask(
    val id: Long,
    val title: String,
    val createdAt: Long,
    val dueAt: Long?,
    val isCompleted: Boolean,
    val priority: Int = TaskPriority.NORMAL
)

object TaskPriority {
    const val LOW = 0
    const val NORMAL = 1
    const val HIGH = 2
    fun isValid(value: Int): Boolean = value in LOW..HIGH
    fun label(value: Int): String = when (value) {
        LOW -> "Low"
        HIGH -> "High"
        else -> "Normal"
    }
}

object TaskPolicy {
    const val MAX_TITLE_LENGTH = 120
    fun normalizeTitle(raw: String): String? {
        val value = raw.trim()
        if (value.isEmpty() || value.length > MAX_TITLE_LENGTH) return null
        if (value.any { it.isISOControl() }) return null
        return value
    }
}

class TaskStore(context: Context) : SQLiteOpenHelper(context.applicationContext, DATABASE_NAME, null, DATABASE_VERSION) {
    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("""CREATE TABLE tasks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            due_at INTEGER,
            is_completed INTEGER NOT NULL DEFAULT 0 CHECK (is_completed IN (0, 1)),
            priority INTEGER NOT NULL DEFAULT 1 CHECK (priority BETWEEN 0 AND 2)
        )""".trimIndent())
        db.execSQL("CREATE INDEX idx_tasks_created_at ON tasks(created_at DESC)")
        db.execSQL("CREATE INDEX idx_tasks_status_due ON tasks(is_completed, due_at)")
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        if (oldVersion < 2) {
            // Additive migration: existing rows are preserved and receive Normal priority.
            db.execSQL("ALTER TABLE tasks ADD COLUMN priority INTEGER NOT NULL DEFAULT 1 CHECK (priority BETWEEN 0 AND 2)")
            db.execSQL("CREATE INDEX IF NOT EXISTS idx_tasks_status_due ON tasks(is_completed, due_at)")
        }
    }

    fun add(title: String, dueAt: Long? = null, priority: Int = TaskPriority.NORMAL): Long {
        val safeTitle = requireNotNull(TaskPolicy.normalizeTitle(title)) { "Invalid task title" }
        require(dueAt == null || TaskReminderPolicy.isFuture(dueAt, System.currentTimeMillis())) {
            "Reminder time must be in the future"
        }
        require(TaskPriority.isValid(priority)) { "Invalid task priority" }
        val values = ContentValues().apply {
            put("title", safeTitle)
            put("created_at", System.currentTimeMillis())
            if (dueAt == null) putNull("due_at") else put("due_at", dueAt)
            put("is_completed", 0)
            put("priority", priority)
        }
        return writableDatabase.insertOrThrow("tasks", null, values)
    }

    fun list(): List<LocalTask> {
        val result = mutableListOf<LocalTask>()
        readableDatabase.query(
            "tasks",
            arrayOf("id", "title", "created_at", "due_at", "is_completed", "priority"),
            null, null, null, null,
            "is_completed ASC, CASE WHEN due_at IS NULL THEN 1 ELSE 0 END ASC, due_at ASC, priority DESC, created_at DESC"
        ).use { cursor ->
            while (cursor.moveToNext()) result += LocalTask(
                cursor.getLong(0), cursor.getString(1), cursor.getLong(2),
                if (cursor.isNull(3)) null else cursor.getLong(3),
                cursor.getInt(4) == 1, cursor.getInt(5)
            )
        }
        return result
    }

    fun update(id: Long, title: String, dueAt: Long?, priority: Int): Boolean {
        val safeTitle = requireNotNull(TaskPolicy.normalizeTitle(title)) { "Invalid task title" }
        require(dueAt == null || TaskReminderPolicy.isFuture(dueAt, System.currentTimeMillis())) {
            "Reminder time must be in the future"
        }
        require(TaskPriority.isValid(priority)) { "Invalid task priority" }
        val values = ContentValues().apply {
            put("title", safeTitle)
            if (dueAt == null) putNull("due_at") else put("due_at", dueAt)
            put("priority", priority)
        }
        return writableDatabase.update("tasks", values, "id = ?", arrayOf(id.toString())) == 1
    }

    fun setCompleted(id: Long, completed: Boolean): Boolean {
        val values = ContentValues().apply { put("is_completed", if (completed) 1 else 0) }
        return writableDatabase.update("tasks", values, "id = ?", arrayOf(id.toString())) == 1
    }

    fun delete(id: Long): Boolean = writableDatabase.delete("tasks", "id = ?", arrayOf(id.toString())) == 1

    companion object {
        private const val DATABASE_NAME = "ultron_local_tasks.db"
        private const val DATABASE_VERSION = 2
    }
}
