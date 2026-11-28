package com.ultron.companion

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CommandApprovalGateTest {
    @Test fun approvalTokenIsSingleUse() {
        val token = CommandApprovalGate.issue(VoiceCommand.SHOW_TASKS)
        assertTrue(CommandApprovalGate.consume(token, VoiceCommand.SHOW_TASKS))
        assertFalse(CommandApprovalGate.consume(token, VoiceCommand.SHOW_TASKS))
    }

    @Test fun tokenCannotAuthorizeAnotherCommand() {
        val token = CommandApprovalGate.issue(VoiceCommand.SHOW_TASKS)
        assertFalse(CommandApprovalGate.consume(token, VoiceCommand.OPEN_DEVICE_SETTINGS))
        assertFalse(CommandApprovalGate.consume(token, VoiceCommand.SHOW_TASKS))
    }

    @Test fun unknownCommandCannotReceiveApproval() {
        assertFalse(CommandApprovalGate.issue(VoiceCommand.UNKNOWN).isNotBlank())
        assertFalse(CommandApprovalGate.consume("", VoiceCommand.UNKNOWN))
    }
}
