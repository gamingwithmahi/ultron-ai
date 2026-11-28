package com.ultron.companion.telecom

/**
 * Pure call-action policy. It deliberately permits only explicit, state-valid
 * user actions; callers must still obtain an explicit tap/approval.
 */
enum class UltronCallState { RINGING, ACTIVE, DIALING, CONNECTING, HOLDING, DISCONNECTING, DISCONNECTED, OTHER }
enum class UltronCallAction { ANSWER, REJECT, END }

object CallActionPolicy {
    fun isAllowed(state: UltronCallState, action: UltronCallAction): Boolean = when (action) {
        UltronCallAction.ANSWER, UltronCallAction.REJECT -> state == UltronCallState.RINGING
        UltronCallAction.END -> state == UltronCallState.ACTIVE ||
            state == UltronCallState.DIALING ||
            state == UltronCallState.CONNECTING ||
            state == UltronCallState.HOLDING
    }
}


/** UI-level permissions are stricter than Telecom's general state availability. */
object CallUiPolicy {
    fun canControlAudio(state: UltronCallState, audioStateAvailable: Boolean): Boolean =
        state == UltronCallState.ACTIVE && audioStateAvailable

    fun canEndCall(state: UltronCallState): Boolean =
        CallActionPolicy.isAllowed(state, UltronCallAction.END)
}
