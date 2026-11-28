import { auth } from './firebase-config.js';
import { 
  createUserWithEmailAndPassword, 
  signInWithEmailAndPassword, 
  updateProfile 
} from 'firebase/auth';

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
    'auth/user-disabled': 'Usuário desativado'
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
  const errorDiv = document.getElementById('login-error');
  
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
    
    try {
      // Create user with Firebase
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      
      console.log('[Auth] User created:', userCredential.user.uid);
      
      // Update display name
      await updateProfile(userCredential.user, {
        displayName: name
      });
      
      console.log('[Auth] Display name updated to:', name);
      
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
