import { auth, db } from './firebase-config.js';
import { 
  createUserWithEmailAndPassword, 
  signInWithEmailAndPassword, 
  updateProfile,
  GoogleAuthProvider,
  getRedirectResult,
  signInWithPopup,
  signInWithRedirect
} from 'firebase/auth';
import { doc, setDoc, getDoc, serverTimestamp } from 'firebase/firestore';
import { invokeGateway } from './supabase-service.js';

let googleRedirectError = '';

/** Complete a Google sign-in started with a browser redirect. */
export async function completeGoogleRedirectSignIn() {
  try {
    const result = await getRedirectResult(auth);
    if (result?.user) window.location.hash = '#/chats';
  } catch (error) {
    console.error('[Auth] Google redirect sign-in error:', error);
    googleRedirectError = mapAuthError(error.code);
  }
}

/**
 * Check if browser is online
 * @returns {boolean} True if online
 */
function isOnline() {
  return navigator.onLine;
}

/**
 * Validate email format
 * @param {string} email - Email to validate
 * @returns {boolean} True if valid
 */
function validateEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * Validate password length
 * @param {string} password - Password to validate
 * @returns {boolean} True if valid
 */
function validatePassword(password) {
  return password && password.length >= 6;
}

/**
 * Generate name search tokens from display name
 * @param {string} displayName - Display name to tokenize
 * @returns {string[]} Array of tokens (max 4)
 */
function generateNameTokens(displayName) {
  if (!displayName) return [];
  
  const tokens = displayName
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter(token => token.length > 0)
    .filter((token, index, arr) => arr.indexOf(token) === index);
  
  return tokens.slice(0, 4);
}

/**
 * Map Firebase error codes to Portuguese messages
 * @param {string} errorCode - Firebase error code
 * @returns {string} User-friendly error message
 */
function mapAuthError(errorCode) {
  const errorMessages = {
    'auth/invalid-email': 'Email inválido',
    'auth/user-not-found': 'Usuário não encontrado',
    'auth/wrong-password': 'Senha incorreta',
    'auth/email-already-in-use': 'Email já está em uso',
    'auth/weak-password': 'Senha muito fraca. Use pelo menos 6 caracteres',
    'auth/network-request-failed': 'Erro de rede. Verifique sua conexão',
    'auth/too-many-requests': 'Muitas tentativas. Tente novamente mais tarde',
    'auth/user-disabled': 'Usuário desativado',
    'auth/operation-not-allowed': 'O login com Google não está habilitado no Firebase Authentication.',
    'auth/unauthorized-domain': 'Este domínio não está autorizado no Firebase Authentication.',
    'auth/popup-blocked': 'O navegador bloqueou a janela do Google. Tente novamente.',
    'auth/account-exists-with-different-credential': 'Este email já está cadastrado com outro método de login.'
  };
  
  return errorMessages[errorCode] || 'Erro ao autenticar. Tente novamente.';
}

/**
 * Render login screen
 */
export function renderLogin() {
  const app = document.getElementById('app');
  
  app.innerHTML = `
    <div class="auth-container">
      <h1 class="auth-title">ZapChat</h1>
      <form class="auth-form" id="login-form">
        <div id="login-error" class="auth-error"></div>
        
        <input 
          type="email" 
          id="login-email" 
          class="input-field" 
          placeholder="Email" 
          required 
          autocomplete="email"
        >
        
        <input 
          type="password" 
          id="login-password" 
          class="input-field" 
          placeholder="Senha" 
          required 
          autocomplete="current-password"
        >
        
        <button type="submit" id="login-btn" class="btn btn-primary">
          Entrar
        </button>

        <div class="auth-divider"><span>ou</span></div>

        <button type="button" id="google-login-btn" class="btn btn-google">
          <svg class="google-icon" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.76 7.18l7.73 6C44.42 38.02 46.98 31.8 46.98 24.55z"/>
            <path fill="#FBBC05" d="M10.53 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.19a23.9 23.9 0 0 0 0 21.56l7.98-6.19z"/>
            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.73-6c-2.14 1.45-4.88 2.3-8.18 2.3-6.26 0-11.57-4.22-13.46-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
          </svg>
          <span>Continuar com Google</span>
        </button>
        
        <a href="#/signup" class="auth-link">
          Criar uma conta
        </a>
      </form>
    </div>
  `;
  
  // Setup form submission
  const form = document.getElementById('login-form');
  const emailInput = document.getElementById('login-email');
  const passwordInput = document.getElementById('login-password');
  const loginBtn = document.getElementById('login-btn');
  const googleLoginBtn = document.getElementById('google-login-btn');
  const errorDiv = document.getElementById('login-error');

  if (googleRedirectError) {
    errorDiv.textContent = googleRedirectError;
    errorDiv.style.display = 'block';
    googleRedirectError = '';
  }

  googleLoginBtn.addEventListener('click', async () => {
    errorDiv.textContent = '';
    errorDiv.style.display = 'none';
    if (!isOnline()) {
      errorDiv.textContent = 'Sem conexão. Verifique sua internet e tente novamente.';
      errorDiv.style.display = 'block';
      return;
    }

    googleLoginBtn.disabled = true;
    loginBtn.disabled = true;
    googleLoginBtn.classList.add('btn-disabled');
    const originalText = googleLoginBtn.querySelector('span').textContent;
    googleLoginBtn.querySelector('span').textContent = 'Conectando ao Google...';

    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const useRedirect = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      window.matchMedia('(max-width: 767px)').matches;

    try {
      if (useRedirect) {
        await signInWithRedirect(auth, provider);
        return;
      }
      await signInWithPopup(auth, provider);
      window.location.hash = '#/chats';
    } catch (error) {
      if (error.code === 'auth/popup-blocked') {
        try {
          await signInWithRedirect(auth, provider);
          return;
        } catch (redirectError) {
          error = redirectError;
        }
      }
      console.error('[Auth] Google sign-in error:', error);
      errorDiv.textContent = mapAuthError(error.code);
      errorDiv.style.display = 'block';
      googleLoginBtn.disabled = false;
      loginBtn.disabled = false;
      googleLoginBtn.classList.remove('btn-disabled');
      googleLoginBtn.querySelector('span').textContent = originalText;
    }
  });
  
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const email = emailInput.value.trim();
    const password = passwordInput.value;
    
    // Clear previous error
    errorDiv.textContent = '';
    errorDiv.style.display = 'none';
    
    // Validate inputs
    if (!email) {
      errorDiv.textContent = 'Digite seu email';
      errorDiv.style.display = 'block';
      return;
    }
    
    if (!validateEmail(email)) {
      errorDiv.textContent = 'Email inválido';
      errorDiv.style.display = 'block';
      return;
    }
    
    if (!password) {
      errorDiv.textContent = 'Digite sua senha';
      errorDiv.style.display = 'block';
      return;
    }
    
    // Show loading state
    loginBtn.disabled = true;
    loginBtn.classList.add('btn-disabled');
    const originalText = loginBtn.textContent;
    loginBtn.textContent = 'Carregando...';
    
    // Check online status
    if (!isOnline()) {
      errorDiv.textContent = 'Sem conexão. Verifique sua internet e tente novamente.';
      errorDiv.style.display = 'block';
      loginBtn.disabled = false;
      loginBtn.classList.remove('btn-disabled');
      loginBtn.textContent = originalText;
      return;
    }
    
    try {
      // Sign in with Firebase
      await signInWithEmailAndPassword(auth, email, password);
      
      console.log('[Auth] Login successful');
      
      // Redirect to chats (handled by onAuthStateChanged in app.js)
      window.location.hash = '#/chats';
    } catch (error) {
      console.error('[Auth] Login error:', error);
      
      // Show error message
      errorDiv.textContent = mapAuthError(error.code);
      errorDiv.style.display = 'block';
      
      // Restore button state
      loginBtn.disabled = false;
      loginBtn.classList.remove('btn-disabled');
      loginBtn.textContent = originalText;
    }
  });
}

/**
 * Render signup screen
 */
export function renderSignup() {
  const app = document.getElementById('app');
  
  app.innerHTML = `
    <div class="auth-container">
      <h1 class="auth-title">Criar Conta</h1>
      <form class="auth-form" id="signup-form">
        <div id="signup-error" class="auth-error"></div>
        
        <input 
          type="text" 
          id="signup-name" 
          class="input-field" 
          placeholder="Nome" 
          required 
          autocomplete="name"
        >
        
        <input 
          type="email" 
          id="signup-email" 
          class="input-field" 
          placeholder="Email" 
          required 
          autocomplete="email"
        >
        
        <input 
          type="password" 
          id="signup-password" 
          class="input-field" 
          placeholder="Senha (mínimo 6 caracteres)" 
          required 
          minlength="6"
          autocomplete="new-password"
        >
        
        <button type="submit" id="signup-btn" class="btn btn-primary">
          Cadastrar
        </button>
        
        <a href="#/login" class="auth-link">
          Já tenho uma conta
        </a>
      </form>
    </div>
  `;
  
  // Setup form submission
  const form = document.getElementById('signup-form');
  const nameInput = document.getElementById('signup-name');
  const emailInput = document.getElementById('signup-email');
  const passwordInput = document.getElementById('signup-password');
  const signupBtn = document.getElementById('signup-btn');
  const errorDiv = document.getElementById('signup-error');
  
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const name = nameInput.value.trim();
    const email = emailInput.value.trim();
    const password = passwordInput.value;
    
    // Clear previous error
    errorDiv.textContent = '';
    errorDiv.style.display = 'none';
    
    // Validate inputs
    if (!name) {
      errorDiv.textContent = 'Digite seu nome';
      errorDiv.style.display = 'block';
      return;
    }
    
    if (!email) {
      errorDiv.textContent = 'Digite seu email';
      errorDiv.style.display = 'block';
      return;
    }
    
    if (!validateEmail(email)) {
      errorDiv.textContent = 'Email inválido';
      errorDiv.style.display = 'block';
      return;
    }
    
    if (!password) {
      errorDiv.textContent = 'Digite sua senha';
      errorDiv.style.display = 'block';
      return;
    }
    
    if (!validatePassword(password)) {
      errorDiv.textContent = 'A senha deve ter pelo menos 6 caracteres';
      errorDiv.style.display = 'block';
      return;
    }
    
    // Show loading state
    signupBtn.disabled = true;
    signupBtn.classList.add('btn-disabled');
    const originalText = signupBtn.textContent;
    signupBtn.textContent = 'Carregando...';
    
    // Check online status
    if (!isOnline()) {
      errorDiv.textContent = 'Sem conexão. Verifique sua internet e tente novamente.';
      errorDiv.style.display = 'block';
      signupBtn.disabled = false;
      signupBtn.classList.remove('btn-disabled');
      signupBtn.textContent = originalText;
      return;
    }
    
    try {
      // Create user with Firebase Auth
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      const user = userCredential.user;
      
      console.log('[Auth] User created:', user.uid);
      
      // Update display name
      await updateProfile(user, {
        displayName: name
      });
      
      console.log('[Auth] Display name updated to:', name);
      
      // Generate username from email (before @)
      const generatedUsername = email.split('@')[0].toLowerCase().replace(/[^a-z0-9_]/g, '');
      
      // Create user profile in Firestore - users collection
      const userRef = doc(db, 'users', user.uid);
      await setDoc(userRef, {
        uid: user.uid,
        email: user.email,
        displayName: name,
        username: generatedUsername,
        bio: '',
        avatarUrl: '',
        isDiscoverable: true,
        showOnlineStatus: true,
        online: false,
        fcmToken: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        lastSeenAt: serverTimestamp()
      });
      
      console.log('[Auth] User profile created in Firestore');
      
      // Create username index entry with sequential collision handling
      let finalUsername = generatedUsername;
      let finalNameTokens = generateNameTokens(name);
      let usernameAvailable = false;
      let suffix = 0;
      
      // Try base username first, then sequential suffixes
      while (!usernameAvailable && suffix < 100) {
        const testUsername = suffix === 0 ? generatedUsername : `${generatedUsername}_${suffix}`;
        const testUsernameRef = doc(db, 'usernames', testUsername);
        const testUsernameSnap = await getDoc(testUsernameRef);
        
        if (!testUsernameSnap.exists()) {
          // Username available
          finalUsername = testUsername;
          usernameAvailable = true;
          
          await setDoc(testUsernameRef, {
            userId: user.uid,
            username: finalUsername,
            displayName: name,
            bio: '',
            avatarUrl: '',
            isDiscoverable: true,
            nameSearchTokens: finalNameTokens,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          });
          
          console.log('[Auth] Username index created:', finalUsername);
        } else {
          // Try next suffix
          suffix++;
        }
      }
      
      if (!usernameAvailable) {
        throw new Error('Não foi possível gerar um nome de usuário único. Tente outro email.');
      }
      
      // Update user doc with final username if it has suffix
      if (suffix > 0) {
        await updateDoc(userRef, { 
          username: finalUsername,
          updatedAt: serverTimestamp()
        });
        console.log('[Auth] User doc updated with username:', finalUsername);
      }
      
      // Create presence entry
      const presenceRef = doc(db, 'presence', user.uid);
      await setDoc(presenceRef, {
        uid: user.uid,
        displayName: name,
        bio: '',
        avatarUrl: '',
        online: false,
        showOnlineStatus: true,
        lastSeenAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      
      console.log('[Auth] Presence entry created');
      
      // Try to sync to Supabase (non-blocking)
      try {
        await invokeGateway('sync_profile');
        console.log('[Auth] Profile synced to Supabase');
      } catch (syncError) {
        console.warn('[Auth] Supabase sync skipped (non-blocking):', syncError);
      }
      
      // Redirect to chats (handled by onAuthStateChanged in app.js)
      window.location.hash = '#/chats';
    } catch (error) {
      console.error('[Auth] Signup error:', error);
      
      // Show error message
      errorDiv.textContent = mapAuthError(error.code);
      errorDiv.style.display = 'block';
      
      // Restore button state
      signupBtn.disabled = false;
      signupBtn.classList.remove('btn-disabled');
      signupBtn.textContent = originalText;
    }
  });
}
