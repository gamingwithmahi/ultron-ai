package com.ultron.companion

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper

data class LocalMemoryEntry(val id: Long, val command: String, val createdAt: Long)

object LocalMemoryPreferences {
    private const val PREFS = "ultron_local_memory"
    private const val KEY_ENABLED = "approved_command_history_enabled"

    fun isEnabled(context: Context): Boolean =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_ENABLED, false)

    fun setEnabled(context: Context, enabled: Boolean) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putBoolean(KEY_ENABLED, enabled).apply()
    }
}

object LocalMemoryPolicy {
    const val MAX_ENTRIES = 100
    const val RETENTION_DAYS = 30
    const val RETENTION_MILLIS = RETENTION_DAYS * 24L * 60L * 60L * 1000L

    fun shouldStore(enabled: Boolean, command: VoiceCommand): Boolean =
        enabled && command != VoiceCommand.UNKNOWN

    fun historyLimit(requested: Int): Int = requested.coerceIn(1, MAX_ENTRIES)
}

class LocalMemoryStore(context: Context) :
    SQLiteOpenHelper(context.applicationContext, DATABASE_NAME, null, DATABASE_VERSION) {

    private val appContext = context.applicationContext

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """CREATE TABLE approved_command_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                command TEXT NOT NULL,
                created_at INTEGER NOT NULL
            )""".trimIndent()
        )
        db.execSQL("CREATE INDEX idx_command_history_created ON approved_command_history(created_at DESC)")
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit

    fun recordApprovedCommand(command: VoiceCommand, now: Long = System.currentTimeMillis()): Boolean {
        if (!LocalMemoryPolicy.shouldStore(LocalMemoryPreferences.isEnabled(appContext), command)) return false
        val db = writableDatabase
        db.beginTransaction()
        return try {
            db.delete(
                "approved_command_history",
                "created_at < ?",
                arrayOf((now - LocalMemoryPolicy.RETENTION_MILLIS).toString())
            )
            val values = ContentValues().apply {
                put("command", command.name)
                put("created_at", now)
            }
            val id = db.insertOrThrow("approved_command_history", null, values)
            db.execSQL(
                "DELETE FROM approved_command_history WHERE id NOT IN " +
                    "(SELECT id FROM approved_command_history ORDER BY created_at DESC, id DESC LIMIT ?)",
                arrayOf(LocalMemoryPolicy.MAX_ENTRIES)
            )
            db.setTransactionSuccessful()
            id > 0L
        } finally {
            db.endTransaction()
        }
    }

    fun history(limit: Int = LocalMemoryPolicy.MAX_ENTRIES): List<LocalMemoryEntry> {
        val db = writableDatabase
        db.delete(
            "approved_command_history",
            "created_at < ?",
            arrayOf((System.currentTimeMillis() - LocalMemoryPolicy.RETENTION_MILLIS).toString())
        )
        val result = mutableListOf<LocalMemoryEntry>()
        db.query(
            "approved_command_history",
            arrayOf("id", "command", "created_at"),
            null, null, null, null,
            "created_at DESC, id DESC",
            LocalMemoryPolicy.historyLimit(limit).toString()
        ).use { cursor ->
            while (cursor.moveToNext()) {
                result += LocalMemoryEntry(cursor.getLong(0), cursor.getString(1), cursor.getLong(2))
            }
        }
        return result
    }

    fun clearHistory(): Int = writableDatabase.delete("approved_command_history", null, null)

    companion object {
        private const val DATABASE_NAME = "ultron_local_memory.db"
        private const val DATABASE_VERSION = 1
    }
}
