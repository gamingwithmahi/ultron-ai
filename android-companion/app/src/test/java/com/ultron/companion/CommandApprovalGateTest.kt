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

    @Test fun newerApprovalInvalidatesPreviousToken() {
        val oldToken = CommandApprovalGate.issue(VoiceCommand.SHOW_TASKS)
        val newToken = CommandApprovalGate.issue(VoiceCommand.HELP)
        assertFalse(CommandApprovalGate.consume(oldToken, VoiceCommand.SHOW_TASKS))
        assertTrue(CommandApprovalGate.consume(newToken, VoiceCommand.HELP))
    }

    @Test fun tokenIsBoundToExactTaskPayload() {
        val payload = TaskVoiceIntentPolicy.approvalPayload("Buy milk", 123456L)
        val token = CommandApprovalGate.issue(VoiceCommand.CREATE_TASK, payload)
        assertFalse(CommandApprovalGate.consume(token, VoiceCommand.CREATE_TASK, TaskVoiceIntentPolicy.approvalPayload("Buy eggs", 123456L)))
        assertFalse(CommandApprovalGate.consume(token, VoiceCommand.CREATE_TASK, payload))
        val secondToken = CommandApprovalGate.issue(VoiceCommand.CREATE_TASK, payload)
        assertTrue(CommandApprovalGate.consume(secondToken, VoiceCommand.CREATE_TASK, payload))
    }

    @Test fun unknownCommandCannotReceiveApproval() {
        assertFalse(CommandApprovalGate.issue(VoiceCommand.UNKNOWN).isNotBlank())
        assertFalse(CommandApprovalGate.consume("", VoiceCommand.UNKNOWN))
    }
}
