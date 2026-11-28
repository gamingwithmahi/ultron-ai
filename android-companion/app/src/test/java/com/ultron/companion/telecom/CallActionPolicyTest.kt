package com.ultron.companion.telecom

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CallActionPolicyTest {
    @Test fun answerAndRejectAreOnlyAllowedWhileRinging() {
        assertTrue(CallActionPolicy.isAllowed(UltronCallState.RINGING, UltronCallAction.ANSWER))
        assertTrue(CallActionPolicy.isAllowed(UltronCallState.RINGING, UltronCallAction.REJECT))
        listOf(UltronCallState.ACTIVE, UltronCallState.DIALING, UltronCallState.HOLDING,
            UltronCallState.DISCONNECTING, UltronCallState.DISCONNECTED, UltronCallState.OTHER)
            .forEach { state ->
                assertFalse("$state must not be answerable", CallActionPolicy.isAllowed(state, UltronCallAction.ANSWER))
                assertFalse("$state must not be rejectable", CallActionPolicy.isAllowed(state, UltronCallAction.REJECT))
            }
    }

    @Test fun endIsOnlyAllowedForLiveConnectedOrConnectingCalls() {
        listOf(UltronCallState.ACTIVE, UltronCallState.DIALING,
            UltronCallState.CONNECTING, UltronCallState.HOLDING)
            .forEach { assertTrue("$it should be endable", CallActionPolicy.isAllowed(it, UltronCallAction.END)) }
        listOf(UltronCallState.RINGING, UltronCallState.DISCONNECTING,
            UltronCallState.DISCONNECTED, UltronCallState.OTHER)
            .forEach { assertFalse("$it must not be ended by END action", CallActionPolicy.isAllowed(it, UltronCallAction.END)) }
    }
}
