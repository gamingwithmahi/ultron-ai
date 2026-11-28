package com.ultron.companion

import org.junit.Assert.assertEquals
import org.junit.Test

class VoiceCommandPolicyTest {
    @Test fun recognizesEnglishTaskCommands() {
        assertEquals(VoiceCommand.SHOW_TASKS, VoiceCommandPolicy.classify("show tasks"))
        assertEquals(VoiceCommand.SHOW_TASKS, VoiceCommandPolicy.classify("  MY   TASKS "))
    }

    @Test fun recognizesBengaliTaskCommands() {
        assertEquals(VoiceCommand.SHOW_TASKS, VoiceCommandPolicy.classify("আমার কাজ"))
        assertEquals(VoiceCommand.SHOW_TASKS, VoiceCommandPolicy.classify("কাজ দেখাও"))
    }

    @Test fun recognizesSettingsAndPrivacyCommands() {
        assertEquals(VoiceCommand.OPEN_DEVICE_SETTINGS, VoiceCommandPolicy.classify("open settings"))
        assertEquals(VoiceCommand.OPEN_DEVICE_SETTINGS, VoiceCommandPolicy.classify("সেটিংস খোলো"))
        assertEquals(VoiceCommand.SHOW_PRIVACY, VoiceCommandPolicy.classify("privacy settings"))
        assertEquals(VoiceCommand.SHOW_PRIVACY, VoiceCommandPolicy.classify("গোপনীয়তা সেটিংস"))
    }

    @Test fun recognizesHelpCommands() {
        assertEquals(VoiceCommand.HELP, VoiceCommandPolicy.classify("help"))
        assertEquals(VoiceCommand.HELP, VoiceCommandPolicy.classify("সাহায্য"))
    }

    @Test fun unknownOrEmptyCommandsNeverBecomeActions() {
        assertEquals(VoiceCommand.UNKNOWN, VoiceCommandPolicy.classify(""))
        assertEquals(VoiceCommand.UNKNOWN, VoiceCommandPolicy.classify("send a message"))
        assertEquals(VoiceCommand.UNKNOWN, VoiceCommandPolicy.classify("delete all files"))
        assertEquals(VoiceCommand.UNKNOWN, VoiceCommandPolicy.classify("transfer money"))
    }

    @Test fun recognizesPrivacyAndHelpAliases() {
        assertEquals(VoiceCommand.SHOW_PRIVACY, VoiceCommandPolicy.classify("privacy"))
        assertEquals(VoiceCommand.SHOW_PRIVACY, VoiceCommandPolicy.classify("প্রাইভেসি"))
        assertEquals(VoiceCommand.HELP, VoiceCommandPolicy.classify("what can you do"))
        assertEquals(VoiceCommand.HELP, VoiceCommandPolicy.classify("কি করতে পারো"))
    }

    @Test fun rejectsOversizedInput() {
        assertEquals(
            VoiceCommand.UNKNOWN,
            VoiceCommandPolicy.classify("a".repeat(VoiceCommandPolicy.MAX_INPUT_LENGTH + 1))
        )
    }
}
