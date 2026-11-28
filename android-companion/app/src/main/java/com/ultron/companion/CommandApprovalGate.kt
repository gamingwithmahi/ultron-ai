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

    @Synchronized
    fun issue(command: VoiceCommand): String {
        pendingToken = null
        pendingCommand = null
        if (command == VoiceCommand.UNKNOWN) return ""
        val token = UUID.randomUUID().toString()
        pendingToken = token
        pendingCommand = command
        return token
    }

    @Synchronized
    fun consume(token: String, command: VoiceCommand): Boolean {
        if (token.isBlank() || token != pendingToken) return false
        val matches = command == pendingCommand && command != VoiceCommand.UNKNOWN
        pendingToken = null
        pendingCommand = null
        return matches
    }
}
