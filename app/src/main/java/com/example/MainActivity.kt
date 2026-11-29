package com.example

import android.Manifest
import android.os.Build
import android.os.Bundle
import android.util.Log
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ChatBubble
import androidx.compose.material.icons.filled.Contacts
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.Contacts
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.ViewModelProvider.AndroidViewModelFactory.Companion.APPLICATION_KEY
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import androidx.navigation.NavType
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.example.core.supabase.SupabaseService
import com.example.features.auth.AuthScreen
import com.example.features.auth.authStateFlow
import com.example.features.chats.ChatDetailScreen
import com.example.features.chats.ChatDetailViewModel
import com.example.features.chats.ChatListScreen
import com.example.features.chats.ChatListViewModel
import com.example.features.chats.ChatRepository
import com.example.features.contacts.ContactsScreen
import com.example.features.contacts.ContactsViewModel
import com.example.features.media.MediaService
import com.example.features.notifications.NotificationHelper
import com.example.features.profile.ProfileScreen
import com.example.features.profile.ProfileViewModel
import com.example.ui.theme.ZapChatTheme
import com.google.firebase.Firebase
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.auth
import com.google.firebase.firestore.FirebaseFirestore
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

private object Routes {
    const val CHATS = "chats"
    const val CONTACTS = "contacts"
    const val PROFILE = "profile"
    const val CHAT_DETAIL = "chat/{conversationId}"
    fun chatDetail(conversationId: String) = "chat/$conversationId"
}

class MainActivity : ComponentActivity() {
    private var notificationConversationId by mutableStateOf<String?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        notificationConversationId = intent?.getStringExtra(NotificationHelper.EXTRA_CONVERSATION_ID)
        enableEdgeToEdge()
        NotificationHelper.ensureChannel(this)
        setContent {
            ZapChatTheme {
                AppNavigation(
                    notificationConversationId = notificationConversationId,
                    onNotificationHandled = { notificationConversationId = null }
                )
            }
        }
    }

    override fun onNewIntent(intent: android.content.Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        notificationConversationId = intent.getStringExtra(NotificationHelper.EXTRA_CONVERSATION_ID)
    }
}

@Composable
fun AppNavigation(
    notificationConversationId: String?,
    onNotificationHandled: () -> Unit,
    auth: FirebaseAuth = Firebase.auth
) {
    val currentUser by auth.authStateFlow().collectAsStateWithLifecycle(initialValue = auth.currentUser)
    val user = currentUser

    if (user == null) {
        AuthScreen(onAuthSuccess = {})
    } else {
        val uid = user.uid
        key(uid) {
            AuthenticatedZapChatShell(
                currentUserId = uid,
                onSignedOut = {},
                notificationConversationId = notificationConversationId,
                onNotificationHandled = onNotificationHandled
            )
        }
    }
}

@Composable
private fun AuthenticatedZapChatShell(
    currentUserId: String,
    onSignedOut: () -> Unit,
    notificationConversationId: String?,
    onNotificationHandled: () -> Unit
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val navController = rememberNavController()
    val backStackEntry by navController.currentBackStackEntryAsState()
    val currentRoute = backStackEntry?.destination?.route

    val notificationLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { }

    val chatListViewModel: ChatListViewModel = viewModel(
        key = "chat_list_$currentUserId",
        factory = viewModelFactory {
            initializer {
                val app = checkNotNull(this[APPLICATION_KEY])
                val db = FirebaseFirestore.getInstance(app.getString(R.string.firestore_database_id))
                ChatListViewModel(ChatRepository(db), currentUserId)
            }
        }
    )

    val contactsViewModel: ContactsViewModel = viewModel(
        key = "contacts_$currentUserId",
        factory = viewModelFactory {
            initializer {
                val app = checkNotNull(this[APPLICATION_KEY])
                val db = FirebaseFirestore.getInstance(app.getString(R.string.firestore_database_id))
                ContactsViewModel(ChatRepository(db), currentUserId)
            }
        }
    )

    val profileViewModel: ProfileViewModel = viewModel(
        key = "profile_$currentUserId",
        factory = viewModelFactory {
            initializer {
                val app = checkNotNull(this[APPLICATION_KEY])
                val db = FirebaseFirestore.getInstance(app.getString(R.string.firestore_database_id))
                ProfileViewModel(
                    repository = ChatRepository(db),
                    mediaService = MediaService(app),
                    currentUserId = currentUserId
                )
            }
        }
    )

    LaunchedEffect(currentUserId) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            !NotificationHelper.hasNotificationPermission(context)
        ) {
            notificationLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
        val fcmToken = NotificationHelper.fetchFcmTokenSafely()
        chatListViewModel.syncProfileOnStart(fcmToken)
    }

    DisposableEffect(lifecycleOwner, currentUserId) {
        val repo = ChatRepository(context.applicationContext)
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_START -> {
                    CoroutineScope(Dispatchers.IO).launch {
                repo.setOnlineStatus(online = true)
                    }
                }
                Lifecycle.Event.ON_STOP -> {
                    CoroutineScope(Dispatchers.IO).launch {
                repo.setOnlineStatus(online = false)
                    }
                }
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
        }
    }

    BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
        val isExpanded = maxWidth >= 840.dp
        var selectedConversationId by remember { mutableStateOf<String?>(null) }

        LaunchedEffect(notificationConversationId, isExpanded) {
            val conversationId = notificationConversationId?.takeIf { it.isNotBlank() }
                ?: return@LaunchedEffect
            
            chatListViewModel.restoreConversation(conversationId).onSuccess {
                if (isExpanded) {
                    selectedConversationId = conversationId
                    navController.navigateToTopLevel(Routes.CHATS)
                } else {
                    navController.navigate(Routes.chatDetail(conversationId)) {
                        popUpTo(navController.graph.findStartDestination().id)
                        launchSingleTop = true
                    }
                }
                onNotificationHandled()
            }.onFailure { error ->
                // Log failure but still handle notification to prevent repeated attempts
                Log.w("MainActivity", "Failed to restore conversation: ${error.message}")
                onNotificationHandled()
            }
        }

        val topLevelDestinations = listOf(
            Triple(Routes.CHATS, stringResource(R.string.nav_chats), Icons.Filled.ChatBubble to Icons.Outlined.ChatBubbleOutline),
            Triple(Routes.CONTACTS, stringResource(R.string.nav_contacts), Icons.Filled.Contacts to Icons.Outlined.Contacts),
            Triple(Routes.PROFILE, stringResource(R.string.nav_profile), Icons.Filled.Person to Icons.Outlined.Person)
        )

        val showBottomNav = !isExpanded && currentRoute in listOf(Routes.CHATS, Routes.CONTACTS, Routes.PROFILE)

        if (isExpanded) {
            // Canonical Adaptive List-Detail + NavigationRail layout for Tablets/Foldables
            Row(modifier = Modifier.fillMaxSize()) {
                NavigationRail(
                    containerColor = MaterialTheme.colorScheme.surface,
                    modifier = Modifier.fillMaxHeight()
                ) {
                    topLevelDestinations.forEach { (route, label, icons) ->
                        val selected = currentRoute == route
                        NavigationRailItem(
                            selected = selected,
                            onClick = {
                                navController.navigateToTopLevel(route)
                            },
                            icon = {
                                Icon(
                                    imageVector = if (selected) icons.first else icons.second,
                                    contentDescription = label
                                )
                            },
                            label = { Text(label) }
                        )
                    }
                }
                VerticalDivider()
                Box(modifier = Modifier.weight(0.42f)) {
                    NavHost(
                        navController = navController,
                        startDestination = Routes.CHATS
                    ) {
                        composable(Routes.CHATS) {
                            ChatListScreen(
                                viewModel = chatListViewModel,
                                selectedConversationId = selectedConversationId,
                                onConversationClick = { convId -> selectedConversationId = convId },
                                onNewChatClick = { navController.navigateToTopLevel(Routes.CONTACTS) }
                            )
                        }
                        composable(Routes.CONTACTS) {
                            ContactsScreen(
                                viewModel = contactsViewModel,
                                onConversationOpened = { convId ->
                                    selectedConversationId = convId
                                    navController.navigateToTopLevel(Routes.CHATS)
                                }
                            )
                        }
                        composable(Routes.PROFILE) {
                            ProfileScreen(
                                viewModel = profileViewModel,
                                onSignedOut = onSignedOut
                            )
                        }
                    }
                }
                VerticalDivider()
                Box(modifier = Modifier.weight(0.58f)) {
                    val activeId = selectedConversationId
                    if (activeId != null) {
                        key("detail_$activeId") {
                            val detailVm: ChatDetailViewModel = viewModel(
                                key = "chat_detail_${currentUserId}_$activeId",
                                factory = viewModelFactory {
                                    initializer {
                                        val app = checkNotNull(this[APPLICATION_KEY])
                                        val db = FirebaseFirestore.getInstance(app.getString(R.string.firestore_database_id))
                                        ChatDetailViewModel(
                                            repository = ChatRepository(db),
                                            mediaService = MediaService(app),
                                            supabaseService = SupabaseService(),
                                            currentUserId = currentUserId,
                                            conversationId = activeId
                                        )
                                    }
                                }
                            )
                            ChatDetailScreen(
                                viewModel = detailVm,
                                currentUserId = currentUserId,
                                showBackButton = false,
                                onBack = { selectedConversationId = null }
                            )
                        }
                    } else {
                        Surface(modifier = Modifier.fillMaxSize()) {
                            Box(contentAlignment = Alignment.Center) {
                                Text(
                                    text = "Selecione uma conversa para visualizar aqui",
                                    style = MaterialTheme.typography.bodyLarge,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                    }
                }
            }
        } else {
            Scaffold(
                contentWindowInsets = WindowInsets(0, 0, 0, 0),
                bottomBar = {
                    if (showBottomNav) {
                        NavigationBar(
                            containerColor = MaterialTheme.colorScheme.surface
                        ) {
                            topLevelDestinations.forEach { (route, label, icons) ->
                                val selected = currentRoute == route
                                NavigationBarItem(
                                    selected = selected,
                                    onClick = {
                                        navController.navigateToTopLevel(route)
                                    },
                                    icon = {
                                        Icon(
                                            imageVector = if (selected) icons.first else icons.second,
                                            contentDescription = label
                                        )
                                    },
                                    label = { Text(label) },
                                    modifier = Modifier.testTag("nav_tab_$route")
                                )
                            }

                        }
                    }
                }

            ) { innerPadding ->
                NavHost(
                    navController = navController,
                    startDestination = Routes.CHATS,
                    modifier = Modifier.padding(innerPadding)
                ) {
                    composable(Routes.CHATS) {
                        ChatListScreen(
                            viewModel = chatListViewModel,
                            selectedConversationId = null,
                            onConversationClick = { convId ->
                                navController.navigate(Routes.chatDetail(convId))
                            },
                            onNewChatClick = {
                                navController.navigateToTopLevel(Routes.CONTACTS)
                            }
                        )
                    }
                    composable(Routes.CONTACTS) {
                        ContactsScreen(
                            viewModel = contactsViewModel,
                            onConversationOpened = { convId ->
                                navController.navigate(Routes.chatDetail(convId))
                            }
                        )
                    }
                    composable(Routes.PROFILE) {
                        ProfileScreen(
                            viewModel = profileViewModel,
                            onSignedOut = onSignedOut
                        )
                    }
                    composable(
                        route = Routes.CHAT_DETAIL,
                        arguments = listOf(navArgument("conversationId") { type = NavType.StringType })
                    ) { entry ->
                        val conversationId = entry.arguments?.getString("conversationId").orEmpty()
                        val detailVm: ChatDetailViewModel = viewModel(
                            key = "chat_detail_${currentUserId}_$conversationId",
                            factory = viewModelFactory {
                                initializer {
                                    val app = checkNotNull(this[APPLICATION_KEY])
                                    val db = FirebaseFirestore.getInstance(app.getString(R.string.firestore_database_id))
                                    ChatDetailViewModel(
                                        repository = ChatRepository(db),
                                        mediaService = MediaService(app),
                                        supabaseService = SupabaseService(),
                                        currentUserId = currentUserId,
                                        conversationId = conversationId
                                    )
                                }
                            }
                        )
                        ChatDetailScreen(
                            viewModel = detailVm,
                            currentUserId = currentUserId,
                            showBackButton = true,
                            onBack = { navController.popBackStack() }
                        )
                    }
                }
            }
        }
    }
}

private fun NavHostController.navigateToTopLevel(route: String) {
    if (currentDestination?.route == route) return
    navigate(route) {
        popUpTo(graph.findStartDestination().id) { saveState = true }
        launchSingleTop = true
        restoreState = true
    }
}
