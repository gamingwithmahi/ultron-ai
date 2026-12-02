package com.ultron.companion

import org.junit.Assert.*
import org.junit.Test

class ScreenAssistTransientBufferTest {
    @Test
    fun publishExposesOnlyBoundedNonEmptySnapshot() {
        ScreenAssistTransientBuffer.clear()
        ScreenAssistTransientBuffer.publish("com.example.reader", "Visible sample", 1234L)
        val snapshot = ScreenAssistTransientBuffer.snapshot(1234L)
        assertNotNull(snapshot)
        assertEquals("com.example.reader", snapshot?.packageName)
        assertEquals("Visible sample", snapshot?.text)
        assertEquals(1234L, snapshot?.capturedAt)
    }

    @Test
    fun invalidOrOversizedInputClearsBuffer() {
        ScreenAssistTransientBuffer.publish("com.example.reader", "valid", 1234L)
        ScreenAssistTransientBuffer.publish(" ", "bad", 1235L)
        assertNull(ScreenAssistTransientBuffer.snapshot())
        ScreenAssistTransientBuffer.publish("com.example.reader", "x".repeat(3001), 1236L)
        assertNull(ScreenAssistTransientBuffer.snapshot())
    }

    @Test
    fun clearRemovesLatestSnapshot() {
        ScreenAssistTransientBuffer.publish("com.example.reader", "Visible sample", 1234L)
        ScreenAssistTransientBuffer.clear()
        assertNull(ScreenAssistTransientBuffer.snapshot())
    }
}
