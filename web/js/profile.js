import { auth, db } from './firebase-config.js';
import { 
  doc, 
  getDoc, 
  updateDoc, 
  serverTimestamp 
} from 'firebase/firestore';
import { invokeGateway } from './supabase-service.js';

/**
 * Set user online status
 * @param {boolean} isOnline - Online status
 * @returns {Promise<void>}
 */
export async function setUserOnline(isOnline) {
  const currentUser = auth.currentUser;
  
  if (!currentUser) {
    return;
  }
  
  try {
    const updates = {
      online: isOnline,
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };
    
    // Update users doc
    const userRef = doc(db, 'users', currentUser.uid);
    await updateDoc(userRef, updates);
    
    // Update presence doc
    const presenceRef = doc(db, 'presence', currentUser.uid);
    await updateDoc(presenceRef, updates);
    
    console.log('[Profile] User online status updated:', isOnline);
  } catch (error) {
    console.error('[Profile] Error updating online status:', error);
  }
}

/**
 * Validate profile form data
 * @param {object} formData - Form data
 * @returns {object} Validation result {valid: boolean, errors: string[]}
 */
function validateProfileForm(formData) {
  const errors = [];
  
  // Validate displayName
  if (!formData.displayName || formData.displayName.trim().length === 0) {
    errors.push('Nome de exibição é obrigatório');
  } else if (formData.displayName.length > 80) {
    errors.push('Nome de exibição deve ter no máximo 80 caracteres');
  }
  
  // Validate username pattern
  const usernamePattern = /^[a-z0-9_]{3,20}$/;
  if (!formData.username || !usernamePattern.test(formData.username)) {
    errors.push('Nome de usuário inválido (3-20 caracteres, apenas letras minúsculas, números e _)');
  }
  
  // Validate bio
  if (formData.bio && formData.bio.length > 200) {
    errors.push('Bio deve ter no máximo 200 caracteres');
  }
  
  // Validate avatarUrl - whitelist http/https protocols only
  if (formData.avatarUrl && formData.avatarUrl.trim().length > 0) {
    try {
      const url = new URL(formData.avatarUrl);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        errors.push('URL do avatar deve começar com http:// ou https://');
      }
      if (formData.avatarUrl.length > 1000) {
        errors.push('URL do avatar deve ter no máximo 1000 caracteres');
      }
    } catch {
      errors.push('URL do avatar é inválida');
    }
  }
  
  return {
    valid: errors.length === 0,
    errors
  };
}

/**
 * Update user profile
 * @param {object} formData - Form data
 * @returns {Promise<void>}
 */
async function updateProfile(formData) {
  const currentUser = auth.currentUser;
  
  if (!currentUser) {
    throw new Error('Usuário não autenticado');
  }
  
  // Validate form data
  const validation = validateProfileForm(formData);
  if (!validation.valid) {
    throw new Error(validation.errors.join('\n'));
  }
  
  try {
    // Load current profile to get username
    const userRef = doc(db, 'users', currentUser.uid);
    const userSnap = await getDoc(userRef);
    
    if (!userSnap.exists()) {
      throw new Error('Perfil de usuário não encontrado');
    }
    
    const currentProfile = userSnap.data();
    
    // Ensure username hasn't changed (not supported)
    if (formData.username !== currentProfile.username) {
      throw new Error('Alteração de nome de usuário não é suportada');
    }
    
    // Prepare updates
    const profileUpdates = {
      displayName: formData.displayName.trim(),
      bio: formData.bio.trim(),
      avatarUrl: formData.avatarUrl.trim(),
      isDiscoverable: formData.isDiscoverable,
      showOnlineStatus: formData.showOnlineStatus,
      updatedAt: serverTimestamp()
    };
    
    // Update users doc
    await updateDoc(userRef, profileUpdates);
    
    // Update usernames doc
    const usernameRef = doc(db, 'usernames', currentProfile.username);
    const usernameUpdates = {
      displayName: profileUpdates.displayName,
      bio: profileUpdates.bio,
      avatarUrl: profileUpdates.avatarUrl,
      isDiscoverable: profileUpdates.isDiscoverable,
      updatedAt: serverTimestamp()
    };
    await updateDoc(usernameRef, usernameUpdates);
    
    // Update presence doc
    const presenceRef = doc(db, 'presence', currentUser.uid);
    const presenceUpdates = {
      displayName: profileUpdates.displayName,
      bio: profileUpdates.bio,
      avatarUrl: profileUpdates.avatarUrl,
      showOnlineStatus: profileUpdates.showOnlineStatus,
      updatedAt: serverTimestamp()
    };
    await updateDoc(presenceRef, presenceUpdates);
    
    // Sync to Supabase
    await invokeGateway('sync_profile');
    
    // Show success toast
    showToast('Perfil atualizado', 'success');
    
    console.log('[Profile] Profile updated successfully');
  } catch (error) {
    console.error('[Profile] Error updating profile:', error);
    throw error;
  }
}

/**
 * Show toast notification
 * @param {string} message - Message text
 * @param {string} type - Toast type (success, error)
 */
function showToast(message, type = 'info') {
  // Create toast element
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  toast.style.cssText = `
    position: fixed;
    top: 20px;
    left: 50%;
    transform: translateX(-50%);
    background-color: ${type === 'success' ? '#25D366' : '#c53030'};
    color: white;
    padding: 12px 24px;
    border-radius: 8px;
    box-shadow: 0 4px 12px rgba(0,0,0,0.2);
    z-index: 10000;
    font-size: 14px;
    font-weight: 500;
    animation: slideDown 0.3s ease;
  `;
  
  document.body.appendChild(toast);
  
  // Remove after 3 seconds
  setTimeout(() => {
    toast.style.animation = 'slideUp 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

/**
 * Render profile screen
 */
export function renderProfile() {
  const app = document.getElementById('app');
  const currentUser = auth.currentUser;
  
  if (!currentUser) {
    console.error('[Profile] User not authenticated');
    window.location.hash = '#/login';
    return;
  }
  
  // Initial render with loading state
  app.innerHTML = `
    <div class="profile-container">
      <div class="chat-header">
        <button id="back-btn" class="btn-icon" style="background: none; border: none; color: white; font-size: 24px; cursor: pointer; padding: 4px 8px;">
          ←
        </button>
        <h1 class="header-title">Perfil</h1>
      </div>
      <div class="profile-form">
        <div class="loading-indicator">Carregando perfil...</div>
      </div>
    </div>
  `;
  
  // Setup back button
  const backBtn = document.getElementById('back-btn');
  backBtn.addEventListener('click', () => {
    window.location.hash = '#/chats';
  });
  
  // Load user profile
  loadAndRenderProfileForm();
}

/**
 * Load user profile and render form
 */
async function loadAndRenderProfileForm() {
  const currentUser = auth.currentUser;
  
  if (!currentUser) {
    return;
  }
  
  try {
    const userRef = doc(db, 'users', currentUser.uid);
    const userSnap = await getDoc(userRef);
    
    if (!userSnap.exists()) {
      throw new Error('Perfil não encontrado');
    }
    
    const profile = userSnap.data();
    
    // Helper function to escape HTML for safe rendering
    const escapeHtml = (text) => {
      const div = document.createElement('div');
      div.textContent = text || '';
      return div.innerHTML;
    };
    
    // Render form with profile data - safe from XSS
    const formContainer = document.querySelector('.profile-form');
    formContainer.innerHTML = `
      <form id="profile-form-element">
        <div class="form-group">
          <label class="form-label" for="displayName">Nome de exibição</label>
          <input 
            type="text" 
            id="displayName" 
            class="form-input" 
            value="${escapeHtml(profile.displayName || '')}"
            maxlength="80"
            required
          >
        </div>
        
        <div class="form-group">
          <label class="form-label" for="username">Nome de usuário</label>
          <input 
            type="text" 
            id="username" 
            class="form-input" 
            value="${escapeHtml(profile.username || '')}"
            pattern="^[a-z0-9_]{3,20}$"
            readonly
            disabled
            style="background-color: #f5f5f5; cursor: not-allowed;"
          >
          <small style="color: var(--text-light); font-size: 12px;">Nome de usuário não pode ser alterado</small>
        </div>
        
        <div class="form-group">
          <label class="form-label" for="bio">Bio</label>
          <textarea 
            id="bio" 
            class="form-input form-textarea" 
            maxlength="200"
            placeholder="Conte um pouco sobre você..."
          >${escapeHtml(profile.bio || '')}</textarea>
          <small style="color: var(--text-light); font-size: 12px;" id="bio-counter">0/200</small>
        </div>
        
        <div class="form-group">
          <label class="form-label" for="avatarUrl">URL do avatar</label>
          <input 
            type="url" 
            id="avatarUrl" 
            class="form-input" 
            value="${escapeHtml(profile.avatarUrl || '')}"
            maxlength="1000"
            placeholder="https://..."
          >
        </div>
        
        <div class="form-group">
          <div class="form-checkbox-group">
            <input 
              type="checkbox" 
              id="isDiscoverable" 
              ${profile.isDiscoverable ? 'checked' : ''}
            >
            <label for="isDiscoverable">Permitir que outros me encontrem na busca</label>
          </div>
        </div>
        
        <div class="form-group">
          <div class="form-checkbox-group">
            <input 
              type="checkbox" 
              id="showOnlineStatus" 
              ${profile.showOnlineStatus ? 'checked' : ''}
            >
            <label for="showOnlineStatus">Mostrar quando estou online</label>
          </div>
        </div>
        
        <button type="submit" id="save-profile-btn" class="save-btn">
          Salvar
        </button>
        
        <button type="button" id="enable-notifications-btn" class="notification-btn">
          Ativar Notificações
        </button>
      </form>
    `;
    
    // Setup bio character counter
    const bioInput = document.getElementById('bio');
    const bioCounter = document.getElementById('bio-counter');
    
    function updateBioCounter() {
      const length = bioInput.value.length;
      bioCounter.textContent = `${length}/200`;
      if (length > 180) {
        bioCounter.style.color = '#c53030';
      } else {
        bioCounter.style.color = 'var(--text-light)';
      }
    }
    
    updateBioCounter();
    bioInput.addEventListener('input', updateBioCounter);
    
    // Setup form submit
    const form = document.getElementById('profile-form-element');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      
      const saveBtn = document.getElementById('save-profile-btn');
      const originalText = saveBtn.textContent;
      
      try {
        // Show loading state
        saveBtn.disabled = true;
        saveBtn.textContent = 'Salvando...';
        saveBtn.classList.add('btn-disabled');
        
        // Collect form data
        const formData = {
          displayName: document.getElementById('displayName').value,
          username: profile.username,
          bio: document.getElementById('bio').value,
          avatarUrl: document.getElementById('avatarUrl').value,
          isDiscoverable: document.getElementById('isDiscoverable').checked,
          showOnlineStatus: document.getElementById('showOnlineStatus').checked
        };
        
        // Update profile
        await updateProfile(formData);
        
      } catch (error) {
        showToast(error.message || 'Erro ao salvar perfil', 'error');
      } finally {
        // Restore button state
        saveBtn.disabled = false;
        saveBtn.textContent = originalText;
        saveBtn.classList.remove('btn-disabled');
      }
    });
    
    // Setup notification button
    const notificationBtn = document.getElementById('enable-notifications-btn');
    notificationBtn.addEventListener('click', async () => {
      const { requestNotificationPermission } = await import('./notifications.js');
      await requestNotificationPermission();
    });
    
  } catch (error) {
    console.error('[Profile] Error loading profile:', error);
    const formContainer = document.querySelector('.profile-form');
    formContainer.textContent = '';
    const box = document.createElement('div');
    box.className = 'error-state';
    box.style.cssText = 'padding: 32px; text-align: center; color: #c53030;';
    const title = document.createElement('p');
    title.textContent = 'Erro ao carregar perfil';
    const detail = document.createElement('p');
    detail.style.cssText = 'font-size: 14px; margin-top: 8px;';
    detail.textContent = error.message || '';
    box.appendChild(title);
    box.appendChild(detail);
    formContainer.appendChild(box);
  }
}
