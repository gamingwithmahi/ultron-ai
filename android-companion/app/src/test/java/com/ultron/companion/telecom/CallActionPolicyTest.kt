package com.ultron.companion.telecom

import org.junit.Assert.assertEquals
import org.junit.Test

class CallActionPolicyTest {
    @Test
    fun actionPolicyMatchesTheCompleteCallStateMatrix() {
        val allowedStates = mapOf(
            UltronCallAction.ANSWER to setOf(UltronCallState.RINGING),
            UltronCallAction.REJECT to setOf(UltronCallState.RINGING),
            UltronCallAction.END to setOf(
                UltronCallState.ACTIVE,
                UltronCallState.DIALING,
                UltronCallState.CONNECTING,
                UltronCallState.HOLDING
            )
        )

        UltronCallState.values().forEach { state ->
            UltronCallAction.values().forEach { action ->
                assertEquals(
                    "Unexpected $action permission for $state",
                    state in allowedStates.getValue(action),
                    CallActionPolicy.isAllowed(state, action)
                )
            }
        }
    }
}


class CallUiPolicyTest {
    @Test
    fun audioControlsAreAvailableOnlyDuringAnActiveCall() {
        UltronCallState.values().forEach { state ->
            assertEquals(state == UltronCallState.ACTIVE, CallUiPolicy.canControlAudio(state, true))
            assertEquals(false, CallUiPolicy.canControlAudio(state, false))
        }
    }

    @Test
    fun endCallUiMatchesTheExplicitEndActionPolicy() {
        UltronCallState.values().forEach { state ->
            assertEquals(
                CallActionPolicy.isAllowed(state, UltronCallAction.END),
                CallUiPolicy.canEndCall(state)
            )
        }
    }
}
