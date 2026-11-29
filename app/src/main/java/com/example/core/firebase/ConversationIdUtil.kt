package com.example.core.firebase

object ConversationIdUtil {
    fun deterministicConversationId(uidA: String, uidB: String): String {
        val sorted = listOf(uidA.trim(), uidB.trim()).sorted()
        return "${sorted[0]}_${sorted[1]}"
    }
}
