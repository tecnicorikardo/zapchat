package com.example.features.contacts

import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.core.model.SavedContact
import com.example.core.model.UiState
import com.example.core.model.UserProfile
import com.example.features.chats.ChatRepository
import com.google.firebase.firestore.FirebaseFirestoreException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

class ContactsViewModel(
    private val repository: ChatRepository,
    val currentUserId: String
) : ViewModel() {

    private val _searchQuery = MutableStateFlow("")
    val searchQuery = _searchQuery.asStateFlow()

    private val _searchResults = MutableStateFlow<List<SavedContact>>(emptyList())
    val searchResults = _searchResults.asStateFlow()

    private val _isSearching = MutableStateFlow(false)
    val isSearching = _isSearching.asStateFlow()

    private val _hasSearched = MutableStateFlow(false)
    val hasSearched = _hasSearched.asStateFlow()

    private val _searchError = MutableStateFlow<String?>(null)
    val searchError = _searchError.asStateFlow()

    private val _errorMessage = MutableStateFlow<String?>(null)
    val errorMessage = _errorMessage.asStateFlow()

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

    val savedContactsState: StateFlow<UiState<List<SavedContact>>> =
        repository.observeSavedContacts(currentUserId)
            .map<List<SavedContact>, UiState<List<SavedContact>>> { UiState.Success(it) }
            .catch { error ->
                val firestoreError = generateSequence(error) { it.cause }
                    .filterIsInstance<FirebaseFirestoreException>()
                    .firstOrNull()
                if (firestoreError == null && error is CancellationException) throw error
                val rootError = firestoreError ?: error
                Log.w("ContactsVM", "Error observing contacts", rootError)
                emit(UiState.Error(rootError.localizedMessage ?: "Erro ao carregar contatos"))
            }
            .stateIn(
                scope = viewModelScope,
                started = SharingStarted.WhileSubscribed(5000L),
                initialValue = UiState.Loading
            )

    fun onQueryChanged(value: String) {
        _searchQuery.value = value
        _searchResults.value = emptyList()
        _hasSearched.value = false
        _searchError.value = null
    }

    fun executeSearch() {
        val query = _searchQuery.value.trim()
        if (query.isBlank()) return
        viewModelScope.launch {
            _isSearching.value = true
            _searchResults.value = emptyList()
            _hasSearched.value = false
            _searchError.value = null
            _errorMessage.value = null
            val result = repository.searchUsers(query)
            result.onSuccess { list ->
                _searchResults.value = list
                _hasSearched.value = true
            }.onFailure { err ->
                _searchError.value = err.localizedMessage ?: "Erro na busca."
                _hasSearched.value = true
            }
            _isSearching.value = false
        }
    }

    fun startChatWith(contact: SavedContact, onConversationReady: (String) -> Unit) {
        val profile = currentProfile.value ?: UserProfile(userId = currentUserId, displayName = "Você")
        viewModelScope.launch {
            _errorMessage.value = null
            val result = repository.startOrGetConversation(profile, contact)
            result.onSuccess { convId ->
                onConversationReady(convId)
            }.onFailure { err ->
                _errorMessage.value = err.localizedMessage ?: "Não foi possível abrir conversa."
            }
        }
    }

    fun createGroup(name: String, contacts: List<SavedContact>, onConversationReady: (String) -> Unit) {
        val profile = currentProfile.value ?: UserProfile(userId = currentUserId, displayName = "Usuário ZapChat")
        viewModelScope.launch {
            val result = repository.createGroupConversation(profile, contacts, name)
            result.onSuccess(onConversationReady).onFailure { error ->
                _errorMessage.value = error.localizedMessage ?: "Não foi possível criar o grupo."
            }
        }
    }

    fun clearError() {
        _errorMessage.value = null
    }
}
