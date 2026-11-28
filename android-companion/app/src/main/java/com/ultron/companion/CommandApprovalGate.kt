package com.ultron.companion

import java.util.UUID

/**
 * In-process, single-use approval proof for internal voice navigation.
 * Exported Activities cannot mint a token, and a token is consumed once.
 * A process restart invalidates outstanding approvals by design.
 */
object CommandApprovalGate {
    private val pending = mutableMapOf<String, VoiceCommand>()

    @Synchronized
    fun issue(command: VoiceCommand): String {
        if (command == VoiceCommand.UNKNOWN) return ""
        val token = UUID.randomUUID().toString()
        pending[token] = command
        return token
    }

    @Synchronized
    fun consume(token: String, command: VoiceCommand): Boolean {
        if (token.isBlank()) return false
        return pending.remove(token) == command && command != VoiceCommand.UNKNOWN
    }
}
