package com.example.features.chats

import android.graphics.BitmapFactory
import android.util.Base64
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.clickable
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.AttachFile
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.ChatBubbleOutline
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.Palette
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SmallFloatingActionButton
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil.compose.AsyncImage
import com.example.R
import com.example.core.model.Message
import com.example.core.model.MessageType
import com.example.core.model.UiState
import com.example.core.ui.ChatDateFormat
import com.example.core.ui.MessageStatusIcon
import com.example.core.ui.UserAvatar
import com.example.ui.theme.IncomingBubbleDark
import com.example.ui.theme.MintContainer
import com.example.ui.theme.OutgoingBubbleDark
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class, ExperimentalFoundationApi::class)
@Composable
fun ChatDetailScreen(
    viewModel: ChatDetailViewModel,
    currentUserId: String,
    showBackButton: Boolean = true,
    onBack: () -> Unit,
    modifier: Modifier = Modifier
) {
    val conversation by viewModel.conversation.collectAsStateWithLifecycle()
    val messagesState by viewModel.messagesState.collectAsStateWithLifecycle()
    val composerText by viewModel.composerText.collectAsStateWithLifecycle()
    val otherPresence by viewModel.otherPresence.collectAsStateWithLifecycle()
    val isSendingMedia by viewModel.isSendingMedia.collectAsStateWithLifecycle()
    val actionError by viewModel.actionError.collectAsStateWithLifecycle()
    val replyTarget by viewModel.replyTarget.collectAsStateWithLifecycle()
    val isSendingMessage by viewModel.isSendingMessage.collectAsStateWithLifecycle()
    val savedContacts by viewModel.savedContacts.collectAsStateWithLifecycle()

    val snackbarHostState = remember { SnackbarHostState() }
    val clipboard = LocalClipboardManager.current
    val listState = rememberLazyListState()
    val coroutineScope = rememberCoroutineScope()
    var selectedMessageForActions by remember { mutableStateOf<Message?>(null) }
    var isAttachmentMenuVisible by remember { mutableStateOf(false) }
    var isBackgroundMenuVisible by remember { mutableStateOf(false) }
    var isGroupInfoVisible by remember { mutableStateOf(false) }
    var isEditGroupVisible by remember { mutableStateOf(false) }
    var isAddMembersVisible by remember { mutableStateOf(false) }
    var isLeaveGroupConfirmationVisible by remember { mutableStateOf(false) }
    var groupNameDraft by remember(conversation?.groupName) { mutableStateOf(conversation?.groupName.orEmpty()) }
    var groupDescriptionDraft by remember(conversation?.groupDescription) { mutableStateOf(conversation?.groupDescription.orEmpty()) }
    var selectedNewMembers by remember { mutableStateOf<Set<String>>(emptySet()) }
    var memberToRemove by remember { mutableStateOf<String?>(null) }

    val imagePicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        uri?.let { viewModel.sendImage(it) }
    }

    val filePicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri ->
        uri?.let { viewModel.sendFile(it) }
    }

    if (showBackButton) {
        BackHandler { onBack() }
    }

    LaunchedEffect(actionError) {
        actionError?.let {
            snackbarHostState.showSnackbar(it)
            viewModel.clearError()
        }
    }

    val messages = (messagesState as? UiState.Success)?.data.orEmpty()
    val groupedRows = remember(messages) { buildGroupedMessageRows(messages) }

    val showScrollToBottom by remember {
        derivedStateOf {
            val total = groupedRows.size
            if (total == 0) false
            else {
                val lastVisible = listState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0
                lastVisible < total - 2
            }
        }
    }

    LaunchedEffect(groupedRows.size) {
        if (groupedRows.isNotEmpty()) {
            val lastVisible = listState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0
            if (lastVisible >= groupedRows.size - 4 || lastVisible == 0) {
                listState.animateScrollToItem(groupedRows.lastIndex)
            }
        }
    }

    val savedContactName = conversation?.otherDisplayName(currentUserId) ?: "Conversa"
    val contactName = if (savedContactName == "Contato ZapChat") {
        otherPresence?.displayName?.takeIf { it.isNotBlank() && !it.equals("Você", ignoreCase = true) }
            ?: savedContactName
    } else {
        savedContactName
    }
    val contactAvatar = conversation?.otherAvatarUrl(currentUserId)
    val isOtherTyping = conversation?.isOtherTyping(currentUserId) == true

    val subtitleText = when {
        isOtherTyping -> "digitando..."
        otherPresence?.showOnlineStatus == false -> "ZapChat"
        otherPresence?.online == true -> "online"
        otherPresence?.lastSeenAt != null -> ChatDateFormat.formatLastSeen(otherPresence?.lastSeenAt)
        else -> "toque para conversar"
    }

    Scaffold(
        modifier = modifier.fillMaxSize(),
        contentWindowInsets = WindowInsets(0, 0, 0, 0),
        snackbarHost = { SnackbarHost(snackbarHostState) },
        topBar = {
            TopAppBar(
                navigationIcon = {
                    if (showBackButton) {
                        IconButton(
                            onClick = onBack,
                            modifier = Modifier.testTag("chat_back_button")
                        ) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                                contentDescription = "Voltar"
                            )
                        }
                    }
                },
                title = {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.clickable(enabled = conversation?.isGroupConversation == true) {
                            isGroupInfoVisible = true
                        }
                    ) {
                        UserAvatar(
                            name = contactName,
                            avatarUrl = contactAvatar,
                            size = 40.dp,
                            isOnline = otherPresence?.online == true && otherPresence?.showOnlineStatus != false,
                            showOnlineBadge = true
                        )
                        Spacer(modifier = Modifier.width(12.dp))
                        Column {
                            Text(
                                text = contactName,
                                style = MaterialTheme.typography.titleMedium,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                text = subtitleText,
                                style = MaterialTheme.typography.labelSmall,
                                color = if (isOtherTyping || subtitleText == "online") {
                                    MaterialTheme.colorScheme.secondary
                                } else {
                                    MaterialTheme.colorScheme.onSurfaceVariant
                                },
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }
                },
                actions = {
                    if (conversation?.isGroupConversation == true) {
                        IconButton(onClick = { isGroupInfoVisible = true }) {
                            Icon(Icons.Filled.Info, contentDescription = "Informações do grupo")
                        }
                    }
                    IconButton(onClick = { isBackgroundMenuVisible = true }) {
                        Icon(Icons.Filled.Palette, contentDescription = "Cor de fundo da conversa")
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.surface
                )
            )
        }
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .imePadding()
                .background(
                    if (conversation?.backgroundColor != null && conversation?.backgroundColor != 0L)
                        Color(conversation?.backgroundColor ?: 0L)
                    else MaterialTheme.colorScheme.background
                )
        ) {
            Image(
                painter = painterResource(id = R.drawable.img_chat_wallpaper_1795737781355),
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .fillMaxSize()
                    .alpha(
                        if ((conversation?.backgroundColor ?: 0L) != 0L) 0f
                        else if (isSystemInDarkTheme()) 0.08f else 0.72f
                    )
            )

            Column(modifier = Modifier.fillMaxSize()) {
                AnimatedVisibility(visible = isSendingMedia) {
                    LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                }

                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                ) {
                    when (val state = messagesState) {
                        is UiState.Loading -> {
                            Box(
                                modifier = Modifier.fillMaxSize(),
                                contentAlignment = Alignment.Center
                            ) {
                                CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
                            }
                        }
                        is UiState.Error -> {
                            Box(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .padding(24.dp),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    text = state.message,
                                    color = MaterialTheme.colorScheme.error,
                                    style = MaterialTheme.typography.bodyMedium
                                )
                            }
                        }
                        is UiState.Success -> {
                            if (groupedRows.isEmpty()) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxSize()
                                        .padding(24.dp),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Surface(
                                        shape = RoundedCornerShape(16.dp),
                                        color = MaterialTheme.colorScheme.surface.copy(alpha = 0.92f),
                                        tonalElevation = 1.dp
                                    ) {
                                        Text(
                                            text = "Diga olá para $contactName! Suas mensagens sincronizam em tempo real.",
                                            style = MaterialTheme.typography.bodyMedium,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            modifier = Modifier.padding(16.dp)
                                        )
                                    }
                                }
                            } else {
                                LazyColumn(
                                    state = listState,
                                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 12.dp),
                                    verticalArrangement = Arrangement.spacedBy(6.dp),
                                    modifier = Modifier.fillMaxSize()
                                ) {
                                    items(
                                        items = groupedRows,
                                        key = { it.key }
                                    ) { row ->
                                        when (row) {
                                            is ChatRow.DayHeader -> DaySeparatorPill(row.label)
                                            is ChatRow.MessageItem -> MessageBubble(
                                                message = row.message,
                                                isMine = row.message.senderId == currentUserId,
                                                replySenderName = conversation?.participantNames?.get(row.message.replyToSenderId).orEmpty(),
                                                onLongPress = { selectedMessageForActions = row.message }
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }

                    androidx.compose.animation.AnimatedVisibility(
                        visible = showScrollToBottom,
                        modifier = Modifier
                            .align(Alignment.BottomEnd)
                            .padding(16.dp)
                    ) {
                        SmallFloatingActionButton(
                            onClick = {
                                coroutineScope.launch {
                                    if (groupedRows.isNotEmpty()) {
                                        listState.animateScrollToItem(groupedRows.lastIndex)
                                    }
                                }
                            },
                            shape = CircleShape,
                            containerColor = MaterialTheme.colorScheme.surface,
                            contentColor = MaterialTheme.colorScheme.onSurface
                        ) {
                            Icon(
                                imageVector = Icons.Filled.KeyboardArrowDown,
                                contentDescription = "Rolar para o fim"
                            )
                        }
                    }
                }

                // Message Composer Bar
                Surface(
                    color = MaterialTheme.colorScheme.surface.copy(alpha = 0.96f),
                    tonalElevation = 3.dp,
                    modifier = Modifier
                        .fillMaxWidth()
                        .navigationBarsPadding()
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 8.dp, vertical = 8.dp)
                    ) {
                        if (replyTarget != null) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 14.dp, vertical = 4.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text("Respondendo", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                                    Text(replyTarget?.content.orEmpty(), maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodySmall)
                                }
                                Text("Cancelar", modifier = Modifier.clickable { viewModel.replyTo(null) }.padding(8.dp), color = MaterialTheme.colorScheme.primary)
                            }
                        }
                        Row(verticalAlignment = Alignment.Bottom, modifier = Modifier.fillMaxWidth()) {
                        IconButton(
                            onClick = { isAttachmentMenuVisible = true },
                            modifier = Modifier.testTag("attach_file_button")
                        ) {
                            Icon(
                                imageVector = Icons.Filled.AttachFile,
                                contentDescription = "Anexar foto ou documento",
                                tint = MaterialTheme.colorScheme.primary
                            )
                        }

                        OutlinedTextField(
                            value = composerText,
                            onValueChange = viewModel::onComposerTextChanged,
                            placeholder = {
                                Text(
                                    text = stringResource(R.string.type_message_hint),
                                    style = MaterialTheme.typography.bodyMedium
                                )
                            },
                            maxLines = 4,
                            shape = RoundedCornerShape(24.dp),
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedContainerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.6f),
                                unfocusedContainerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f),
                                focusedBorderColor = Color.Transparent,
                                unfocusedBorderColor = Color.Transparent
                            ),
                            modifier = Modifier
                                .weight(1f)
                                .testTag("message_input")
                        )

                        Spacer(modifier = Modifier.width(6.dp))

                        Surface(
                            shape = CircleShape,
                            color = if (composerText.isNotBlank()) {
                                MaterialTheme.colorScheme.primary
                            } else {
                                MaterialTheme.colorScheme.surfaceVariant
                            },
                            modifier = Modifier.size(48.dp)
                        ) {
                            IconButton(
                                onClick = viewModel::sendTextMessage,
                                enabled = composerText.isNotBlank() && !isSendingMessage,
                                modifier = Modifier.testTag("send_message_button")
                            ) {
                                Icon(
                                    imageVector = Icons.AutoMirrored.Filled.Send,
                                    contentDescription = "Enviar mensagem",
                                    tint = if (composerText.isNotBlank()) {
                                        MaterialTheme.colorScheme.onPrimary
                                    } else {
                                        MaterialTheme.colorScheme.onSurfaceVariant
                                    }
                                )
                            }
                        }
                        }
                    }
                }
            }
        }
    }

    if (isAttachmentMenuVisible) {
        ModalBottomSheet(onDismissRequest = { isAttachmentMenuVisible = false }) {
            Column(modifier = Modifier.padding(bottom = 24.dp)) {
                Text(
                    text = "Enviar anexo",
                    style = MaterialTheme.typography.titleMedium,
                    modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp)
                )
                ListItem(
                    headlineContent = { Text("Foto") },
                    leadingContent = {
                        Icon(Icons.Filled.Image, contentDescription = null)
                    },
                    modifier = Modifier
                        .clickable {
                            isAttachmentMenuVisible = false
                            imagePicker.launch(
                                PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
                            )
                        }
                        .testTag("attach_photo_option")
                )
                ListItem(
                    headlineContent = { Text("Documento") },
                    leadingContent = {
                        Icon(Icons.Filled.Description, contentDescription = null)
                    },
                    modifier = Modifier
                        .clickable {
                            isAttachmentMenuVisible = false
                            filePicker.launch(
                                arrayOf(
                                    "application/pdf",
                                    "application/msword",
                                    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                                    "application/vnd.ms-excel",
                                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                                    "application/vnd.ms-powerpoint",
                                    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
                                    "text/plain"
                                )
                            )
                        }
                        .testTag("attach_document_option")
                )
            }
        }
    }

    if (isBackgroundMenuVisible) {
        val presets = listOf(
            "Padrão" to 0L,
            "Verde claro" to 0xFFE8F5E9,
            "Azul claro" to 0xFFE3F2FD,
            "Rosa claro" to 0xFFFCE4EC,
            "Areia" to 0xFFFFF3E0,
            "Cinza" to 0xFFEEEEEE
        )
        ModalBottomSheet(onDismissRequest = { isBackgroundMenuVisible = false }) {
            Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 12.dp)) {
                Text("Fundo da conversa", style = MaterialTheme.typography.titleMedium)
                presets.forEach { (label, color) ->
                    Row(
                        modifier = Modifier.fillMaxWidth().clickable {
                            viewModel.updateBackground(color)
                            isBackgroundMenuVisible = false
                        }.padding(vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Surface(
                            color = if (color == 0L) MaterialTheme.colorScheme.background else Color(color),
                            shape = CircleShape,
                            modifier = Modifier.size(28.dp)
                        ) {}
                        Text(label, modifier = Modifier.padding(start = 12.dp))
                    }
                }
            }
        }
    }

    val group = conversation?.takeIf { it.isGroupConversation }
    if (isGroupInfoVisible && group != null) {
        val isCurrentUserAdmin = currentUserId in group.adminUids
        ModalBottomSheet(onDismissRequest = { isGroupInfoVisible = false }) {
            Column(
                modifier = Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 20.dp, vertical = 8.dp)
            ) {
                Text(group.groupName.ifBlank { "Grupo" }, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                Text("${group.participantUids.size} participantes", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                if (group.groupDescription.isNotBlank()) {
                    Spacer(Modifier.height(8.dp))
                    Text(group.groupDescription, style = MaterialTheme.typography.bodyMedium)
                }
                if (isCurrentUserAdmin) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(vertical = 12.dp)) {
                        androidx.compose.material3.OutlinedButton(onClick = { isEditGroupVisible = true }) { Text("Editar informações") }
                        Button(onClick = { selectedNewMembers = emptySet(); isAddMembersVisible = true }) { Text("Adicionar pessoas") }
                    }
                }
                Text("Participantes", style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(vertical = 8.dp))
                LazyColumn(modifier = Modifier.heightIn(max = 360.dp)) {
                    items(group.participantUids, key = { it }) { memberUid ->
                        val memberName = group.participantNames[memberUid]
                            ?.takeUnless { it.equals("Você", true) }
                            ?.ifBlank { null }
                            ?: if (memberUid == currentUserId) "Você" else "Contato ZapChat"
                        var memberMenuExpanded by remember(memberUid) { mutableStateOf(false) }
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            UserAvatar(name = memberName, avatarUrl = group.participantAvatars[memberUid], size = 42.dp)
                            Column(modifier = Modifier.weight(1f).padding(start = 12.dp)) {
                                Text(if (memberUid == currentUserId) "$memberName (você)" else memberName, style = MaterialTheme.typography.bodyLarge)
                                Text(
                                    when {
                                        memberUid in group.adminUids -> "Administrador"
                                        memberUid == group.createdBy -> "Criador do grupo"
                                        else -> "Participante"
                                    },
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            if (isCurrentUserAdmin && memberUid != currentUserId) {
                                Box {
                                    IconButton(onClick = { memberMenuExpanded = true }) {
                                        Icon(Icons.Filled.MoreVert, contentDescription = "Opções de $memberName")
                                    }
                                    DropdownMenu(expanded = memberMenuExpanded, onDismissRequest = { memberMenuExpanded = false }) {
                                        DropdownMenuItem(
                                            text = { Text(if (memberUid in group.adminUids) "Remover administrador" else "Tornar administrador") },
                                            onClick = {
                                                viewModel.promoteGroupAdmin(memberUid, memberUid !in group.adminUids)
                                                memberMenuExpanded = false
                                            }
                                        )
                                        DropdownMenuItem(
                                            text = { Text("Remover do grupo") },
                                            onClick = { memberToRemove = memberUid; memberMenuExpanded = false }
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
                androidx.compose.material3.TextButton(
                    onClick = { isLeaveGroupConfirmationVisible = true },
                    modifier = Modifier.align(Alignment.Start).padding(vertical = 8.dp)
                ) { Text("Sair do grupo", color = MaterialTheme.colorScheme.error) }
            }
        }
    }

    if (isEditGroupVisible && group != null) {
        AlertDialog(
            onDismissRequest = { isEditGroupVisible = false },
            title = { Text("Editar grupo") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    OutlinedTextField(value = groupNameDraft, onValueChange = { groupNameDraft = it.take(60) }, label = { Text("Nome do grupo") }, singleLine = true)
                    OutlinedTextField(value = groupDescriptionDraft, onValueChange = { groupDescriptionDraft = it.take(500) }, label = { Text("Descrição") }, minLines = 2, maxLines = 4)
                }
            },
            confirmButton = {
                Button(enabled = groupNameDraft.isNotBlank(), onClick = {
                    viewModel.updateGroupInfo(groupNameDraft, groupDescriptionDraft)
                    isEditGroupVisible = false
                }) { Text("Salvar") }
            },
            dismissButton = { androidx.compose.material3.TextButton(onClick = { isEditGroupVisible = false }) { Text("Cancelar") } }
        )
    }

    if (isAddMembersVisible && group != null) {
        val candidates = savedContacts.filter { it.contactUid !in group.participantUids }
        AlertDialog(
            onDismissRequest = { isAddMembersVisible = false },
            title = { Text("Adicionar pessoas") },
            text = {
                if (candidates.isEmpty()) Text("Não há outros contatos salvos para adicionar.")
                else LazyColumn(modifier = Modifier.heightIn(max = 360.dp)) {
                    items(candidates, key = { it.contactUid }) { contact ->
                        Row(
                            modifier = Modifier.fillMaxWidth().clickable {
                                selectedNewMembers = if (contact.contactUid in selectedNewMembers) selectedNewMembers - contact.contactUid else selectedNewMembers + contact.contactUid
                            }.padding(vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Checkbox(checked = contact.contactUid in selectedNewMembers, onCheckedChange = { checked ->
                                selectedNewMembers = if (checked) selectedNewMembers + contact.contactUid else selectedNewMembers - contact.contactUid
                            })
                            Text(contact.displayName)
                        }
                    }
                }
            },
            confirmButton = {
                Button(enabled = selectedNewMembers.isNotEmpty(), onClick = {
                    viewModel.addGroupMembers(candidates.filter { it.contactUid in selectedNewMembers })
                    isAddMembersVisible = false
                }) { Text("Adicionar") }
            },
            dismissButton = { androidx.compose.material3.TextButton(onClick = { isAddMembersVisible = false }) { Text("Cancelar") } }
        )
    }

    if (memberToRemove != null) {
        AlertDialog(
            onDismissRequest = { memberToRemove = null },
            title = { Text("Remover participante?") },
            text = { Text("A pessoa deixará de receber novas mensagens do grupo.") },
            confirmButton = {
                Button(onClick = { memberToRemove?.let(viewModel::removeGroupMember); memberToRemove = null }) { Text("Remover") }
            },
            dismissButton = { androidx.compose.material3.TextButton(onClick = { memberToRemove = null }) { Text("Cancelar") } }
        )
    }

    if (isLeaveGroupConfirmationVisible) {
        AlertDialog(
            onDismissRequest = { isLeaveGroupConfirmationVisible = false },
            title = { Text("Sair do grupo?") },
            text = { Text("Você deixará de receber novas mensagens deste grupo.") },
            confirmButton = {
                Button(onClick = {
                    isLeaveGroupConfirmationVisible = false
                    viewModel.leaveGroup {
                        isGroupInfoVisible = false
                        onBack()
                    }
                }) { Text("Sair") }
            },
            dismissButton = { androidx.compose.material3.TextButton(onClick = { isLeaveGroupConfirmationVisible = false }) { Text("Cancelar") } }
        )
    }

    selectedMessageForActions?.let { target ->
        ModalBottomSheet(
            onDismissRequest = { selectedMessageForActions = null }
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp, vertical = 12.dp)
            ) {
                if (!target.deleted && target.content.isNotBlank()) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .combinedClickable(
                                onClick = {
                                    clipboard.setText(AnnotatedString(target.content))
                                    selectedMessageForActions = null
                                    coroutineScope.launch {
                                        snackbarHostState.showSnackbar("Mensagem copiada")
                                    }
                                }
                            )
                            .padding(vertical = 14.dp, horizontal = 8.dp)
                    ) {
                        Icon(Icons.Filled.ContentCopy, contentDescription = null)
                        Spacer(modifier = Modifier.width(14.dp))
                        Text("Copiar mensagem", style = MaterialTheme.typography.bodyLarge)
                    }
                }
                if (!target.deleted) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.fillMaxWidth().clickable {
                            viewModel.replyTo(target)
                            selectedMessageForActions = null
                        }.padding(vertical = 14.dp, horizontal = 8.dp)
                    ) {
                        Icon(Icons.Filled.ChatBubbleOutline, contentDescription = null)
                        Spacer(modifier = Modifier.width(14.dp))
                        Text("Responder", style = MaterialTheme.typography.bodyLarge)
                    }
                }
                if (target.senderId == currentUserId && !target.deleted) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .combinedClickable(
                                onClick = {
                                    viewModel.deleteMessage(target.id)
                                    selectedMessageForActions = null
                                }
                            )
                            .padding(vertical = 14.dp, horizontal = 8.dp)
                    ) {
                        Icon(
                            Icons.Filled.DeleteOutline,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.error
                        )
                        Spacer(modifier = Modifier.width(14.dp))
                        Text(
                            "Apagar para todos",
                            style = MaterialTheme.typography.bodyLarge,
                            color = MaterialTheme.colorScheme.error
                        )
                    }
                }
                Spacer(modifier = Modifier.height(16.dp))
            }
        }
    }
}

@Composable
private fun DaySeparatorPill(label: String) {
    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 6.dp)
    ) {
        Surface(
            shape = RoundedCornerShape(12.dp),
            color = MaterialTheme.colorScheme.surface.copy(alpha = 0.9f),
            tonalElevation = 1.dp
        ) {
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp)
            )
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun MessageBubble(
    message: Message,
    isMine: Boolean,
    replySenderName: String,
    onLongPress: () -> Unit
) {
    val isDark = isSystemInDarkTheme()
    val bubbleColor = when {
        isMine && isDark -> OutgoingBubbleDark
        isMine -> MintContainer
        isDark -> IncomingBubbleDark
        else -> MaterialTheme.colorScheme.surface
    }
    val bubbleShape = RoundedCornerShape(
        topStart = 16.dp,
        topEnd = 16.dp,
        bottomStart = if (isMine) 16.dp else 4.dp,
        bottomEnd = if (isMine) 4.dp else 16.dp
    )

    Row(
        horizontalArrangement = if (isMine) Arrangement.End else Arrangement.Start,
        modifier = Modifier.fillMaxWidth()
    ) {
        Surface(
            shape = bubbleShape,
            color = bubbleColor,
            tonalElevation = 1.dp,
            shadowElevation = 0.5.dp,
            modifier = Modifier
                .widthIn(min = 84.dp, max = 310.dp)
                .clip(bubbleShape)
                .combinedClickable(
                    onClick = {},
                    onLongClick = onLongPress
                )
        ) {
            Column(
                modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
            ) {
                if (message.replyToMessageId.isNotBlank()) {
                    Surface(
                        color = MaterialTheme.colorScheme.primary.copy(alpha = 0.08f),
                        shape = RoundedCornerShape(8.dp),
                        modifier = Modifier.fillMaxWidth().padding(bottom = 6.dp)
                    ) {
                        Column(modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp)) {
                            Text(replySenderName.ifBlank { "Mensagem" }, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
                            Text(message.replyToContent, style = MaterialTheme.typography.bodySmall, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
                if (message.deleted) {
                    Text(
                        text = "Mensagem apagada",
                        style = MaterialTheme.typography.bodyMedium,
                        fontStyle = FontStyle.Italic,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                } else {
                    when (message.resolvedType) {
                        MessageType.IMAGE -> {
                            MessageImageContent(message.mediaUrl)
                            if (message.content.isNotBlank()) {
                                Spacer(modifier = Modifier.height(6.dp))
                                Text(
                                    text = message.content,
                                    style = MaterialTheme.typography.bodyLarge,
                                    color = MaterialTheme.colorScheme.onSurface
                                )
                            }
                        }
                        MessageType.FILE -> {
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.6f),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier.padding(10.dp)
                                ) {
                                    Icon(
                                        imageVector = Icons.Filled.Description,
                                        contentDescription = "Arquivo",
                                        tint = MaterialTheme.colorScheme.primary
                                    )
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Text(
                                        text = message.mediaName ?: message.content.ifBlank { "Arquivo anexo" },
                                        style = MaterialTheme.typography.bodyMedium,
                                        fontWeight = FontWeight.Medium,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                            }
                        }
                        MessageType.TEXT -> {
                            Text(
                                text = message.content,
                                style = MaterialTheme.typography.bodyLarge,
                                color = MaterialTheme.colorScheme.onSurface
                            )
                        }
                    }
                }

                Spacer(modifier = Modifier.height(4.dp))
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.End,
                    modifier = Modifier.align(Alignment.End)
                ) {
                    Text(
                        text = ChatDateFormat.formatTime(message.createdAt),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    if (isMine && !message.deleted) {
                        Spacer(modifier = Modifier.width(4.dp))
                        MessageStatusIcon(status = message.resolvedStatus)
                    }
                }
            }
        }
    }
}

@Composable
private fun MessageImageContent(mediaUrl: String?) {
    if (mediaUrl.isNullOrBlank()) return
    if (mediaUrl.startsWith("data:image")) {
        val bitmap = remember(mediaUrl) {
            try {
                val base64Part = mediaUrl.substringAfter("base64,", "")
                val bytes = Base64.decode(base64Part, Base64.DEFAULT)
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
            } catch (_: Exception) {
                null
            }
        }
        if (bitmap != null) {
            Image(
                bitmap = bitmap,
                contentDescription = "Imagem enviada",
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(190.dp)
                    .clip(RoundedCornerShape(12.dp))
            )
        }
    } else {
        AsyncImage(
            model = mediaUrl,
            contentDescription = "Imagem enviada",
            contentScale = ContentScale.Crop,
            modifier = Modifier
                .fillMaxWidth()
                .height(190.dp)
                .clip(RoundedCornerShape(12.dp))
        )
    }
}

private sealed interface ChatRow {
    val key: String

    data class DayHeader(
        override val key: String,
        val label: String
    ) : ChatRow

    data class MessageItem(
        override val key: String,
        val message: Message
    ) : ChatRow
}

private fun buildGroupedMessageRows(messages: List<Message>): List<ChatRow> {
    if (messages.isEmpty()) return emptyList()
    val rows = mutableListOf<ChatRow>()
    var lastDayKey: String? = null
    for (msg in messages) {
        val currentDayKey = ChatDateFormat.dayKey(msg.createdAt)
        if (currentDayKey != lastDayKey) {
            rows.add(
                ChatRow.DayHeader(
                    key = "day_$currentDayKey",
                    label = ChatDateFormat.formatDayHeader(msg.createdAt)
                )
            )
            lastDayKey = currentDayKey
        }
        rows.add(ChatRow.MessageItem(key = "msg_${msg.id}", message = msg))
    }
    return rows
}
