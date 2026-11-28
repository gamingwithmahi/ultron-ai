package com.ultron.companion

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PhoneNumberPolicyTest {
    @Test
    fun acceptsCommonDialStrings() {
        assertTrue(PhoneNumberPolicy.isValid("+880 1712-345678"))
        assertTrue(PhoneNumberPolicy.isValid("*123#"))
        assertTrue(PhoneNumberPolicy.isValid("01812345678"))
    }

    @Test
    fun rejectsBlankAlphabeticAndOverlongInput() {
        assertFalse(PhoneNumberPolicy.isValid("   "))
        assertFalse(PhoneNumberPolicy.isValid("call me"))
        assertFalse(PhoneNumberPolicy.isValid("+"))
        assertFalse(PhoneNumberPolicy.isValid("1".repeat(41)))
    }
}
