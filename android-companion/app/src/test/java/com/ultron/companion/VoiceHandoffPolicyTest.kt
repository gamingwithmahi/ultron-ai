package com.ultron.companion

import org.junit.Assert.*
import org.junit.Test

class VoiceHandoffPolicyTest {
    @Test fun acceptsNonEmptyBoundedTranscript() {
        assertTrue(VoiceHandoffPolicy.isValidTranscript("আমার কাজগুলো দেখাও"))
        assertTrue(VoiceHandoffPolicy.isValidTranscript("Show my tasks"))
        assertTrue(VoiceHandoffPolicy.isValidTranscript("x".repeat(VoiceHandoffPolicy.MAX_TRANSCRIPT_CHARS)))
    }

    @Test fun rejectsEmptyOversizedAndControlCharacterTranscripts() {
        assertFalse(VoiceHandoffPolicy.isValidTranscript(""))
        assertFalse(VoiceHandoffPolicy.isValidTranscript("  "))
        assertFalse(VoiceHandoffPolicy.isValidTranscript("x".repeat(VoiceHandoffPolicy.MAX_TRANSCRIPT_CHARS + 1)))
        assertFalse(VoiceHandoffPolicy.isValidTranscript("hello\u0000world"))
    }

    @Test fun onlyAllowsSupportedTranscriptLanguages() {
        assertTrue(VoiceHandoffPolicy.isSupportedLanguage("bn"))
        assertTrue(VoiceHandoffPolicy.isSupportedLanguage("en"))
        assertFalse(VoiceHandoffPolicy.isSupportedLanguage("fr"))
        assertFalse(VoiceHandoffPolicy.isSupportedLanguage(""))
    }
}
