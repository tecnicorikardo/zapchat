package com.example.features.media

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import com.example.core.supabase.SupabaseConfig
import com.example.core.supabase.SupabaseService
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.util.UUID

data class PreparedMedia(
    val url: String,
    val fileName: String,
    val mimeType: String
)

class MediaService(
    private val context: Context,
    private val supabaseService: SupabaseService = SupabaseService()
) {
    suspend fun prepareAndUploadImage(
        uri: Uri,
        bucket: String,
        folder: String
    ): Result<PreparedMedia> = withContext(Dispatchers.IO) {
        try {
            val fileName = resolveFileName(uri) ?: "img_${UUID.randomUUID()}.jpg"
            val compressedBytes = compressImage(uri, maxDimension = 960, quality = 78)
                ?: return@withContext Result.failure(IllegalStateException("Não foi possível ler a imagem selecionada."))

            if (SupabaseConfig.isConfigured) {
                val objectPath = "$folder/${UUID.randomUUID()}_$fileName"
                val upload = supabaseService.uploadToStorage(
                    bucket = bucket,
                    objectPath = objectPath,
                    bytes = compressedBytes,
                    mimeType = "image/jpeg"
                )
                if (upload.isSuccess) {
                    return@withContext Result.success(
                        PreparedMedia(
                            url = upload.getOrThrow(),
                            fileName = fileName,
                            mimeType = "image/jpeg"
                        )
                    )
                }
            }

            // Compact inline data URI fallback when Supabase Storage secrets are not yet configured
            val smallBytes = if (compressedBytes.size > 48_000) {
                compressImage(uri, maxDimension = 360, quality = 60) ?: compressedBytes
            } else {
                compressedBytes
            }
            val encoded = Base64.encodeToString(smallBytes, Base64.NO_WRAP)
            val dataUri = "data:image/jpeg;base64,$encoded"
            if (dataUri.length > 980) {
                // Keep within Firestore 1000-char mediaUrl rule bound if uncompressed; re-compress smaller
                val microBytes = compressImage(uri, maxDimension = 96, quality = 45) ?: smallBytes
                val microUri = "data:image/jpeg;base64,${Base64.encodeToString(microBytes, Base64.NO_WRAP)}"
                if (microUri.length <= 980) {
                    return@withContext Result.success(PreparedMedia(microUri, fileName, "image/jpeg"))
                }
                return@withContext Result.failure(
                    IllegalStateException("Esta imagem é grande demais para enviar agora. Tente selecionar uma imagem menor.")
                )
            }
            Result.success(PreparedMedia(dataUri, fileName, "image/jpeg"))
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun prepareAndUploadFile(
        uri: Uri,
        conversationId: String
    ): Result<PreparedMedia> = withContext(Dispatchers.IO) {
        try {
            val fileName = resolveFileName(uri) ?: "anexo_${UUID.randomUUID()}"
            val mimeType = context.contentResolver.getType(uri) ?: "application/octet-stream"
            val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                ?: return@withContext Result.failure(IllegalStateException("Não foi possível ler o arquivo."))

            if (SupabaseConfig.isConfigured) {
                val safeName = fileName.replace(Regex("[^a-zA-Z0-9._\\-]"), "_")
                val upload = supabaseService.uploadToStorage(
                    bucket = "chat-media",
                    objectPath = "$conversationId/${UUID.randomUUID()}_$safeName",
                    bytes = bytes,
                    mimeType = mimeType
                )
                if (upload.isSuccess) {
                    return@withContext Result.success(
                        PreparedMedia(url = upload.getOrThrow(), fileName = fileName, mimeType = mimeType)
                    )
                }
            }

            Result.success(
                PreparedMedia(
                    url = uri.toString().take(980),
                    fileName = fileName.take(240),
                    mimeType = mimeType
                )
            )
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    private fun resolveFileName(uri: Uri): String? {
        return context.contentResolver.query(uri, null, null, null, null)?.use { cursor ->
            val index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            if (index >= 0 && cursor.moveToFirst()) cursor.getString(index) else null
        }
    }

    private fun compressImage(uri: Uri, maxDimension: Int, quality: Int): ByteArray? {
        val original = context.contentResolver.openInputStream(uri)?.use {
            BitmapFactory.decodeStream(it)
        } ?: return null

        val ratio = minOf(
            maxDimension.toFloat() / original.width.coerceAtLeast(1),
            maxDimension.toFloat() / original.height.coerceAtLeast(1),
            1f
        )
        val targetWidth = (original.width * ratio).toInt().coerceAtLeast(1)
        val targetHeight = (original.height * ratio).toInt().coerceAtLeast(1)
        val scaled = if (ratio < 1f) {
            Bitmap.createScaledBitmap(original, targetWidth, targetHeight, true)
        } else {
            original
        }
        val out = ByteArrayOutputStream()
        scaled.compress(Bitmap.CompressFormat.JPEG, quality, out)
        if (scaled != original) scaled.recycle()
        original.recycle()
        return out.toByteArray()
    }
}
