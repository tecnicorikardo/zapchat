package com.example.core.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class NameSearchUtilTest {
    @Test
    fun queryTokensIgnoreCaseAccentsAndPunctuation() {
        assertEquals(
            listOf("joao", "silva"),
            NameSearchUtil.queryTokens("  João, Silva! ")
        )
    }

    @Test
    fun searchableTokensIncludePrefixesForFirstAndLastNames() {
        val tokens = NameSearchUtil.searchableTokens("João Silva")

        assertTrue(tokens.containsAll(listOf("jo", "joa", "joao", "si", "sil", "silva")))
    }
}
