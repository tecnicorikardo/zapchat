package com.example.features.chats

import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.core.model.Conversation
import com.example.core.model.UiState
import com.example.core.model.UserProfile
import com.google.firebase.firestore.FirebaseFirestoreException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

class ChatListViewModel(
    private val repository: ChatRepository,
    val currentUserId: String
) : ViewModel() {

    private val _searchQuery = MutableStateFlow("")
    val searchQuery = _searchQuery.asStateFlow()

    val currentProfile: StateFlow<UserProfile?> = repository.observeProfile(currentUserId)
        .catch { error ->
            val firestoreError = generateSequence(error) { it.cause }
                .filterIsInstance<FirebaseFirestoreException>()
                .firstOrNull()
            if (firestoreError == null && error is CancellationException) throw error
            Log.w(TAG, "Profile stream warning", firestoreError ?: error)
        }
        .stateIn(
            scope = viewModelScope,
            started = SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS),
            initialValue = null
        )

    val contactNames: StateFlow<Map<String, String>> = repository.observeSavedContacts(currentUserId)
        .map { contacts -> contacts.associate { it.contactUid to it.displayName } }
        .catch { error ->
            if (error is CancellationException) throw error
            Log.w(TAG, "Saved contact names could not be loaded", error)
            emit(emptyMap())
        }
        .stateIn(
            scope = viewModelScope,
            started = SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS),
            initialValue = emptyMap()
        )

    private val rawConversations: StateFlow<UiState<List<Conversation>>> =
        repository.observeConversations(currentUserId)
            .map<List<Conversation>, UiState<List<Conversation>>> { UiState.Success(it) }
            .catch { error ->
                val firestoreError = generateSequence(error) { it.cause }
                    .filterIsInstance<FirebaseFirestoreException>()
                    .firstOrNull()
                if (firestoreError == null && error is CancellationException) throw error
                val rootError = firestoreError ?: error
                Log.w(TAG, "Error observing conversations", rootError)
                emit(UiState.Error(rootError.localizedMessage ?: "Erro ao carregar conversas"))
            }
            .stateIn(
                scope = viewModelScope,
                started = SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS),
                initialValue = UiState.Loading
            )

    val uiState: StateFlow<UiState<List<Conversation>>> =
        combine(rawConversations, _searchQuery) { state, query ->
            when (state) {
                is UiState.Success -> {
                    val q = query.trim().lowercase()
                    if (q.isEmpty()) {
                        state
                    } else {
                        val filtered = state.data.filter { conv ->
                            conv.otherDisplayName(currentUserId).lowercase().contains(q) ||
                                conv.lastMessage.lowercase().contains(q)
                        }
                        UiState.Success(filtered)
                    }
                }
                else -> state
            }
        }.stateIn(
            scope = viewModelScope,
            started = SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS),
            initialValue = UiState.Loading
        )

    fun onSearchQueryChanged(query: String) {
        _searchQuery.value = query
    }

    fun syncProfileOnStart(fcmToken: String?) {
        viewModelScope.launch {
            repository.ensureProfileSynced(fcmToken)
        }
    }

    suspend fun hideConversation(conversationId: String): Result<Unit> =
        repository.hideConversation(conversationId)

    fun restoreConversation(conversationId: String) {
        viewModelScope.launch {
            repository.restoreConversation(conversationId)
        }
    }

    private companion object {
        const val TAG = "ChatListVM"
        const val STOP_TIMEOUT_MILLIS = 5000L
    }
}
