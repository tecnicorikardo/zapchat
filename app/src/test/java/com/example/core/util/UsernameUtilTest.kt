package com.example.core.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class UsernameUtilTest {
    @Test
    fun normalizesAtPrefixAndCase() {
        assertEquals("ana_123", UsernameUtil.normalize(" @Ana_123 "))
    }

    @Test
    fun validatesOnlySupportedUsernameLengthsAndCharacters() {
        assertTrue(UsernameUtil.isValid("ana_123"))
        assertFalse(UsernameUtil.isValid("ab"))
        assertFalse(UsernameUtil.isValid("ana.silva"))
        assertFalse(UsernameUtil.isValid("nome com espaço"))
    }

    @Test
    fun generatesValidUsernameFromUserId() {
        val username = UsernameUtil.generatedFor("Abc123-def4567890")
        assertTrue(UsernameUtil.isValid(username))
    }
}
