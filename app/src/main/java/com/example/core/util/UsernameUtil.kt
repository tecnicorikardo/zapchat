package com.example.core.util

import java.util.Locale

object UsernameUtil {
    private val validUsername = Regex("^[a-z0-9_]{3,20}$")

    fun normalize(value: String): String =
        value.trim().removePrefix("@").lowercase(Locale.ROOT)

    fun isValid(value: String): Boolean =
        validUsername.matches(normalize(value))

    fun generatedFor(userId: String): String {
        val suffix = userId.lowercase(Locale.ROOT)
            .filter { it in 'a'..'z' || it in '0'..'9' }
            .take(15)
            .ifBlank { "account" }
        return "user_$suffix"
    }
}
