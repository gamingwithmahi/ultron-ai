package com.ultron.companion

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Calendar

class TaskVoiceIntentPolicyTest {
    private val fixedNow = Calendar.getInstance().apply {
        set(2026, Calendar.NOVEMBER, 29, 10, 0, 0)
        set(Calendar.MILLISECOND, 0)
    }.timeInMillis

    @Test fun parsesEnglishTaskWithoutReminder() {
        val parsed = TaskVoiceIntentPolicy.parse("add task Buy groceries", fixedNow)
        assertEquals("buy groceries", parsed?.title)
        assertNull(parsed?.dueAt)
    }

    @Test fun parsesEnglishTomorrowReminderInLocalTime() {
        val parsed = TaskVoiceIntentPolicy.parse("remind me to call mother tomorrow at 9:30 pm", fixedNow)
        assertEquals("call mother", parsed?.title)
        val due = Calendar.getInstance().apply { timeInMillis = parsed!!.dueAt!! }
        assertEquals(30, due.get(Calendar.MINUTE))
        assertEquals(21, due.get(Calendar.HOUR_OF_DAY))
        assertEquals(30, due.get(Calendar.DAY_OF_MONTH))
    }

    @Test fun parsesBengaliTomorrowReminderAndBengaliDigits() {
        val parsed = TaskVoiceIntentPolicy.parse("আগামীকাল সকাল ৯টায় পানি খাওয়া", fixedNow)
        assertEquals("পানি খাওয়া", parsed?.title)
        val due = Calendar.getInstance().apply { timeInMillis = parsed!!.dueAt!! }
        assertEquals(9, due.get(Calendar.HOUR_OF_DAY))
        assertEquals(30, due.get(Calendar.DAY_OF_MONTH))
    }

    @Test fun rejectsInvalidOrAmbiguousReminderPhrases() {
        assertNull(TaskVoiceIntentPolicy.parse("remind me to call tomorrow at 13 pm", fixedNow))
        assertNull(TaskVoiceIntentPolicy.parse("remind me to call mother tomorrow", fixedNow))
        assertNull(TaskVoiceIntentPolicy.parse("আগামীকাল সকাল ১৩টায় কল করা", fixedNow))
        assertNull(TaskVoiceIntentPolicy.parse("add task ", fixedNow))
    }

    @Test fun rejectsOversizedTaskInput() {
        assertNull(TaskVoiceIntentPolicy.parse("add task " + "x".repeat(250), fixedNow))
    }

    @Test fun approvalPayloadIncludesTitleAndReminderTimestamp() {
        assertTrue(TaskVoiceIntentPolicy.approvalPayload("Task A", 99L).contains("Task A"))
        assertTrue(TaskVoiceIntentPolicy.approvalPayload("Task A", 99L).endsWith(":99"))
    }
}
