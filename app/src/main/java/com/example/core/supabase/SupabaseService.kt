package com.example.core.supabase

import android.util.Log
import com.example.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

object SupabaseConfig {
    val url: String
        get() = BuildConfig.SUPABASE_URL.trim().trimEnd('/')

    val publishableKey: String
        get() = BuildConfig.SUPABASE_PUBLISHABLE_KEY.trim()

    val isConfigured: Boolean
        get() = url.startsWith("https://") &&
            url != "YOUR_SUPABASE_URL" &&
            publishableKey.isNotBlank() &&
            publishableKey != "YOUR_SUPABASE_PUBLISHABLE_KEY"
}

class SupabaseService {
    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .writeTimeout(30, TimeUnit.SECONDS)
        .build()

    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    suspend fun upsertProfile(firebaseIdToken: String): Result<Unit> =
        invokeGateway(firebaseIdToken, "sync_profile")

    suspend fun upsertConversation(
        firebaseIdToken: String,
        conversationId: String
    ): Result<Unit> = invokeGateway(
        firebaseIdToken = firebaseIdToken,
        action = "sync_conversation",
        documentIdKey = "conversationId",
        documentId = conversationId
    )

    suspend fun insertMessage(
        firebaseIdToken: String,
        conversationId: String,
        messageId: String
    ): Result<Unit> = invokeGateway(
        firebaseIdToken = firebaseIdToken,
        action = "send_message",
        documentIdKey = "conversationId",
        documentId = conversationId,
        secondaryIdKey = "messageId",
        secondaryId = messageId
    )

    suspend fun sendTestPush(firebaseIdToken: String): Result<Unit> =
        invokeGateway(firebaseIdToken, "test_push")

    private suspend fun invokeGateway(
        firebaseIdToken: String,
        action: String,
        documentIdKey: String? = null,
        documentId: String? = null,
        secondaryIdKey: String? = null,
        secondaryId: String? = null
    ): Result<Unit> = withContext(Dispatchers.IO) {
        if (!SupabaseConfig.isConfigured) {
            return@withContext Result.failure(
                IllegalStateException("Supabase ainda não está configurado neste app.")
            )
        }
        if (firebaseIdToken.isBlank()) {
            return@withContext Result.failure(IllegalStateException("Sessão Firebase inválida."))
        }
        val attempts = if (action == "send_message") 2 else 1
        repeat(attempts) { attempt ->
            try {
                val payload = JSONObject().put("action", action)
                if (documentIdKey != null && documentId != null) {
                    payload.put(documentIdKey, documentId)
                }
                if (secondaryIdKey != null && secondaryId != null) {
                    payload.put(secondaryIdKey, secondaryId)
                }
                val request = Request.Builder()
                    .url("${SupabaseConfig.url}/functions/v1/zapchat-gateway")
                    .addHeader("apikey", SupabaseConfig.publishableKey)
                    .addHeader("Authorization", "Bearer $firebaseIdToken")
                    .addHeader("Content-Type", "application/json")
                    .post(payload.toString().toRequestBody(jsonMediaType))
                    .build()
                val result = client.newCall(request).execute().use { response ->
                    if (response.isSuccessful) return@withContext Result.success(Unit)
                    response.code to response.body?.string().orEmpty()
                }
                val statusCode = result.first
                if (attempt == attempts - 1 || statusCode < 500) {
                    Log.w("SupabaseService", "Edge Function $action failed: HTTP $statusCode")
                    val serverMessage = runCatching {
                        JSONObject(result.second).optString("error")
                    }.getOrNull()?.takeIf { it.isNotBlank() }
                    return@withContext Result.failure(
                        IllegalStateException(serverMessage ?: "A solicitação falhou ($statusCode).")
                    )
                }
            } catch (e: Exception) {
                if (attempt == attempts - 1) {
                    Log.w("SupabaseService", "Edge Function $action request failed: ${e.message}")
                    return@withContext Result.failure(e)
                }
            }
            delay(500L)
        }
        Result.failure(IllegalStateException("Sincronização segura com Supabase falhou."))
    }

    suspend fun uploadToStorage(
        bucket: String,
        objectPath: String,
        bytes: ByteArray,
        mimeType: String
    ): Result<String> = withContext(Dispatchers.IO) {
        if (!SupabaseConfig.isConfigured) {
            return@withContext Result.failure(IllegalStateException("Supabase Storage não configurado"))
        }
        try {
            val request = Request.Builder()
                .url("${SupabaseConfig.url}/storage/v1/object/$bucket/$objectPath")
                .addHeader("apikey", SupabaseConfig.publishableKey)
                .addHeader("Authorization", "Bearer ${SupabaseConfig.publishableKey}")
                .addHeader("x-upsert", "true")
                .post(bytes.toRequestBody(mimeType.toMediaType()))
                .build()
            client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) {
                    return@withContext Result.failure(IllegalStateException("Upload Storage falhou: ${response.code}"))
                }
            }
            val publicUrl = "${SupabaseConfig.url}/storage/v1/object/public/$bucket/$objectPath"
            Result.success(publicUrl)
        } catch (e: Exception) {
            Log.w("SupabaseService", "Storage upload error: ${e.message}")
            Result.failure(e)
        }
    }

    /**
     * Subscribes to Supabase Realtime postgres_changes events for a given conversation.
     */
    fun observeRealtimeChanges(conversationId: String): Flow<JSONObject> = callbackFlow {
        if (!SupabaseConfig.isConfigured) {
            close()
            return@callbackFlow
        }
        val wsUrl = SupabaseConfig.url
            .replace("https://", "wss://")
            .replace("http://", "ws://") +
            "/realtime/v1/websocket?apikey=${SupabaseConfig.publishableKey}&vsn=1.0.0"

        val request = Request.Builder().url(wsUrl).build()
        val socket = client.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                val joinPayload = JSONObject().apply {
                    put("topic", "realtime:public:messages:conversation_id=eq.$conversationId")
                    put("event", "phx_join")
                    put("payload", JSONObject().apply {
                        put("config", JSONObject().apply {
                            put("postgres_changes", JSONArray().apply {
                                put(JSONObject().apply {
                                    put("event", "*")
                                    put("schema", "public")
                                    put("table", "messages")
                                    put("filter", "conversation_id=eq.$conversationId")
                                })
                            })
                        })
                    })
                    put("ref", "1")
                }
                webSocket.send(joinPayload.toString())
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                try {
                    val msg = JSONObject(text)
                    if (msg.optString("event") == "postgres_changes") {
                        trySend(msg)
                    }
                } catch (_: Exception) {
                }
            }
        })
        awaitClose { socket.close(1000, "Closed") }
    }
}
