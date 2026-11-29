package com.example.core.util

import java.text.Normalizer
import java.util.Locale

object NameSearchUtil {
    private val separator = Regex("[^\\p{L}\\p{N}]+")
    private val combiningMarks = Regex("\\p{M}+")

    fun queryTokens(value: String): List<String> =
        normalizedWords(value).filter { it.length >= 2 }.distinct()

    fun searchableTokens(displayName: String): List<String> =
        normalizedWords(displayName)
            .flatMap { word ->
                (2..word.length).map { length -> word.take(length) }
            }
            .distinct()

    private fun normalizedWords(value: String): List<String> =
        Normalizer.normalize(value, Normalizer.Form.NFD)
            .lowercase(Locale.ROOT)
            .replace(combiningMarks, "")
            .split(separator)
            .filter(String::isNotBlank)
}
