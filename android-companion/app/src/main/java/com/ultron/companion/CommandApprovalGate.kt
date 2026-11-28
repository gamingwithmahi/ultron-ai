package com.ultron.companion

import java.util.UUID

/**
 * In-process, single-use approval proof for internal voice navigation.
 * Exported Activities cannot mint a token, and a token is consumed once.
 * A process restart invalidates outstanding approvals by design.
 */
object CommandApprovalGate {
    private var pendingToken: String? = null
    private var pendingCommand: VoiceCommand? = null
    private var pendingPayload: String = ""

    @Synchronized
    fun issue(command: VoiceCommand, payload: String = ""): String {
        pendingToken = null
        pendingCommand = null
        pendingPayload = ""
        if (command == VoiceCommand.UNKNOWN) return ""
        val token = UUID.randomUUID().toString()
        pendingToken = token
        pendingCommand = command
        pendingPayload = payload
        return token
    }

    @Synchronized
    fun consume(token: String, command: VoiceCommand, payload: String = ""): Boolean {
        if (token.isBlank() || token != pendingToken) return false
        val matches = command == pendingCommand && payload == pendingPayload && command != VoiceCommand.UNKNOWN
        pendingToken = null
        pendingCommand = null
        pendingPayload = ""
        return matches
    }
}
