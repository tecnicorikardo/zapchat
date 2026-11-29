package com.example.features.profile

import android.net.Uri
import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.core.model.UiState
import com.example.core.model.UserProfile
import com.example.features.chats.ChatRepository
import com.example.features.media.MediaService
import com.google.firebase.firestore.FirebaseFirestoreException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

class ProfileViewModel(
    private val repository: ChatRepository,
    private val mediaService: MediaService,
    val currentUserId: String
) : ViewModel() {

    private val _isSaving = MutableStateFlow(false)
    val isSaving = _isSaving.asStateFlow()

    private val _feedbackMessage = MutableStateFlow<String?>(null)
    val feedbackMessage = _feedbackMessage.asStateFlow()

    private val _discoverability = MutableStateFlow<Boolean?>(null)
    val discoverability = _discoverability.asStateFlow()

    private val _isTestingNotification = MutableStateFlow(false)
    val isTestingNotification = _isTestingNotification.asStateFlow()

    private val _notificationTestResult = MutableStateFlow<String?>(null)
    val notificationTestResult = _notificationTestResult.asStateFlow()

    val profileState: StateFlow<UiState<UserProfile?>> =
        repository.observeProfile(currentUserId)
            .map<UserProfile?, UiState<UserProfile?>> { UiState.Success(it) }
            .catch { error ->
                val firestoreError = generateSequence(error) { it.cause }
                    .filterIsInstance<FirebaseFirestoreException>()
                    .firstOrNull()
                if (firestoreError == null && error is CancellationException) throw error
                val rootError = firestoreError ?: error
                Log.w("ProfileVM", "Error observing profile", rootError)
                emit(UiState.Error(rootError.localizedMessage ?: "Erro ao carregar perfil"))
            }
            .stateIn(
                scope = viewModelScope,
                started = SharingStarted.WhileSubscribed(5000L),
                initialValue = UiState.Loading
            )

    init {
        viewModelScope.launch {
            profileState.collect { state ->
                if (_discoverability.value == null) {
                    val profile = (state as? UiState.Success)?.data
                    if (profile != null) _discoverability.value = profile.isDiscoverable
                }
            }
        }
    }

    fun onDiscoverabilityChanged(enabled: Boolean) {
        _discoverability.value = enabled
    }

    fun sendNotificationTest() {
        if (_isTestingNotification.value) return
        viewModelScope.launch {
            _isTestingNotification.value = true
            _notificationTestResult.value = "Enviando notificação de teste..."
            val result = repository.sendNotificationTest()
            _notificationTestResult.value = result.fold(
                onSuccess = { "Solicitação aceita. Verifique a notificação neste aparelho." },
                onFailure = { "Falha no teste: ${it.localizedMessage ?: "erro desconhecido"}" }
            )
            _feedbackMessage.value = _notificationTestResult.value
            _isTestingNotification.value = false
        }
    }

    fun saveProfile(
        email: String,
        displayName: String,
        username: String,
        bio: String,
        avatarUrl: String?,
        showOnlineStatus: Boolean,
        isDiscoverable: Boolean
    ) {
        viewModelScope.launch {
            _isSaving.value = true
            _feedbackMessage.value = null
            val result = repository.updateProfile(
                email = email,
                displayName = displayName,
                username = username,
                bio = bio,
                avatarUrl = avatarUrl,
                showOnlineStatus = showOnlineStatus,
                isDiscoverable = isDiscoverable
            )
            _feedbackMessage.value = if (result.isSuccess) {
                _discoverability.value = isDiscoverable
                "Perfil atualizado com sucesso!"
            } else {
                result.exceptionOrNull()?.localizedMessage ?: "Erro ao atualizar perfil."
            }
            _isSaving.value = false
        }
    }

    fun uploadAvatarAndSave(
        uri: Uri,
        email: String,
        displayName: String,
        username: String,
        bio: String,
        showOnlineStatus: Boolean,
        isDiscoverable: Boolean
    ) {
        viewModelScope.launch {
            _isSaving.value = true
            _feedbackMessage.value = null
            val upload = mediaService.prepareAndUploadImage(
                uri = uri,
                bucket = "avatars",
                folder = currentUserId
            )
            upload.onSuccess { media ->
                val result = repository.updateProfile(
                    email = email,
                    displayName = displayName,
                    username = username,
                    bio = bio,
                    avatarUrl = media.url,
                    showOnlineStatus = showOnlineStatus,
                    isDiscoverable = isDiscoverable
                )
                _feedbackMessage.value = if (result.isSuccess) {
                    _discoverability.value = isDiscoverable
                    "Foto e perfil atualizados!"
                } else {
                    result.exceptionOrNull()?.localizedMessage ?: "Erro ao salvar foto."
                }
            }.onFailure { err ->
                _feedbackMessage.value = err.localizedMessage ?: "Falha ao processar imagem."
            }
            _isSaving.value = false
        }
    }

    suspend fun prepareSignOut() {
        repository.setOnlineStatus(online = false, clearFcm = true)
    }

    fun clearFeedback() {
        _feedbackMessage.value = null
    }
}
