import { initFirebase, auth } from './firebase-config.js';
import { onAuthStateChanged } from 'firebase/auth';
import * as authModule from './auth.js';
import * as chatModule from './chat.js';
import * as contactsModule from './contacts.js';
import * as profileModule from './profile.js';
import * as notificationsModule from './notifications.js';

// SPA Router state
let currentRoute = '';
let currentUnsubscribe = null;

/**
 * Initialize the PWA application
 */
export async function initApp() {
  try {
    console.log('[App] Initializing ZapChat PWA');

    // Initialize Firebase
    initFirebase();

    // Resolve an in-progress Google sign-in redirect before rendering routes.
    await authModule.completeGoogleRedirectSignIn();

    // Register Service Worker
    await registerServiceWorker();

    // Register FCM foreground message handler
    notificationsModule.registerForegroundMessageHandler();

    // Setup SPA routing
    setupRouter();

    // Setup auth state listener
    setupAuthListener();

    // Setup beforeunload to set user offline
    window.addEventListener('beforeunload', () => {
      profileModule.setUserOnline(false);
    });

    console.log('[App] Initialization complete');
  } catch (error) {
    console.error('[App] Initialization failed:', error);
    renderError('Falha ao inicializar aplicação. Verifique o console para detalhes.');
  }
}

/**
 * Register Service Worker for offline caching
 */
async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) {
    console.warn('[App] Service Worker not supported');
    return;
  }

  try {
    const registration = await navigator.serviceWorker.register('/service-worker.js');
    console.log('[App] Service Worker registered:', registration.scope);

    // Check for updates
    registration.addEventListener('updatefound', () => {
      console.log('[App] Service Worker update found');
    });
  } catch (error) {
    console.error('[App] Service Worker registration failed:', error);
  }
}

/**
 * Setup SPA hash-based routing
 */
function setupRouter() {
  // Listen to hash changes
  window.addEventListener('hashchange', handleRouteChange);
  
  // Handle initial route
  handleRouteChange();
}

/**
 * Handle route change and render appropriate screen
 */
function handleRouteChange() {
  const hash = window.location.hash || '#/';
  const route = hash.substring(1); // Remove '#' prefix
  
  console.log('[Router] Route changed:', route);
  currentRoute = route;

  // Cleanup previous route listeners
  if (currentUnsubscribe && typeof currentUnsubscribe === 'function') {
    currentUnsubscribe();
    currentUnsubscribe = null;
  }

  // Parse route and params
  const [path, ...params] = route.split('/').filter(p => p);

  // Route to appropriate screen
  switch (path) {
    case 'login':
      renderLogin();
      break;
    case 'signup':
      renderSignup();
      break;
    case 'chats':
      currentUnsubscribe = renderChatList();
      break;
    case 'chat':
      currentUnsubscribe = renderChatDetail(params[0]); // conversationId
      break;
    case 'contacts':
      renderContacts();
      break;
    case 'profile':
      renderProfile();
      break;
    default:
      // Default route based on auth state
      if (auth.currentUser) {
        window.location.hash = '#/chats';
      } else {
        window.location.hash = '#/login';
      }
      break;
  }
}

/**
 * Setup Firebase Auth state listener
 */
function setupAuthListener() {
  onAuthStateChanged(auth, (user) => {
    console.log('[Auth] State changed:', user ? `Logged in as ${user.email}` : 'Not logged in');

    // Set user online status
    if (user) {
      profileModule.setUserOnline(true);
    }

    // Get current route path
    const hash = window.location.hash || '#/';
    const route = hash.substring(1);
    const [path] = route.split('/').filter(p => p);

    // Redirect based on auth state and current route
    if (user && ['login', 'signup', ''].includes(path)) {
      console.log('[Auth] Redirecting to chats');
      window.location.hash = '#/chats';
    } else if (!user && !['login', 'signup'].includes(path)) {
      console.log('[Auth] Redirecting to login');
      window.location.hash = '#/login';
    }
  });
}

/**
 * Render login screen (placeholder for FEAT-002)
 */
function renderLogin() {
  authModule.renderLogin();
}

/**
 * Render signup screen (placeholder for FEAT-002)
 */
function renderSignup() {
  authModule.renderSignup();
}

/**
 * Render chat list screen
 * @returns {function} Unsubscribe function for cleanup
 */
function renderChatList() {
  return chatModule.renderChatList();
}

/**
 * Render chat detail screen
 * @param {string} conversationId - Conversation ID
 * @returns {function} Unsubscribe function for cleanup
 */
function renderChatDetail(conversationId) {
  return chatModule.renderChatDetail(conversationId);
}

/**
 * Render contacts screen (placeholder for FEAT-005)
 */
function renderContacts() {
  currentUnsubscribe = contactsModule.renderContacts();
}

/**
 * Render profile screen (placeholder for FEAT-006)
 */
function renderProfile() {
  profileModule.renderProfile();
}

/**
 * Render error message
 * @param {string} message - Error message
 */
function renderError(message) {
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="error-screen">
      <h1>Erro</h1>
      <p>${message}</p>
    </div>
  `;
}

// Initialize app when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
