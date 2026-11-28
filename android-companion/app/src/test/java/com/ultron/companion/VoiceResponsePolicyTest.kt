package com.ultron.companion

import org.junit.Assert.assertEquals
import org.junit.Test

class VoiceResponsePolicyTest {
    @Test fun returnsBengaliTaskResponse() {
        assertEquals("আপনার কাজের তালিকা খুলছি।", VoiceResponsePolicy.response(VoiceCommand.SHOW_TASKS, "bn"))
    }

    @Test fun returnsEnglishSettingsResponse() {
        assertEquals("Opening Android settings.", VoiceResponsePolicy.response(VoiceCommand.OPEN_DEVICE_SETTINGS, "en"))
    }

    @Test fun unknownCommandNeverClaimsActionWasTaken() {
        assertEquals("দুঃখিত, এই কমান্ডটি সমর্থিত নয়।", VoiceResponsePolicy.response(VoiceCommand.UNKNOWN, "bn"))
    }
}
