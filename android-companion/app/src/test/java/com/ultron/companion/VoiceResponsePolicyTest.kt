package com.ultron.companion

import org.junit.Assert.assertEquals
import org.junit.Test

class VoiceResponsePolicyTest {
    @Test fun BengaliTaskResponseRequestsApprovalInsteadOfClaimingExecution() {
        assertEquals(
            "আপনার কাজ দেখানোর কমান্ডটি শনাক্ত করেছি। খুলতে Execute চাপুন।",
            VoiceResponsePolicy.response(VoiceCommand.SHOW_TASKS, "bn")
        )
    }

    @Test fun EnglishSettingsResponseRequestsApproval() {
        assertEquals(
            "I recognized the command to open settings. Tap Execute to continue.",
            VoiceResponsePolicy.response(VoiceCommand.OPEN_DEVICE_SETTINGS, "en")
        )
    }

    @Test fun taskCreationResponseRequiresReviewAndSave() {
        assertEquals(
            "কাজের তথ্য বুঝেছি। যাচাই করে Execute চাপুন, তারপর Save করলে কাজটি তৈরি হবে।",
            VoiceResponsePolicy.response(VoiceCommand.CREATE_TASK, "bn")
        )
    }

    @Test fun unknownCommandNeverClaimsActionWasTaken() {
        assertEquals("দুঃখিত, এই কমান্ডটি সমর্থিত নয়।", VoiceResponsePolicy.response(VoiceCommand.UNKNOWN, "bn"))
    }
}
