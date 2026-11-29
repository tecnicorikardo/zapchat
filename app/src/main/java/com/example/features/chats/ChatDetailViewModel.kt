package com.example.features.chats

import android.net.Uri
import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.core.model.Conversation
import com.example.core.model.Message
import com.example.core.model.MessageType
import com.example.core.model.PresenceEntry
import com.example.core.model.UiState
import com.example.core.model.UserProfile
import com.example.core.model.SavedContact
import com.example.core.supabase.SupabaseService
import com.example.features.media.MediaService
import com.google.firebase.firestore.FirebaseFirestoreException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

class ChatDetailViewModel(
    private val repository: ChatRepository,
    private val mediaService: MediaService,
    private val supabaseService: SupabaseService,
    private val currentUserId: String,
    private val conversationId: String
) : ViewModel() {

    private val _composerText = MutableStateFlow("")
    val composerText = _composerText.asStateFlow()

    private val _isSendingMedia = MutableStateFlow(false)
    val isSendingMedia = _isSendingMedia.asStateFlow()

    private val _replyTarget = MutableStateFlow<Message?>(null)
    val replyTarget = _replyTarget.asStateFlow()

    private val _isSendingMessage = MutableStateFlow(false)
    val isSendingMessage = _isSendingMessage.asStateFlow()

    private val _actionError = MutableStateFlow<String?>(null)
    val actionError = _actionError.asStateFlow()

    private var typingResetJob: Job? = null

    val currentProfile: StateFlow<UserProfile?> = repository.observeProfile(currentUserId)
        .catch { error ->
            val firestoreError = generateSequence(error) { it.cause }
                .filterIsInstance<FirebaseFirestoreException>()
                .firstOrNull()
            if (firestoreError == null && error is CancellationException) throw error
        }
        .stateIn(
            scope = viewModelScope,
            started = SharingStarted.WhileSubscribed(5000L),
            initialValue = null
        )

    val savedContacts: StateFlow<List<SavedContact>> = repository.observeSavedContacts(currentUserId)
        .catch { error ->
            if (error is CancellationException) throw error
            Log.w("ChatDetailVM", "Could not load saved contacts for group management", error)
            emit(emptyList())
        }
        .stateIn(
            scope = viewModelScope,
            started = SharingStarted.WhileSubscribed(5000L),
            initialValue = emptyList()
        )

    val conversation: StateFlow<Conversation?> = repository.observeConversation(currentUserId, conversationId)
        .catch { error ->
            val firestoreError = generateSequence(error) { it.cause }
                .filterIsInstance<FirebaseFirestoreException>()
                .firstOrNull()
            if (firestoreError == null && error is CancellationException) throw error
            Log.w("ChatDetailVM", "Error observing conversation", firestoreError ?: error)
        }
        .stateIn(
            scope = viewModelScope,
            started = SharingStarted.WhileSubscribed(5000L),
            initialValue = null
        )

    val otherPresence: StateFlow<PresenceEntry?> = conversation
        .map { it?.otherParticipantUid(currentUserId).orEmpty() }
        .flatMapLatest { otherUid ->
            if (otherUid.isBlank()) flowOf(null)
            else repository.observeContactPresence(currentUserId, otherUid)
        }
        .catch { error ->
            val firestoreError = generateSequence(error) { it.cause }
                .filterIsInstance<FirebaseFirestoreException>()
                .firstOrNull()
            if (firestoreError == null && error is CancellationException) throw error
        }
        .stateIn(
            scope = viewModelScope,
            started = SharingStarted.WhileSubscribed(5000L),
            initialValue = null
        )

    val messagesState: StateFlow<UiState<List<Message>>> = repository.observeMessages(currentUserId, conversationId)
        .map<List<Message>, UiState<List<Message>>> { UiState.Success(it) }
        .catch { error ->
            val firestoreError = generateSequence(error) { it.cause }
                .filterIsInstance<FirebaseFirestoreException>()
                .firstOrNull()
            if (firestoreError == null && error is CancellationException) throw error
            val rootError = firestoreError ?: error
            Log.w("ChatDetailVM", "Error observing messages", rootError)
            emit(UiState.Error(rootError.localizedMessage ?: "Erro ao carregar mensagens"))
        }
        .stateIn(
            scope = viewModelScope,
            started = SharingStarted.WhileSubscribed(5000L),
            initialValue = UiState.Loading
        )

    init {
        // Subscribe to Supabase Realtime channel when Supabase secrets are configured
        viewModelScope.launch {
            supabaseService.observeRealtimeChanges(conversationId).collect {
                // Realtime events received cleanly alongside Firestore snapshot listeners
            }
        }
        // Automatically mark incoming messages as read when chat is open
        viewModelScope.launch {
            combine(conversation, messagesState) { conv, state ->
                conv to (state as? UiState.Success)?.data
            }.collect { (conv, msgs) ->
                if (conv != null && msgs != null) {
                    repository.markConversationRead(conv, msgs)
                }
            }
        }
    }

    fun onComposerTextChanged(newText: String) {
        _composerText.value = newText
        val conv = conversation.value ?: return
        typingResetJob?.cancel()
        if (newText.isNotBlank()) {
            viewModelScope.launch { repository.setTypingStatus(conv, true) }
            typingResetJob = viewModelScope.launch {
                delay(2500L)
                repository.setTypingStatus(conv, false)
            }
        } else {
            viewModelScope.launch { repository.setTypingStatus(conv, false) }
        }
    }

    fun sendTextMessage() {
        val text = _composerText.value.trim()
        val conv = conversation.value ?: return
        val profile = currentProfile.value ?: UserProfile(userId = currentUserId, displayName = "Você")
        if (text.isBlank() || _isSendingMessage.value) return

        _isSendingMessage.value = true
        typingResetJob?.cancel()

        viewModelScope.launch {
            try {
                val result = repository.sendMessage(
                    conversation = conv,
                    currentProfile = profile,
                    content = text,
                    messageType = MessageType.TEXT,
                    replyTo = _replyTarget.value
                )
                if (result.isFailure) {
                    _actionError.value = result.exceptionOrNull()?.localizedMessage ?: "Falha ao enviar mensagem."
                } else {
                    if (_composerText.value.trim() == text) _composerText.value = ""
                    _replyTarget.value = null
                }
            } finally {
                _isSendingMessage.value = false
            }
        }
    }

    fun replyTo(message: Message?) {
        _replyTarget.value = message
    }

    fun updateBackground(color: Long) {
        viewModelScope.launch {
            repository.updateConversationBackground(conversationId, color).onFailure { error ->
                _actionError.value = error.localizedMessage ?: "Não foi possível alterar o fundo da conversa."
            }
        }
    }

    fun updateGroupInfo(name: String, description: String) {
        viewModelScope.launch {
            repository.updateGroupInfo(conversationId, name, description).onFailure { error ->
                _actionError.value = error.localizedMessage ?: "Não foi possível atualizar o grupo."
            }
        }
    }

    fun addGroupMembers(contacts: List<SavedContact>) {
        viewModelScope.launch {
            repository.addGroupMembers(conversationId, contacts).onFailure { error ->
                _actionError.value = error.localizedMessage ?: "Não foi possível adicionar as pessoas."
            }
        }
    }

    fun removeGroupMember(memberUid: String) {
        viewModelScope.launch {
            repository.removeGroupMember(conversationId, memberUid).onFailure { error ->
                _actionError.value = error.localizedMessage ?: "Não foi possível remover a pessoa."
            }
        }
    }

    fun promoteGroupAdmin(memberUid: String, promote: Boolean) {
        viewModelScope.launch {
            repository.promoteGroupAdmin(conversationId, memberUid, promote).onFailure { error ->
                _actionError.value = error.localizedMessage ?: "Não foi possível atualizar a administração."
            }
        }
    }

    fun leaveGroup(onLeft: () -> Unit) {
        viewModelScope.launch {
            repository.leaveGroup(conversationId).onSuccess { onLeft() }.onFailure { error ->
                _actionError.value = error.localizedMessage ?: "Não foi possível sair do grupo."
            }
        }
    }

    fun sendImage(uri: Uri) {
        val conv = conversation.value ?: return
        val profile = currentProfile.value ?: UserProfile(userId = currentUserId, displayName = "Você")
        viewModelScope.launch {
            _isSendingMedia.value = true
            val upload = mediaService.prepareAndUploadImage(
                uri = uri,
                bucket = "chat-media",
                folder = conversationId
            )
            upload.onSuccess { media ->
                val result = repository.sendMessage(
                    conversation = conv,
                    currentProfile = profile,
                    content = _composerText.value.trim(),
                    messageType = MessageType.IMAGE,
                    mediaUrl = media.url,
                    mediaName = media.fileName
                )
                _composerText.value = ""
                if (result.isFailure) {
                    _actionError.value = result.exceptionOrNull()?.localizedMessage ?: "Falha ao enviar imagem."
                }
            }.onFailure { err ->
                _actionError.value = err.localizedMessage ?: "Erro ao preparar imagem."
            }
            _isSendingMedia.value = false
        }
    }

    fun sendFile(uri: Uri) {
        val conv = conversation.value ?: return
        val profile = currentProfile.value ?: UserProfile(userId = currentUserId, displayName = "Você")
        viewModelScope.launch {
            _isSendingMedia.value = true
            val upload = mediaService.prepareAndUploadFile(uri, conversationId)
            upload.onSuccess { media ->
                val result = repository.sendMessage(
                    conversation = conv,
                    currentProfile = profile,
                    content = media.fileName,
                    messageType = MessageType.FILE,
                    mediaUrl = media.url,
                    mediaName = media.fileName
                )
                if (result.isFailure) {
                    _actionError.value = result.exceptionOrNull()?.localizedMessage ?: "Falha ao enviar arquivo."
                }
            }.onFailure { err ->
                _actionError.value = err.localizedMessage ?: "Erro ao preparar arquivo."
            }
            _isSendingMedia.value = false
        }
    }

    fun deleteMessage(messageId: String) {
        viewModelScope.launch {
            val result = repository.deleteMessage(conversationId, messageId)
            if (result.isFailure) {
                _actionError.value = result.exceptionOrNull()?.localizedMessage ?: "Não foi possível apagar a mensagem."
            }
        }
    }

    fun clearError() {
        _actionError.value = null
    }
}
