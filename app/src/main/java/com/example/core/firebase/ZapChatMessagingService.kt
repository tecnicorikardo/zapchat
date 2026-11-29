package com.example.core.firebase

import android.util.Log
import com.example.R
import com.example.features.notifications.NotificationHelper
import com.google.firebase.Firebase
import com.google.firebase.auth.auth
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

class ZapChatMessagingService : FirebaseMessagingService() {

    override fun onNewToken(token: String) {
        super.onNewToken(token)
        val uid = Firebase.auth.currentUser?.uid ?: return
        try {
            val db = FirebaseFirestore.getInstance(
                applicationContext.getString(R.string.firestore_database_id)
            )
            db.collection("users").document(uid)
                .update(
                    mapOf(
                        "fcmToken" to token,
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                )
                .addOnFailureListener { e ->
                    Log.w("ZapChatFCM", "Could not persist refreshed FCM token: ${e.message}")
                }
        } catch (e: Exception) {
            Log.w("ZapChatFCM", "Token persistence skipped: ${e.message}")
        }
    }

    override fun onMessageReceived(message: RemoteMessage) {
        super.onMessageReceived(message)
        val conversationId = message.data[NotificationHelper.EXTRA_CONVERSATION_ID]
            ?.takeIf { it.isNotBlank() }
            .orEmpty()
        val isTest = message.data["test"] == "true"
        if (conversationId.isBlank() && !isTest) return
        val title = message.notification?.title ?: message.data["senderName"] ?: "ZapChat"
        val body = message.notification?.body ?: message.data["preview"] ?: "Nova mensagem"
        NotificationHelper.showMessageNotification(
            context = applicationContext,
            senderName = title,
            messagePreview = body,
            conversationId = conversationId,
            isTest = isTest
        )
    }
}
