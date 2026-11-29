package com.example.core.model

import androidx.annotation.Keep
import com.google.firebase.Timestamp
import com.google.firebase.firestore.DocumentId
import com.google.firebase.firestore.Exclude
import com.google.firebase.firestore.IgnoreExtraProperties
import com.google.firebase.firestore.PropertyName
import com.google.firebase.firestore.ServerTimestamp

sealed interface UiState<out T> {
    data object Loading : UiState<Nothing>
    data class Success<T>(val data: T) : UiState<T>
    data class Error(val message: String) : UiState<Nothing>
}

enum class MessageType {
    TEXT,
    IMAGE,
    FILE;

    companion object {
        fun fromRaw(raw: String?): MessageType =
            entries.firstOrNull { it.name.equals(raw, ignoreCase = true) } ?: TEXT
    }
}

enum class MessageStatus {
    SENT,
    DELIVERED,
    READ;

    companion object {
        fun fromRaw(raw: String?): MessageStatus =
            entries.firstOrNull { it.name.equals(raw, ignoreCase = true) } ?: SENT
    }
}

@Keep
@IgnoreExtraProperties
data class UserProfile(
    @DocumentId val id: String = "",
    val userId: String = "",
    val email: String = "",
    val displayName: String = "",
    val username: String = "",
    @get:PropertyName("isDiscoverable")
    @set:PropertyName("isDiscoverable")
    var isDiscoverable: Boolean = false,
    val bio: String = "Disponível no ZapChat",
    val avatarUrl: String? = null,
    val online: Boolean = false,
    val showOnlineStatus: Boolean = true,
    val fcmToken: String? = null,
    @ServerTimestamp val lastSeenAt: Timestamp? = null,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class PresenceEntry(
    @DocumentId val id: String = "",
    val userId: String = "",
    val displayName: String = "",
    val bio: String = "",
    val avatarUrl: String? = null,
    val online: Boolean = false,
    val showOnlineStatus: Boolean = true,
    @ServerTimestamp val lastSeenAt: Timestamp? = null,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class UsernameEntry(
    @DocumentId val id: String = "",
    val userId: String = "",
    val username: String = "",
    val displayName: String = "",
    val nameSearchTokens: List<String> = emptyList(),
    val bio: String = "",
    val avatarUrl: String? = null,
    @get:PropertyName("isDiscoverable")
    @set:PropertyName("isDiscoverable")
    var isDiscoverable: Boolean = false,
    @ServerTimestamp val createdAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class SavedContact(
    @DocumentId val id: String = "",
    val contactUid: String = "",
    val displayName: String = "",
    val bio: String = "",
    val avatarUrl: String? = null,
    val username: String = "",
    val emailHash: String = "",
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class Conversation(
    @DocumentId val id: String = "",
    val participantUids: List<String> = emptyList(),
    val participantNames: Map<String, String> = emptyMap(),
    val participantAvatars: Map<String, String> = emptyMap(),
    val groupName: String = "",
    val groupDescription: String = "",
    val createdBy: String = "",
    val adminUids: List<String> = emptyList(),
    @get:PropertyName("isGroup")
    @set:PropertyName("isGroup")
    var isGroup: Boolean = false,
    val backgroundColor: Long = 0L,
    val lastMessage: String = "",
    val lastMessageType: String = MessageType.TEXT.name,
    val lastMessageSenderId: String = "",
    @ServerTimestamp val lastMessageAt: Timestamp? = null,
    val typingUserIds: List<String> = emptyList(),
    val unreadCounts: Map<String, Long> = emptyMap(),
    val hiddenFor: List<String> = emptyList(),
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
) {
    @get:Exclude
    val isGroupConversation: Boolean
        get() = isGroup || groupName.isNotBlank() || participantUids.size > 2

    fun otherParticipantUid(currentUserId: String): String =
        if (isGroupConversation) "" else participantUids.firstOrNull { it != currentUserId } ?: ""

    fun otherDisplayName(currentUserId: String): String {
        if (isGroupConversation && groupName.isNotBlank()) return groupName
        val otherUid = otherParticipantUid(currentUserId)
        return participantNames[otherUid].orEmpty()
            .takeUnless { it.equals("Você", ignoreCase = true) || it.equals("You", ignoreCase = true) }
            ?.ifBlank { null }
            ?: "Contato ZapChat"
    }

    fun otherAvatarUrl(currentUserId: String): String? {
        val otherUid = otherParticipantUid(currentUserId)
        return participantAvatars[otherUid]?.takeIf { it.isNotBlank() }
    }

    fun unreadCountFor(userId: String): Int =
        (unreadCounts[userId] as? Number)?.toInt() ?: 0

    fun isOtherTyping(currentUserId: String): Boolean {
        val otherUid = otherParticipantUid(currentUserId)
        return otherUid.isNotBlank() && typingUserIds.contains(otherUid)
    }
}

@Keep
@IgnoreExtraProperties
data class Message(
    @DocumentId val id: String = "",
    val conversationId: String = "",
    val senderId: String = "",
    val participantUids: List<String> = emptyList(),
    val content: String = "",
    val mediaUrl: String? = null,
    val mediaName: String? = null,
    val replyToMessageId: String = "",
    val replyToSenderId: String = "",
    val replyToContent: String = "",
    val messageType: String = MessageType.TEXT.name,
    val status: String = MessageStatus.SENT.name,
    val deleted: Boolean = false,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
) {
    @get:Exclude
    val resolvedType: MessageType get() = MessageType.fromRaw(messageType)
    @get:Exclude
    val resolvedStatus: MessageStatus get() = MessageStatus.fromRaw(status)
}
