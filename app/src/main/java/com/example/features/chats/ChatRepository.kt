package com.example.features.chats

import android.content.Context
import android.util.Log
import com.example.R
import com.example.core.firebase.ConversationIdUtil
import com.example.core.firebase.OperationType
import com.example.core.firebase.handleFirestoreError
import com.example.core.model.Conversation
import com.example.core.model.Message
import com.example.core.model.MessageStatus
import com.example.core.model.MessageType
import com.example.core.model.PresenceEntry
import com.example.core.model.SavedContact
import com.example.core.model.UsernameEntry
import com.example.core.model.UserProfile
import com.example.core.supabase.SupabaseService
import com.example.core.util.NameSearchUtil
import com.example.core.util.UsernameUtil
import com.google.firebase.Firebase
import com.google.firebase.Timestamp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.auth
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.SetOptions
import com.google.firebase.firestore.Source
import com.google.firebase.firestore.snapshots
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.tasks.await

class ChatRepository(
    private val db: FirebaseFirestore,
    private val supabaseService: SupabaseService = SupabaseService(),
    private val auth: FirebaseAuth = Firebase.auth
) {
    constructor(context: Context) : this(
        db = FirebaseFirestore.getInstance(
            context.applicationContext.getString(R.string.firestore_database_id)
        )
    )

    private fun requireUserId(): String =
        auth.currentUser?.uid
            ?: throw IllegalStateException("Usuário precisa estar autenticado antes de acessar o banco.")

    fun observeProfile(userId: String): Flow<UserProfile?> = flow {
        if (userId.isBlank()) return@flow
        val path = "users/$userId"
        emitAll(
            db.collection("users").document(userId)
                .snapshots()
                .map { snapshot ->
                    snapshot.toObject(
                        UserProfile::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    )
                }
                .catch { error ->
                    unwrapAndLogFlowError(error, OperationType.GET, path, userId)
                }
        )
    }

    fun observeConversations(userId: String): Flow<List<Conversation>> = flow {
        if (userId.isBlank()) return@flow
        val path = "conversations"
        emitAll(
            db.collection(path)
                .whereArrayContains("participantUids", userId)
                .snapshots()
                .map { snapshot ->
                    snapshot.toObjects(
                        Conversation::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    ).filterNot { userId in it.hiddenFor }
                        .sortedByDescending { it.lastMessageAt ?: it.createdAt ?: Timestamp(0, 0) }
                }
                .catch { error ->
                    unwrapAndLogFlowError(error, OperationType.LIST, path, userId)
                }
        )
    }

    fun observeMessages(userId: String, conversationId: String): Flow<List<Message>> = flow {
        if (userId.isBlank() || conversationId.isBlank()) return@flow
        val path = "conversations/$conversationId/messages"
        emitAll(
            db.collection("conversations")
                .document(conversationId)
                .collection("messages")
                .whereArrayContains("participantUids", userId)
                .snapshots()
                .map { snapshot ->
                    snapshot.toObjects(
                        Message::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    ).sortedBy { it.createdAt ?: Timestamp(0, 0) }
                }
                .catch { error ->
                    unwrapAndLogFlowError(error, OperationType.LIST, path, userId)
                }
        )
    }

    fun observeConversation(userId: String, conversationId: String): Flow<Conversation?> = flow {
        if (userId.isBlank() || conversationId.isBlank()) return@flow
        val path = "conversations/$conversationId"
        emitAll(
            db.collection("conversations")
                .document(conversationId)
                .snapshots()
                .map { snapshot ->
                    snapshot.toObject(
                        Conversation::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    )
                }
                .catch { error ->
                    unwrapAndLogFlowError(error, OperationType.GET, path, userId)
                }
        )
    }

    fun observeSavedContacts(userId: String): Flow<List<SavedContact>> = flow {
        if (userId.isBlank()) return@flow
        val path = "users/$userId/contacts"
        emitAll(
            db.collection("users").document(userId).collection("contacts")
                .snapshots()
                .map { snapshot ->
                    snapshot.toObjects(
                        SavedContact::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    ).sortedBy { it.displayName.lowercase() }
                }
                .catch { error ->
                    unwrapAndLogFlowError(error, OperationType.LIST, path, userId)
                }
        )
    }

    suspend fun ensureProfileSynced(fcmToken: String? = null): Result<UserProfile> {
        val currentUser = auth.currentUser
            ?: return Result.failure(IllegalStateException("Usuário não autenticado."))
        val uid = currentUser.uid
        val email = currentUser.email.orEmpty().ifBlank { "$uid@zapchat.local" }
        val fallbackName = currentUser.displayName?.takeIf { it.isNotBlank() }
            ?: "Usuário ZapChat"
        val fallbackAvatar = currentUser.photoUrl?.toString()?.take(980)

        return try {
            val userRef = db.collection("users").document(uid)
            val presenceRef = db.collection("presence").document(uid)
            val profile = db.runTransaction { transaction ->
                val existing = transaction.get(userRef)
                val username = existing.getString("username")
                    ?.let(UsernameUtil::normalize)
                    ?.takeIf(UsernameUtil::isValid)
                    ?: UsernameUtil.generatedFor(uid)
                val usernameRef = db.collection("usernames").document(username)
                val existingUsername = transaction.get(usernameRef)
                val existingPresence = transaction.get(presenceRef)

                if (existingUsername.exists() && existingUsername.getString("userId") != uid) {
                    throw IllegalStateException("O nome de usuário reservado precisa ser alterado.")
                }

                val displayName = existing.getString("displayName")
                    ?.ifBlank { fallbackName }
                    ?.take(80) ?: fallbackName.take(80)
                val bio = existing.getString("bio") ?: "Disponível no ZapChat"
                val avatarUrl = existing.getString("avatarUrl") ?: fallbackAvatar
                val showOnline = existing.getBoolean("showOnlineStatus") ?: true
                val isDiscoverable = existing.getBoolean("isDiscoverable") ?: false
                val now = FieldValue.serverTimestamp()

                if (existing.exists()) {
                    val updates = mutableMapOf<String, Any>(
                        "username" to username,
                        "isDiscoverable" to isDiscoverable,
                        "displayName" to displayName,
                        "bio" to bio,
                        "online" to true,
                        "lastSeenAt" to now,
                        "updatedAt" to now
                    )
                    if (avatarUrl != null) updates["avatarUrl"] = avatarUrl.take(1000)
                    if (!fcmToken.isNullOrBlank()) updates["fcmToken"] = fcmToken.take(512)
                    transaction.update(userRef, updates)
                } else {
                    val userData = mutableMapOf<String, Any>(
                        "userId" to uid,
                        "email" to email.take(254),
                        "displayName" to displayName,
                        "username" to username,
                        "isDiscoverable" to isDiscoverable,
                        "bio" to bio,
                        "online" to true,
                        "showOnlineStatus" to showOnline,
                        "lastSeenAt" to now,
                        "createdAt" to now,
                        "updatedAt" to now
                    )
                    if (avatarUrl != null) userData["avatarUrl"] = avatarUrl.take(1000)
                    if (!fcmToken.isNullOrBlank()) userData["fcmToken"] = fcmToken.take(512)
                    transaction.set(userRef, userData)
                }

                val usernameData = mutableMapOf<String, Any>(
                    "userId" to uid,
                    "username" to username,
                    "displayName" to displayName,
                    "nameSearchTokens" to NameSearchUtil.searchableTokens(displayName),
                    "bio" to bio.take(200),
                    "isDiscoverable" to isDiscoverable
                )
                if (avatarUrl != null) usernameData["avatarUrl"] = avatarUrl.take(1000)
                if (!existingUsername.exists()) usernameData["createdAt"] = now
                transaction.set(usernameRef, usernameData, SetOptions.merge())

                val presenceData = mutableMapOf<String, Any>(
                    "userId" to uid,
                    "displayName" to displayName,
                    "bio" to bio.take(200),
                    "online" to true,
                    "showOnlineStatus" to showOnline,
                    "lastSeenAt" to now,
                    "updatedAt" to now
                )
                if (avatarUrl != null) presenceData["avatarUrl"] = avatarUrl.take(1000)
                if (!existingPresence.exists()) presenceData["createdAt"] = now
                transaction.set(presenceRef, presenceData, SetOptions.merge())

                UserProfile(
                    id = uid,
                    userId = uid,
                    email = email,
                    displayName = displayName,
                    username = username,
                    isDiscoverable = isDiscoverable,
                    bio = bio,
                    avatarUrl = avatarUrl,
                    online = true,
                    showOnlineStatus = showOnline,
                    fcmToken = fcmToken
                )
            }.await()

            currentUser.getIdToken(false).await().token?.let { idToken ->
                supabaseService.upsertProfile(idToken).onFailure { error ->
                    Log.w("ChatRepository", "Supabase profile sync deferred", error)
                }
            }

            Result.success(profile)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, "users/$uid")
            Result.failure(e)
        }
    }

    suspend fun sendNotificationTest(): Result<Unit> {
        val currentUser = auth.currentUser
            ?: return Result.failure(IllegalStateException("Usuário não autenticado."))
        return try {
            val token = currentUser.getIdToken(false).await().token
                ?: throw IllegalStateException("Não foi possível validar sua sessão. Entre novamente.")
            supabaseService.sendTestPush(token)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun searchUsers(query: String): Result<List<SavedContact>> {
        val trimmedQuery = query.trim()
        if (trimmedQuery.isBlank()) return Result.success(emptyList())
        if (trimmedQuery.length > 80) {
            return Result.failure(IllegalArgumentException("A busca deve ter no máximo 80 caracteres."))
        }

        val username = UsernameUtil.normalize(trimmedQuery)
        val nameTokens = NameSearchUtil.queryTokens(trimmedQuery)
        if (nameTokens.size > 4) {
            return Result.failure(IllegalArgumentException("Busque por até quatro partes do nome."))
        }

        return try {
            val uid = requireUserId()
            val results = linkedMapOf<String, SavedContact>()

            fun toContact(entry: UsernameEntry): SavedContact? =
                entry.takeIf {
                    it.isDiscoverable && it.userId.isNotBlank() && it.userId != uid
                }?.let {
                    SavedContact(
                        id = it.userId,
                        contactUid = it.userId,
                        displayName = it.displayName,
                        bio = it.bio,
                        avatarUrl = it.avatarUrl,
                        username = it.username
                    )
                }

            val isUsernameQuery = UsernameUtil.isValid(username)
            var exactUsernameDocumentFound = false
            if (isUsernameQuery) {
                val snapshot = db.collection("usernames")
                    .document(username)
                    .get(Source.SERVER)
                    .await()
                exactUsernameDocumentFound = snapshot.exists()
                if (snapshot.exists()) {
                    val entry = snapshot.toObject(
                        UsernameEntry::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    ) ?: throw IllegalStateException(
                        "O documento do username existe, mas não pôde ser interpretado pelo app."
                    )
                    when {
                        entry.username != username -> throw IllegalStateException(
                            "O campo username do índice não corresponde ao ID do documento."
                        )
                        !entry.isDiscoverable -> throw IllegalStateException(
                            "O perfil existe, mas o índice informa que ele não está disponível para busca."
                        )
                        entry.userId.isBlank() -> throw IllegalStateException(
                            "O índice do perfil está sem userId."
                        )
                        entry.userId == uid -> throw IllegalStateException(
                            "O username pesquisado pertence à conta atualmente conectada."
                        )
                        else -> toContact(entry)?.let { results[it.contactUid] = it }
                    }
                }
            }

            var nameMatches: MutableMap<String, UsernameEntry>? = null
            for (token in nameTokens) {
                val snapshot = db.collection("usernames")
                    .whereEqualTo("isDiscoverable", true)
                    .whereArrayContains("nameSearchTokens", token)
                    .limit(30)
                    .get(Source.SERVER)
                    .await()
                val tokenMatches = snapshot.documents.mapNotNull { document ->
                    document.toObject(
                        UsernameEntry::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    )?.takeIf { it.isDiscoverable && it.userId.isNotBlank() && it.userId != uid }
                }.associateBy { it.userId }

                if (nameMatches == null) {
                    nameMatches = tokenMatches.toMutableMap()
                } else {
                    nameMatches.keys.retainAll(tokenMatches.keys)
                }
                if (nameMatches.isEmpty()) break
            }

            nameMatches?.values?.mapNotNull(::toContact)?.forEach {
                results.putIfAbsent(it.contactUid, it)
            }

            if (results.isEmpty() && isUsernameQuery && !exactUsernameDocumentFound) {
                return Result.failure(
                    IllegalStateException(
                        "O username não existe na coleção usernames do banco Firestore consultado pelo app."
                    )
                )
            }
            Result.success(results.values.toList())
        } catch (e: CancellationException) {
            throw e
        } catch (e: FirebaseFirestoreException) {
            handleFirestoreError(e, OperationType.LIST, "usernames")
            val message = when (e.code) {
                FirebaseFirestoreException.Code.PERMISSION_DENIED ->
                    "O Firestore negou a busca de usuários. Confira as regras de leitura da coleção usernames no banco usado pelo app."
                FirebaseFirestoreException.Code.FAILED_PRECONDITION ->
                    "O Firestore não tem o índice necessário para esta busca por nome."
                else -> e.localizedMessage ?: "Não foi possível buscar usuários."
            }
            Result.failure(IllegalStateException(message, e))
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.LIST, "usernames")
            Result.failure(e)
        }
    }

    suspend fun startOrGetConversation(
        currentProfile: UserProfile,
        targetContact: SavedContact
    ): Result<String> {
        var convPath = "conversations"
        return try {
            val uid = requireUserId()
            require(targetContact.contactUid.isNotBlank()) { "Contato inválido." }
            require(targetContact.contactUid != uid) { "Não é possível iniciar conversa consigo mesmo." }

            val conversationId = ConversationIdUtil.deterministicConversationId(uid, targetContact.contactUid)
            convPath = "conversations/$conversationId"
            val convRef = db.collection("conversations").document(conversationId)
            val snapshot = convRef.get().await()

            val sortedUids = listOf(uid, targetContact.contactUid).sorted()
            if (!snapshot.exists()) {
                val avatars = buildMap {
                    currentProfile.avatarUrl?.takeIf { it.isNotBlank() }?.let { put(uid, it.take(1000)) }
                    targetContact.avatarUrl?.takeIf { it.isNotBlank() }?.let { put(targetContact.contactUid, it.take(1000)) }
                }
                val payload = mapOf(
                    "participantUids" to sortedUids,
                    "participantNames" to mapOf(
                        uid to currentProfile.displayName.ifBlank { "Você" }.take(80),
                        targetContact.contactUid to targetContact.displayName.ifBlank { "Contato" }.take(80)
                    ),
                    "participantAvatars" to avatars,
                    "lastMessage" to "",
                    "lastMessageType" to MessageType.TEXT.name,
                    "lastMessageSenderId" to "",
                    "lastMessageAt" to FieldValue.serverTimestamp(),
                    "typingUserIds" to emptyList<String>(),
                    "unreadCounts" to mapOf(uid to 0L, targetContact.contactUid to 0L),
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
                convRef.set(payload).await()
            } else {
                val names = snapshot.get("participantNames") as? Map<*, *> ?: emptyMap<Any, Any>()
                val updatedNames = names.entries.associate { it.key.toString() to it.value.toString() }
                    .toMutableMap()
                    .apply {
                        put(uid, currentProfile.displayName.ifBlank { "Você" }.take(80))
                        put(targetContact.contactUid, targetContact.displayName.ifBlank { "Contato" }.take(80))
                    }
                convRef.update(
                    mapOf(
                        "participantNames" to updatedNames,
                        "hiddenFor" to FieldValue.arrayRemove(uid),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            }

            // Save contact into user's private contacts subcollection
            val contactRef = db.collection("users").document(uid)
                .collection("contacts").document(targetContact.contactUid)
            val contactSnapshot = contactRef.get().await()
            val contactMap = mutableMapOf<String, Any>(
                "contactUid" to targetContact.contactUid,
                "displayName" to targetContact.displayName.ifBlank { "Contato" }.take(80),
                "bio" to targetContact.bio.take(200),
                "username" to targetContact.username,
                "emailHash" to targetContact.emailHash.ifBlank { targetContact.contactUid },
                "updatedAt" to FieldValue.serverTimestamp()
            )
            targetContact.avatarUrl?.take(1000)?.let { contactMap["avatarUrl"] = it }
            if (!contactSnapshot.exists()) contactMap["createdAt"] = FieldValue.serverTimestamp()
            contactRef.set(contactMap, SetOptions.merge()).await()

            auth.currentUser?.getIdToken(false)?.await()?.token?.let { idToken ->
                supabaseService.upsertConversation(idToken, conversationId).onFailure { error ->
                    Log.w("ChatRepository", "Supabase conversation sync deferred", error)
                }
            }

            Result.success(conversationId)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, convPath)
            Result.failure(e)
        }
    }

    suspend fun createGroupConversation(
        currentProfile: UserProfile,
        contacts: List<SavedContact>,
        groupName: String
    ): Result<String> = try {
        val uid = requireUserId()
        val members = contacts.filter { it.contactUid.isNotBlank() && it.contactUid != uid }
            .distinctBy { it.contactUid }
        require(members.size >= 2) { "Selecione pelo menos duas pessoas para criar um grupo." }
        require(members.size <= 31) { "O grupo pode ter no máximo 32 participantes." }
        val cleanName = groupName.trim().take(60)
        require(cleanName.isNotBlank()) { "Informe o nome do grupo." }
        val participantIds = (members.map { it.contactUid } + uid).distinct().sorted()
        val conversationId = "group_${java.util.UUID.randomUUID().toString().replace("-", "")}"
        val names = members.associate { it.contactUid to it.displayName.take(80) }.toMutableMap()
        names[uid] = currentProfile.displayName.takeUnless { it.equals("Você", true) }
            ?.take(80)?.ifBlank { "Usuário ZapChat" } ?: "Usuário ZapChat"
        val avatars = members.mapNotNull { contact ->
            contact.avatarUrl?.takeIf { it.isNotBlank() }?.let { contact.contactUid to it.take(1000) }
        }.toMap().toMutableMap()
        currentProfile.avatarUrl?.takeIf { it.isNotBlank() }?.let { avatars[uid] = it.take(1000) }
        val unread = participantIds.associateWith { 0L }
        val now = FieldValue.serverTimestamp()
        db.collection("conversations").document(conversationId).set(
            mapOf(
                "participantUids" to participantIds,
                "participantNames" to names,
                "participantAvatars" to avatars,
                "groupName" to cleanName,
                "groupDescription" to "",
                "createdBy" to uid,
                "adminUids" to listOf(uid),
                "isGroup" to true,
                "backgroundColor" to 0L,
                "lastMessage" to "",
                "lastMessageType" to MessageType.TEXT.name,
                "lastMessageSenderId" to "",
                "lastMessageAt" to now,
                "typingUserIds" to emptyList<String>(),
                "unreadCounts" to unread,
                "createdAt" to now,
                "updatedAt" to now
            )
        ).await()
        Result.success(conversationId)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.CREATE, "conversations")
        Result.failure(e)
    }

    suspend fun updateGroupInfo(conversationId: String, name: String, description: String): Result<Unit> =
        mutateGroup(conversationId) { uid, data ->
            require(uid in data.stringList("adminUids")) { "Somente administradores podem editar as informações do grupo." }
            val cleanName = name.trim().take(60)
            require(cleanName.isNotBlank()) { "O nome do grupo não pode ficar vazio." }
            mapOf(
                "groupName" to cleanName,
                "groupDescription" to description.trim().take(500),
                "updatedAt" to FieldValue.serverTimestamp()
            )
        }

    suspend fun addGroupMembers(conversationId: String, contacts: List<SavedContact>): Result<Unit> =
        mutateGroup(conversationId) { uid, data ->
            require(uid in data.stringList("adminUids")) { "Somente administradores podem adicionar pessoas." }
            val participantIds = data.stringList("participantUids").toMutableSet()
            val additions = contacts.filter { it.contactUid.isNotBlank() && it.contactUid !in participantIds }
            require(participantIds.size + additions.size <= 32) { "O grupo atingiu o limite de 32 participantes." }
            additions.forEach { participantIds.add(it.contactUid) }
            val names = data.stringMap("participantNames").toMutableMap()
            val avatars = data.stringMap("participantAvatars").toMutableMap()
            val unread = data.longMap("unreadCounts").toMutableMap()
            additions.forEach { contact ->
                names[contact.contactUid] = contact.displayName.take(80).ifBlank { "Contato ZapChat" }
                contact.avatarUrl?.takeIf { it.isNotBlank() }?.let { avatars[contact.contactUid] = it.take(1000) }
                unread[contact.contactUid] = 0L
            }
            mapOf(
                "participantUids" to participantIds.toList().sorted(),
                "participantNames" to names,
                "participantAvatars" to avatars,
                "unreadCounts" to unread,
                "updatedAt" to FieldValue.serverTimestamp()
            )
        }

    suspend fun removeGroupMember(conversationId: String, memberUid: String): Result<Unit> =
        mutateGroup(conversationId) { uid, data ->
            require(uid in data.stringList("adminUids")) { "Somente administradores podem remover pessoas." }
            require(memberUid != uid) { "Para sair do grupo, use a opção Sair do grupo." }
            require(memberUid in data.stringList("participantUids")) { "A pessoa não está neste grupo." }
            data.withRemovedMember(memberUid)
        }

    suspend fun leaveGroup(conversationId: String): Result<Unit> = try {
        val uid = requireUserId()
        require(conversationId.isNotBlank()) { "Grupo inválido." }
        val ref = db.collection("conversations").document(conversationId)
        db.runTransaction { transaction ->
            val snapshot = transaction.get(ref)
            require(snapshot.exists()) { "Grupo não encontrado." }
            val data = snapshot.data.orEmpty()
            require(data["isGroup"] == true || !data.string("groupName").isNullOrBlank()) {
                "Esta conversa não é um grupo."
            }
            val participants = data.stringList("participantUids")
            require(uid in participants) { "Você não participa mais deste grupo." }
            val remaining = participants.filterNot { it == uid }
            require(remaining.isNotEmpty()) { "Não é possível sair porque você é a última pessoa do grupo." }
            
            // Allow leaving legacy groups (without createdBy/adminUids) - only remove own UID
            val isLegacyGroup = data.string("createdBy").isNullOrBlank() || 
                               data.stringList("adminUids").isEmpty()
            
            val removed = data.withRemovedMember(uid).toMutableMap()
            
            if (!isLegacyGroup) {
                // For modern groups, handle admin transfer if needed
                val admins = data.stringList("adminUids").filterNot { it == uid }.toMutableList()
                if (admins.isEmpty()) admins.add(remaining.first())
                removed["adminUids"] = admins
            }
            // For legacy groups, adminUids removal is already handled in withRemovedMember
            
            transaction.update(ref, removed)
            Unit
        }.await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.UPDATE, "conversations/$conversationId")
        Result.failure(e)
    }

    suspend fun promoteGroupAdmin(conversationId: String, memberUid: String, promote: Boolean): Result<Unit> =
        mutateGroup(conversationId) { uid, data ->
            require(uid in data.stringList("adminUids")) { "Somente administradores podem alterar administradores." }
            val participants = data.stringList("participantUids")
            require(memberUid in participants) { "A pessoa não está neste grupo." }
            val admins = data.stringList("adminUids").toMutableSet()
            if (promote) admins.add(memberUid) else {
                require(memberUid != uid || admins.size > 1) { "Promova outro administrador antes de remover sua função." }
                admins.remove(memberUid)
            }
            mapOf("adminUids" to admins.toList(), "updatedAt" to FieldValue.serverTimestamp())
        }

    private suspend fun mutateGroup(
        conversationId: String,
        mutation: (String, Map<String, Any>) -> Map<String, Any>
    ): Result<Unit> = try {
        val uid = requireUserId()
        require(conversationId.isNotBlank()) { "Grupo inválido." }
        val ref = db.collection("conversations").document(conversationId)
        db.runTransaction { transaction ->
            val snapshot = transaction.get(ref)
            require(snapshot.exists()) { "Grupo não encontrado." }
            val data = snapshot.data.orEmpty()
            require(data["isGroup"] == true || !data.string("groupName").isNullOrBlank()) {
                "Esta conversa não é um grupo."
            }
            val participants = data.stringList("participantUids").toSet()
            val admins = data.stringList("adminUids")
            require(
                !data.string("createdBy").isNullOrBlank() && admins.isNotEmpty() &&
                    admins.all { it in participants }
            ) {
                "Este grupo antigo não possui administração registrada. Para manter a segurança, ele precisa ser recriado antes de editar participantes ou sair."
            }
            transaction.update(ref, mutation(uid, data))
            Unit
        }.await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.UPDATE, "conversations/$conversationId")
        Result.failure(e)
    }

    private fun Map<String, Any>.withRemovedMember(memberUid: String): Map<String, Any> {
        val participants = stringList("participantUids").filterNot { it == memberUid }
        val names = stringMap("participantNames").toMutableMap().apply { remove(memberUid) }
        val avatars = stringMap("participantAvatars").toMutableMap().apply { remove(memberUid) }
        val unread = longMap("unreadCounts").toMutableMap().apply { remove(memberUid) }
        val admins = stringList("adminUids").filterNot { it == memberUid }.toMutableList()
        return mapOf(
            "participantUids" to participants,
            "participantNames" to names,
            "participantAvatars" to avatars,
            "unreadCounts" to unread,
            "adminUids" to admins,
            "updatedAt" to FieldValue.serverTimestamp()
        )
    }

    private fun Map<String, Any>.stringList(key: String): List<String> =
        (this[key] as? List<*>)?.filterIsInstance<String>().orEmpty()

    private fun Map<String, Any>.stringMap(key: String): Map<String, String> =
        (this[key] as? Map<*, *>)?.mapNotNull { (mapKey, value) ->
            if (mapKey is String && value is String) mapKey to value else null
        }?.toMap().orEmpty()

    private fun Map<String, Any>.longMap(key: String): Map<String, Long> =
        (this[key] as? Map<*, *>)?.mapNotNull { (mapKey, value) ->
            if (mapKey is String && value is Number) mapKey to value.toLong() else null
        }?.toMap().orEmpty()

    private fun Map<String, Any>.string(key: String): String? = this[key] as? String

    suspend fun hideConversation(conversationId: String): Result<Unit> = try {
        val uid = requireUserId()
        require(conversationId.isNotBlank()) { "Conversa inválida." }
        db.collection("conversations").document(conversationId).update(
            mapOf(
                "hiddenFor" to FieldValue.arrayUnion(uid),
                "updatedAt" to FieldValue.serverTimestamp()
            )
        ).await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.UPDATE, "conversations/$conversationId")
        Result.failure(e)
    }

    suspend fun restoreConversation(conversationId: String): Result<Unit> = try {
        val uid = requireUserId()
        require(conversationId.isNotBlank()) { "Conversa inválida." }
        db.collection("conversations").document(conversationId).update(
            mapOf(
                "hiddenFor" to FieldValue.arrayRemove(uid),
                "updatedAt" to FieldValue.serverTimestamp()
            )
        ).await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.UPDATE, "conversations/$conversationId")
        Result.failure(e)
    }

    suspend fun updateConversationBackground(conversationId: String, color: Long): Result<Unit> = try {
        val uid = requireUserId()
        val conversation = db.collection("conversations").document(conversationId).get().await()
        require(conversation.exists() && uid in (conversation.get("participantUids") as? List<*>).orEmpty()) {
            "Conversa não encontrada."
        }
        db.collection("conversations").document(conversationId).update(
            mapOf("backgroundColor" to color, "updatedAt" to FieldValue.serverTimestamp())
        ).await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.UPDATE, "conversations/$conversationId")
        Result.failure(e)
    }

    suspend fun sendMessage(
        conversation: Conversation,
        currentProfile: UserProfile,
        content: String,
        messageType: MessageType = MessageType.TEXT,
        mediaUrl: String? = null,
        mediaName: String? = null,
        replyTo: Message? = null
    ): Result<Unit> {
        val convId = conversation.id
        var msgPath = "conversations/$convId/messages"
        return try {
            val uid = requireUserId()
            require(convId.isNotBlank()) { "Conversa inválida." }
            require(conversation.participantUids.size in 2..32) { "Participantes inválidos." }
            val cleanContent = content.trim().take(4000)
            require(cleanContent.isNotBlank() || !mediaUrl.isNullOrBlank()) { "Mensagem vazia." }

            val msgRef = db.collection("conversations").document(convId).collection("messages").document()
            msgPath = msgRef.path

            val msgMap = mutableMapOf<String, Any?>(
                "conversationId" to convId,
                "senderId" to uid,
                "participantUids" to conversation.participantUids,
                "content" to cleanContent,
                "mediaUrl" to mediaUrl?.take(1000),
                "mediaName" to mediaName?.take(255),
                "replyToMessageId" to replyTo?.id?.take(128),
                "replyToSenderId" to replyTo?.senderId?.take(128),
                "replyToContent" to replyTo?.content?.take(500),
                "messageType" to messageType.name,
                "status" to MessageStatus.SENT.name,
                "deleted" to false,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            ).filterValues { it != null } as Map<String, Any>

            val preview = when (messageType) {
                MessageType.IMAGE -> "📷 Foto"
                MessageType.FILE -> "📎 ${mediaName ?: "Arquivo"}"
                MessageType.TEXT -> cleanContent.take(200)
            }
            val conversationRef = db.collection("conversations").document(convId)
            db.runTransaction { transaction ->
                val snapshot = transaction.get(conversationRef)
                require(snapshot.exists()) { "Conversa não encontrada." }
                val latestParticipants = (snapshot.get("participantUids") as? List<*>)
                    ?.filterIsInstance<String>().orEmpty()
                require(uid in latestParticipants && latestParticipants.size in 2..32) {
                    "Você não participa mais desta conversa."
                }
                val unreadCounts = ((snapshot.get("unreadCounts") as? Map<*, *>)
                    ?.mapNotNull { (key, value) ->
                        if (key is String && value is Number) key to value.toLong() else null
                    }?.toMap() ?: emptyMap()).toMutableMap()
                latestParticipants.forEach { participantUid ->
                    unreadCounts[participantUid] = if (participantUid == uid) 0L
                    else (unreadCounts[participantUid] ?: 0L) + 1L
                }
                val updatedAvatars = ((snapshot.get("participantAvatars") as? Map<*, *>)
                    ?.mapNotNull { (key, value) ->
                        if (key is String && value is String) key to value else null
                    }?.toMap() ?: emptyMap()).toMutableMap().apply {
                    currentProfile.avatarUrl?.takeIf { it.isNotBlank() }?.let { put(uid, it.take(1000)) }
                }
                val typingUserIds = (snapshot.get("typingUserIds") as? List<*>)
                    ?.filterIsInstance<String>().orEmpty().filterNot { it == uid }

                transaction.set(msgRef, msgMap + ("participantUids" to latestParticipants))
                transaction.update(
                    conversationRef,
                    mapOf(
                        "participantAvatars" to updatedAvatars,
                        "lastMessage" to preview.take(1000),
                        "lastMessageType" to messageType.name,
                        "lastMessageSenderId" to uid,
                        "lastMessageAt" to FieldValue.serverTimestamp(),
                        "typingUserIds" to typingUserIds,
                        "unreadCounts" to unreadCounts,
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                )
                Unit
            }.await()

            auth.currentUser?.getIdToken(false)?.await()?.token?.let { idToken ->
                supabaseService.insertMessage(
                    firebaseIdToken = idToken,
                    conversationId = convId,
                    messageId = msgRef.id
                ).onFailure { error ->
                    Log.w("ChatRepository", "Supabase message sync deferred", error)
                }
            }

            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, msgPath)
            Result.failure(e)
        }
    }

    suspend fun markConversationRead(
        conversation: Conversation,
        messages: List<Message>
    ): Result<Unit> {
        val convId = conversation.id
        return try {
            val uid = requireUserId()
            if (convId.isBlank()) return Result.success(Unit)

            // Update incoming messages to READ
            val unreadMessages = messages.filter {
                it.senderId != uid && it.resolvedStatus != MessageStatus.READ && it.id.isNotBlank()
            }
            for (msg in unreadMessages.take(25)) {
                db.collection("conversations").document(convId)
                    .collection("messages").document(msg.id)
                    .update(
                        mapOf(
                            "status" to MessageStatus.READ.name,
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    ).await()
            }

            if (conversation.unreadCountFor(uid) > 0) {
                val updatedUnreads = conversation.unreadCounts.toMutableMap().apply {
                    put(uid, 0L)
                }
                db.collection("conversations").document(convId).update(
                    mapOf(
                        "unreadCounts" to updatedUnreads,
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, "conversations/$convId")
            Result.failure(e)
        }
    }

    suspend fun setTypingStatus(conversation: Conversation, isTyping: Boolean): Result<Unit> {
        val convId = conversation.id
        return try {
            val uid = requireUserId()
            val current = conversation.typingUserIds.toMutableSet()
            val changed = if (isTyping) current.add(uid) else current.remove(uid)
            if (!changed) return Result.success(Unit)

            db.collection("conversations").document(convId).update(
                mapOf(
                    "typingUserIds" to current.toList().take(2),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, "conversations/$convId")
            Result.failure(e)
        }
    }

    suspend fun deleteMessage(conversationId: String, messageId: String): Result<Unit> {
        val msgPath = "conversations/$conversationId/messages/$messageId"
        return try {
            requireUserId()
            require(conversationId.isNotBlank() && messageId.isNotBlank())
            db.document(msgPath).update(
                mapOf(
                    "content" to "Mensagem apagada",
                    "deleted" to true,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, msgPath)
            Result.failure(e)
        }
    }

    suspend fun updateProfile(
        email: String,
        displayName: String,
        username: String,
        bio: String,
        avatarUrl: String?,
        showOnlineStatus: Boolean,
        isDiscoverable: Boolean
    ): Result<Unit> {
        var path = "users"
        return try {
            val uid = requireUserId()
            val cleanName = displayName.trim()
            require(cleanName.length in 1..80) { "O nome deve ter entre 1 e 80 caracteres." }
            val cleanUsername = UsernameUtil.normalize(username)
            require(UsernameUtil.isValid(cleanUsername)) {
                "O nome de usuário deve ter de 3 a 20 letras, números ou _."
            }
            val cleanBio = bio.trim().take(200)
            path = "users/$uid"

            val userRef = db.collection("users").document(uid)
            val newUsernameRef = db.collection("usernames").document(cleanUsername)
            val presenceRef = db.collection("presence").document(uid)
            db.runTransaction { transaction ->
                val userSnapshot = transaction.get(userRef)
                require(userSnapshot.exists()) { "Perfil ainda não foi inicializado." }
                val oldUsername = userSnapshot.getString("username")
                    ?.let(UsernameUtil::normalize)
                    ?.takeIf(UsernameUtil::isValid)
                    ?: UsernameUtil.generatedFor(uid)
                val oldUsernameRef = db.collection("usernames").document(oldUsername)
                val oldUsernameSnapshot = transaction.get(oldUsernameRef)
                val newUsernameSnapshot = if (oldUsername == cleanUsername) {
                    oldUsernameSnapshot
                } else {
                    transaction.get(newUsernameRef)
                }
                val presenceSnapshot = transaction.get(presenceRef)

                if (newUsernameSnapshot.exists() &&
                    newUsernameSnapshot.getString("userId") != uid
                ) {
                    throw IllegalArgumentException("Esse nome de usuário já está em uso.")
                }

                val now = FieldValue.serverTimestamp()
                val userUpdates = mutableMapOf<String, Any>(
                    "displayName" to cleanName,
                    "username" to cleanUsername,
                    "isDiscoverable" to isDiscoverable,
                    "bio" to cleanBio,
                    "showOnlineStatus" to showOnlineStatus,
                    "lastSeenAt" to now,
                    "updatedAt" to now
                )
                userUpdates["avatarUrl"] = avatarUrl?.take(1000) ?: FieldValue.delete()
                transaction.update(userRef, userUpdates)

                if (oldUsername != cleanUsername &&
                    oldUsernameSnapshot.exists() &&
                    oldUsernameSnapshot.getString("userId") == uid
                ) {
                    transaction.delete(oldUsernameRef)
                }

                val usernameUpdates = mutableMapOf<String, Any>(
                    "userId" to uid,
                    "username" to cleanUsername,
                    "displayName" to cleanName,
                    "nameSearchTokens" to NameSearchUtil.searchableTokens(cleanName),
                    "bio" to cleanBio,
                    "isDiscoverable" to isDiscoverable
                )
                usernameUpdates["avatarUrl"] = avatarUrl?.take(1000) ?: FieldValue.delete()
                usernameUpdates["createdAt"] = newUsernameSnapshot.getTimestamp("createdAt") ?: now
                transaction.set(newUsernameRef, usernameUpdates, SetOptions.merge())

                val presenceUpdates = mutableMapOf<String, Any>(
                    "userId" to uid,
                    "displayName" to cleanName,
                    "bio" to cleanBio,
                    "online" to (userSnapshot.getBoolean("online") ?: true),
                    "showOnlineStatus" to showOnlineStatus,
                    "lastSeenAt" to now,
                    "updatedAt" to now
                )
                presenceUpdates["avatarUrl"] = avatarUrl?.take(1000) ?: FieldValue.delete()
                if (!presenceSnapshot.exists()) presenceUpdates["createdAt"] = now
                transaction.set(presenceRef, presenceUpdates, SetOptions.merge())
            }.await()

            auth.currentUser?.getIdToken(false)?.await()?.token?.let { idToken ->
                supabaseService.upsertProfile(idToken).onFailure { error ->
                    Log.w("ChatRepository", "Supabase profile update deferred", error)
                }
            }

            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: FirebaseFirestoreException) {
            if (e.code == FirebaseFirestoreException.Code.PERMISSION_DENIED) {
                Result.failure(IllegalArgumentException("Esse nome de usuário já está em uso ou não está disponível."))
            } else {
                handleFirestoreError(e, OperationType.UPDATE, path)
                Result.failure(e)
            }
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun setOnlineStatus(online: Boolean, clearFcm: Boolean = false): Result<Unit> {
        val uid = auth.currentUser?.uid ?: return Result.success(Unit)
        return try {
            val userUpdates = mutableMapOf<String, Any?>(
                "online" to online,
                "lastSeenAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            if (clearFcm) {
                userUpdates["fcmToken"] = ""
            }
            db.collection("users").document(uid).update(userUpdates.filterValues { it != null } as Map<String, Any>).await()
            db.collection("presence").document(uid).update(
                mapOf(
                    "online" to online,
                    "lastSeenAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, "users/$uid")
            Result.failure(e)
        }
    }

    fun observeContactPresence(currentUserId: String, otherUid: String): Flow<PresenceEntry?> = flow {
        if (currentUserId.isBlank() || otherUid.isBlank()) {
            emit(null)
            return@flow
        }
        val path = "presence/$otherUid"
        emitAll(
            db.collection("presence").document(otherUid)
                .snapshots()
                .map { snapshot ->
                    snapshot.toObject(
                        PresenceEntry::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    )
                }
                .catch { error ->
                    unwrapAndLogFlowError(error, OperationType.GET, path, currentUserId)
                }
        )
    }

    private fun unwrapAndLogFlowError(
        error: Throwable,
        operationType: OperationType,
        path: String,
        uid: String
    ): Nothing {
        val firestoreError = generateSequence(error) { it.cause }
            .filterIsInstance<FirebaseFirestoreException>()
            .firstOrNull()
        if (firestoreError == null && error is CancellationException) throw error
        val exceptionToLog = firestoreError ?: (error as? Exception)
        if (exceptionToLog != null && auth.currentUser?.uid == uid) {
            handleFirestoreError(exceptionToLog, operationType, path)
        }
        throw error
    }
}
