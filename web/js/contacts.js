import { auth, db } from './firebase-config.js';
import { 
  collection, 
  doc, 
  query, 
  where, 
  getDocs, 
  getDoc, 
  setDoc, 
  onSnapshot, 
  serverTimestamp,
  orderBy 
} from 'firebase/firestore';
import { generateConversationId } from './chat.js';
import { invokeGateway } from './supabase-service.js';

// Active listeners for cleanup
let contactsUnsubscribe = null;

/**
 * Normalize username for search (lowercase, remove spaces and special chars except _ and -)
 * Matches Android UsernameUtil.normalize() pattern
 * @param {string} username - Username to normalize
 * @returns {string} Normalized username
 */
function normalizeUsername(username) {
  if (!username) return '';
  return username
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]/g, '');
}

/**
 * Generate name search tokens from display name
 * Matches Android NameSearchUtil.queryTokens() pattern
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
    .filter((token, index, arr) => arr.indexOf(token) === index); // Remove duplicates
  
  return tokens.slice(0, 4);
}

/**
 * Debounce function to delay execution until user stops typing
 * @param {function} func - Function to debounce
 * @param {number} delay - Delay in milliseconds
 * @returns {function} Debounced function
 */
function debounce(func, delay) {
  let timeoutId;
  return function(...args) {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => func.apply(this, args), delay);
  };
}

/**
 * Get initials from display name for avatar fallback
 * @param {string} name - Display name
 * @returns {string} Initials (max 2 chars)
 */
function getInitials(name) {
  if (!name) return '?';
  const words = name.trim().split(/\s+/);
  if (words.length === 1) {
    return words[0].substring(0, 2).toUpperCase();
  }
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

/**
 * Show toast notification
 * @param {string} message - Message to display
 * @param {string} type - Toast type ('success' | 'error')
 */
function showToast(message, type = 'success') {
  // Create toast element
  const toast = document.createElement('div');
  toast.style.cssText = `
    position: fixed;
    top: 20px;
    left: 50%;
    transform: translateX(-50%);
    background: ${type === 'success' ? '#25D366' : '#c53030'};
    color: white;
    padding: 12px 24px;
    border-radius: 8px;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
    z-index: 10000;
    font-size: 14px;
    font-weight: 500;
    animation: slideDown 0.3s ease;
  `;
  toast.textContent = message;
  
  // Add animation
  const style = document.createElement('style');
  style.textContent = `
    @keyframes slideDown {
      from { opacity: 0; transform: translate(-50%, -20px); }
      to { opacity: 1; transform: translate(-50%, 0); }
    }
  `;
  document.head.appendChild(style);
  
  document.body.appendChild(toast);
  
  // Auto remove after 3 seconds
  setTimeout(() => {
    toast.style.animation = 'slideDown 0.3s ease reverse';
    setTimeout(() => {
      toast.remove();
      style.remove();
    }, 300);
  }, 3000);
}

/**
 * Render contacts screen
 * Displays saved contacts list and search functionality
 * @returns {function} Unsubscribe function for cleanup
 */
export function renderContacts() {
  const app = document.getElementById('app');
  const currentUser = auth.currentUser;
  
  if (!currentUser) {
    console.error('[Contacts] User not authenticated');
    window.location.hash = '#/login';
    return () => {};
  }
  
  // Clear previous listeners
  if (contactsUnsubscribe && typeof contactsUnsubscribe === 'function') {
    contactsUnsubscribe();
    contactsUnsubscribe = null;
  }
  
  app.innerHTML = `
    <div style="display: flex; flex-direction: column; height: 100vh;">
      <div class="contacts-header">
        <button id="contacts-back-btn" class="btn-icon" style="background: none; border: none; color: white; font-size: 24px; cursor: pointer; padding: 4px 8px;">
          ←
        </button>
        <h1 class="header-title">Contatos</h1>
      </div>
      
      <div class="search-input-container">
        <input 
          type="text" 
          id="contact-search-input" 
          class="input-field" 
          placeholder="Buscar por nome ou @username"
          autocomplete="off"
          style="margin: 0;"
        >
      </div>
      
      <div id="search-results" style="display: none; flex: 1; overflow-y: auto; background: white;"></div>
      
      <div id="saved-contacts-list" style="flex: 1; overflow-y: auto; background: white;">
        <div class="loading-indicator">Carregando contatos...</div>
      </div>
    </div>
  `;
  
  // Setup back button
  const backBtn = document.getElementById('contacts-back-btn');
  backBtn.addEventListener('click', () => {
    window.location.hash = '#/chats';
  });
  
  // Setup search input with debounce
  const searchInput = document.getElementById('contact-search-input');
  const searchResults = document.getElementById('search-results');
  const savedContactsList = document.getElementById('saved-contacts-list');
  
  const debouncedSearch = debounce(async (query) => {
    if (query.trim().length >= 2) {
      searchResults.style.display = 'block';
      savedContactsList.style.display = 'none';
      await searchUsers(query);
    } else if (query.trim().length === 0) {
      searchResults.style.display = 'none';
      searchResults.innerHTML = '';
      savedContactsList.style.display = 'block';
    }
  }, 300);
  
  searchInput.addEventListener('input', (e) => {
    debouncedSearch(e.target.value);
  });
  
  // Setup Firestore listener for saved contacts
  const contactsQuery = query(
    collection(db, 'users', currentUser.uid, 'contacts'),
    orderBy('displayName', 'asc')
  );
  
  contactsUnsubscribe = onSnapshot(
    contactsQuery,
    (snapshot) => {
      if (snapshot.empty) {
        savedContactsList.innerHTML = `
          <div class="empty-state" style="padding: 32px; text-align: center; color: var(--text-light);">
            <p>Nenhum contato salvo</p>
            <p style="font-size: 14px; margin-top: 8px;">Use a busca para encontrar usuários</p>
          </div>
        `;
        return;
      }
      
      savedContactsList.innerHTML = '';
      
      snapshot.forEach((docSnap) => {
        const contact = docSnap.data();
        renderContactItem(savedContactsList, contact, false);
      });
    },
    (error) => {
      console.error('[Contacts] Error loading saved contacts:', error);
      savedContactsList.textContent = '';
      const box = document.createElement('div');
      box.className = 'error-state';
      const title = document.createElement('p');
      title.textContent = 'Erro ao carregar contatos';
      const detail = document.createElement('p');
      detail.style.cssText = 'font-size: 14px; margin-top: 8px;';
      detail.textContent = error.message || '';
      box.appendChild(title);
      box.appendChild(detail);
      savedContactsList.appendChild(box);
    }
  );
  
  return contactsUnsubscribe;
}

/**
 * Search users by username or display name tokens
 * @param {string} query - Search query
 * @returns {Promise<void>}
 */
async function searchUsers(query) {
  const searchResults = document.getElementById('search-results');
  const currentUser = auth.currentUser;
  
  if (!currentUser) {
    searchResults.innerHTML = '<div class="error-state">Usuário não autenticado</div>';
    return;
  }
  
  try {
    // Validate query
    const trimmedQuery = query.trim();
    if (trimmedQuery.length < 2 || trimmedQuery.length > 80) {
      searchResults.innerHTML = '<div class="search-results-empty">Digite entre 2 e 80 caracteres</div>';
      return;
    }
    
    searchResults.innerHTML = '<div class="loading-indicator">Buscando...</div>';
    
    // Normalize query for username search
    const normalizedUsername = normalizeUsername(trimmedQuery);
    
    // Generate name search tokens
    const nameTokens = generateNameTokens(trimmedQuery);
    if (nameTokens.length > 4) {
      searchResults.innerHTML = '<div class="search-results-empty">Busque por até 4 palavras</div>';
      return;
    }
    
    const results = new Map();
    
    // Query 1: Exact username match
    if (normalizedUsername.length > 0) {
      try {
        const usernameDoc = await getDoc(doc(db, 'usernames', normalizedUsername));
        if (usernameDoc.exists()) {
          const entry = usernameDoc.data();
          if (entry.isDiscoverable && entry.userId && entry.userId !== currentUser.uid) {
            results.set(entry.userId, {
              contactUid: entry.userId,
              displayName: entry.displayName || 'Usuário',
              username: entry.username || normalizedUsername,
              bio: entry.bio || '',
              avatarUrl: entry.avatarUrl || ''
            });
          }
        }
      } catch (error) {
        console.error('[Contacts] Username search error:', error);
      }
    }
    
    // Query 2: Name token search (AND logic - all tokens must match)
    if (nameTokens.length > 0) {
      try {
        let tokenMatches = null;
        
        for (const token of nameTokens) {
          const tokenQuery = query(
            collection(db, 'usernames'),
            where('isDiscoverable', '==', true),
            where('nameSearchTokens', 'array-contains', token)
          );
          
          const tokenSnapshot = await getDocs(tokenQuery);
          
          // Build set of userIds that match this token
          const currentTokenMatches = new Set();
          tokenSnapshot.forEach((docSnap) => {
            const entry = docSnap.data();
            if (entry.userId && entry.userId !== currentUser.uid) {
              currentTokenMatches.add(entry.userId);
            }
          });
          
          // Intersect with previous results (AND logic)
          if (tokenMatches === null) {
            tokenMatches = currentTokenMatches;
          } else {
            tokenMatches = new Set([...tokenMatches].filter(uid => currentTokenMatches.has(uid)));
          }
          
          // Early exit if no matches
          if (tokenMatches.size === 0) {
            break;
          }
        }
        
        // Fetch full user data for matched userIds
        if (tokenMatches && tokenMatches.size > 0) {
          for (const userId of tokenMatches) {
            if (!results.has(userId)) {
              try {
                // Try to get from usernames collection first
                const usernamesSnapshot = await getDocs(
                  query(
                    collection(db, 'usernames'),
                    where('userId', '==', userId)
                  )
                );
                
                if (!usernamesSnapshot.empty) {
                  const entry = usernamesSnapshot.docs[0].data();
                  results.set(userId, {
                    contactUid: entry.userId,
                    displayName: entry.displayName || 'Usuário',
                    username: entry.username || '',
                    bio: entry.bio || '',
                    avatarUrl: entry.avatarUrl || ''
                  });
                }
              } catch (error) {
                console.error('[Contacts] Error fetching user data:', error);
              }
            }
          }
        }
      } catch (error) {
        console.error('[Contacts] Name token search error:', error);
      }
    }
    
    // Render results
    if (results.size === 0) {
      searchResults.innerHTML = '<div class="search-results-empty">Nenhum usuário encontrado</div>';
      return;
    }
    
    searchResults.innerHTML = '';
    
    for (const contact of results.values()) {
      renderContactItem(searchResults, contact, true);
    }
    
  } catch (error) {
    console.error('[Contacts] Search error:', error);
    searchResults.textContent = '';
    const box = document.createElement('div');
    box.className = 'error-state';
    const title = document.createElement('p');
    title.textContent = 'Erro ao buscar usuários';
    const detail = document.createElement('p');
    detail.style.cssText = 'font-size: 14px; margin-top: 8px;';
    detail.textContent = error.message || '';
    box.appendChild(title);
    box.appendChild(detail);
    searchResults.appendChild(box);
  }
}

/**
 * Render a contact item
 * @param {HTMLElement} container - Container to append item to
 * @param {object} contact - Contact data
 * @param {boolean} showAddButton - Whether to show 'Adicionar' button
 */
function renderContactItem(container, contact, showAddButton) {
  const initials = getInitials(contact.displayName);
  const bio = contact.bio ? (contact.bio.length > 60 ? contact.bio.substring(0, 60) + '...' : contact.bio) : '';
  
  const item = document.createElement('div');
  item.className = 'contact-item';
  
  // Create avatar container
  const avatarDiv = document.createElement('div');
  avatarDiv.className = 'contact-avatar';
  
  if (contact.avatarUrl && (contact.avatarUrl.startsWith('http://') || contact.avatarUrl.startsWith('https://'))) {
    const avatarImg = document.createElement('img');
    avatarImg.setAttribute('src', contact.avatarUrl);
    avatarImg.setAttribute('alt', contact.displayName || 'Avatar');
    avatarImg.style.cssText = 'width: 100%; height: 100%; border-radius: 50%; object-fit: cover;';
    avatarDiv.appendChild(avatarImg);
  } else {
    avatarDiv.textContent = initials;
  }
  
  // Create info container
  const infoDiv = document.createElement('div');
  infoDiv.className = 'contact-info';
  
  const nameDiv = document.createElement('div');
  nameDiv.className = 'contact-name';
  nameDiv.textContent = contact.displayName || 'Contato';
  infoDiv.appendChild(nameDiv);
  
  if (contact.username) {
    const usernameDiv = document.createElement('div');
    usernameDiv.className = 'contact-username';
    usernameDiv.textContent = '@' + contact.username;
    infoDiv.appendChild(usernameDiv);
  }
  
  if (bio) {
    const bioDiv = document.createElement('div');
    bioDiv.className = 'contact-bio';
    bioDiv.textContent = bio;
    infoDiv.appendChild(bioDiv);
  }
  
  item.appendChild(avatarDiv);
  item.appendChild(infoDiv);
  
  // Add button if needed
  if (showAddButton) {
    const addBtn = document.createElement('button');
    addBtn.className = 'add-contact-btn';
    addBtn.setAttribute('data-uid', contact.contactUid);
    addBtn.textContent = 'Adicionar';
    item.appendChild(addBtn);
  }
  
  // Click handler for contact item (not on button)
  item.addEventListener('click', async (e) => {
    // Don't trigger if clicking the add button
    if (e.target.classList.contains('add-contact-btn')) {
      return;
    }
    await startConversation(contact.contactUid);
  });
  
  // Click handler for add button
  if (showAddButton) {
    const addBtn = item.querySelector('.add-contact-btn');
    addBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      await addContact(contact.contactUid, contact);
      
      // Update button to show "Adicionado"
      addBtn.textContent = 'Adicionado';
      addBtn.disabled = true;
      addBtn.style.opacity = '0.6';
      addBtn.style.cursor = 'not-allowed';
    });
  }
  
  container.appendChild(item);
}

/**
 * Start or get conversation with a contact
 * @param {string} contactUid - Contact user ID
 * @returns {Promise<void>}
 */
async function startConversation(contactUid) {
  const currentUser = auth.currentUser;
  
  if (!currentUser) {
    showToast('Usuário não autenticado', 'error');
    return;
  }
  
  if (contactUid === currentUser.uid) {
    showToast('Não é possível conversar consigo mesmo', 'error');
    return;
  }
  
  try {
    // Get current user profile
    const currentProfileDoc = await getDoc(doc(db, 'users', currentUser.uid));
    if (!currentProfileDoc.exists()) {
      showToast('Perfil do usuário não encontrado', 'error');
      return;
    }
    const currentProfile = currentProfileDoc.data();
    
    // Get contact profile - try usernames collection first
    let contactProfile = null;
    
    // Try to find in usernames collection
    const usernamesQuery = query(
      collection(db, 'usernames'),
      where('userId', '==', contactUid)
    );
    const usernamesSnapshot = await getDocs(usernamesQuery);
    
    if (!usernamesSnapshot.empty) {
      contactProfile = usernamesSnapshot.docs[0].data();
    } else {
      // Fallback to users collection
      const contactDoc = await getDoc(doc(db, 'users', contactUid));
      if (contactDoc.exists()) {
        contactProfile = contactDoc.data();
      }
    }
    
    if (!contactProfile) {
      showToast('Perfil do contato não encontrado', 'error');
      return;
    }
    
    // Generate conversation ID
    const conversationId = generateConversationId(currentUser.uid, contactUid);
    
    // Check if conversation exists
    const conversationRef = doc(db, 'conversations', conversationId);
    const conversationSnap = await getDoc(conversationRef);
    
    // Prepare participant data
    const sortedUids = [currentUser.uid, contactUid].sort();
    
    if (!conversationSnap.exists()) {
      // Create new conversation
      const participantNames = {};
      participantNames[currentUser.uid] = currentProfile.displayName || 'Você';
      participantNames[contactUid] = contactProfile.displayName || 'Contato';
      
      const participantAvatars = {};
      if (currentProfile.avatarUrl) {
        participantAvatars[currentUser.uid] = currentProfile.avatarUrl;
      }
      if (contactProfile.avatarUrl) {
        participantAvatars[contactUid] = contactProfile.avatarUrl;
      }
      
      const unreadCounts = {};
      unreadCounts[currentUser.uid] = 0;
      unreadCounts[contactUid] = 0;
      
      await setDoc(conversationRef, {
        participantUids: sortedUids,
        participantNames: participantNames,
        participantAvatars: participantAvatars,
        lastMessage: '',
        lastMessageType: 'TEXT',
        lastMessageSenderId: '',
        lastMessageAt: serverTimestamp(),
        typingUserIds: [],
        unreadCounts: unreadCounts,
        hiddenFor: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      
      console.log('[Contacts] Conversation created:', conversationId);
    } else {
      // Update existing conversation
      const conversation = conversationSnap.data();
      const updates = {
        updatedAt: serverTimestamp()
      };
      
      // Remove currentUid from hiddenFor if present
      if (conversation.hiddenFor && conversation.hiddenFor.includes(currentUser.uid)) {
        updates.hiddenFor = conversation.hiddenFor.filter(uid => uid !== currentUser.uid);
      }
      
      // Refresh participant names
      updates.participantNames = {
        ...conversation.participantNames,
        [currentUser.uid]: currentProfile.displayName || 'Você',
        [contactUid]: contactProfile.displayName || 'Contato'
      };
      
      await setDoc(conversationRef, updates, { merge: true });
      
      console.log('[Contacts] Conversation updated:', conversationId);
    }
    
    // Save contact to saved contacts
    await addContact(contactUid, {
      contactUid: contactUid,
      displayName: contactProfile.displayName || 'Contato',
      username: contactProfile.username || '',
      bio: contactProfile.bio || '',
      avatarUrl: contactProfile.avatarUrl || '',
      emailHash: contactUid
    });
    
    // Call Supabase gateway to sync conversation
    try {
      await invokeGateway('sync_conversation', { conversationId });
      console.log('[Contacts] Supabase sync called');
    } catch (gatewayError) {
      console.error('[Contacts] Supabase gateway error (non-blocking):', gatewayError);
    }
    
    // Navigate to chat
    window.location.hash = `#/chat/${conversationId}`;
    
  } catch (error) {
    console.error('[Contacts] Start conversation error:', error);
    showToast('Erro ao iniciar conversa', 'error');
  }
}

/**
 * Add contact to saved contacts
 * @param {string} contactUid - Contact user ID
 * @param {object} contactData - Contact data
 * @returns {Promise<void>}
 */
async function addContact(contactUid, contactData) {
  const currentUser = auth.currentUser;
  
  if (!currentUser) {
    showToast('Usuário não autenticado', 'error');
    return;
  }
  
  try {
    const contactRef = doc(db, 'users', currentUser.uid, 'contacts', contactUid);
    const contactSnap = await getDoc(contactRef);
    
    const contactDoc = {
      contactUid: contactData.contactUid,
      displayName: contactData.displayName || 'Contato',
      username: contactData.username || '',
      bio: contactData.bio || '',
      avatarUrl: contactData.avatarUrl || '',
      emailHash: contactUid,
      updatedAt: serverTimestamp()
    };
    
    if (!contactSnap.exists()) {
      contactDoc.createdAt = serverTimestamp();
    }
    
    await setDoc(contactRef, contactDoc, { merge: true });
    
    showToast('Contato adicionado', 'success');
    console.log('[Contacts] Contact saved:', contactUid);
    
  } catch (error) {
    console.error('[Contacts] Add contact error:', error);
    showToast('Erro ao adicionar contato', 'error');
  }
}
