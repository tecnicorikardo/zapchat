import { initFirebase, auth } from './firebase-config.js';
import { onAuthStateChanged } from 'firebase/auth';

// SPA Router state
let currentRoute = '';

/**
 * Initialize the PWA application
 */
export async function initApp() {
  try {
    console.log('[App] Initializing ZapChat PWA');

    // Initialize Firebase
    initFirebase();

    // Register Service Worker
    await registerServiceWorker();

    // Setup SPA routing
    setupRouter();

    // Setup auth state listener
    setupAuthListener();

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
      renderChatList();
      break;
    case 'chat':
      renderChatDetail(params[0]); // conversationId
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

    // Redirect based on auth state and current route
    if (!user && !['login', 'signup'].includes(currentRoute.split('/')[0])) {
      console.log('[Auth] Redirecting to login');
      window.location.hash = '#/login';
    } else if (user && ['login', 'signup', ''].includes(currentRoute.split('/')[0])) {
      console.log('[Auth] Redirecting to chats');
      window.location.hash = '#/chats';
    }
  });
}

/**
 * Render login screen (placeholder for FEAT-002)
 */
function renderLogin() {
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="screen-placeholder">
      <h1>Login Screen</h1>
      <p>Tela de login será implementada em FEAT-002</p>
      <p>Route: #/login</p>
    </div>
  `;
}

/**
 * Render signup screen (placeholder for FEAT-002)
 */
function renderSignup() {
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="screen-placeholder">
      <h1>Signup Screen</h1>
      <p>Tela de cadastro será implementada em FEAT-002</p>
      <p>Route: #/signup</p>
    </div>
  `;
}

/**
 * Render chat list screen (placeholder for FEAT-003)
 */
function renderChatList() {
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="screen-placeholder">
      <h1>Chat List Screen</h1>
      <p>Lista de conversas será implementada em FEAT-003</p>
      <p>Route: #/chats</p>
    </div>
  `;
}

/**
 * Render chat detail screen (placeholder for FEAT-004)
 * @param {string} conversationId - Conversation ID
 */
function renderChatDetail(conversationId) {
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="screen-placeholder">
      <h1>Chat Detail Screen</h1>
      <p>Tela de chat será implementada em FEAT-004</p>
      <p>Route: #/chat/${conversationId || 'unknown'}</p>
    </div>
  `;
}

/**
 * Render contacts screen (placeholder for FEAT-005)
 */
function renderContacts() {
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="screen-placeholder">
      <h1>Contacts Screen</h1>
      <p>Tela de contatos será implementada em FEAT-005</p>
      <p>Route: #/contacts</p>
    </div>
  `;
}

/**
 * Render profile screen (placeholder for FEAT-006)
 */
function renderProfile() {
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="screen-placeholder">
      <h1>Profile Screen</h1>
      <p>Tela de perfil será implementada em FEAT-006</p>
      <p>Route: #/profile</p>
    </div>
  `;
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
