import { auth, db } from './firebase-config.js';
import { 
  collection, 
  query, 
  where, 
  orderBy, 
  onSnapshot, 
  addDoc, 
  updateDoc, 
  doc, 
  serverTimestamp, 
  arrayUnion, 
  arrayRemove, 
  increment,
  getDoc,
  getDocs,
  limit
} from 'firebase/firestore';
import { invokeGateway } from './supabase-service.js';

// Active listeners for cleanup
let activeListeners = [];

/**
 * Generate deterministic conversation ID from two user IDs
 * Matches Android ConversationIdUtil pattern
 * @param {string} uid1 - First user ID
 * @param {string} uid2 - Second user ID
 * @returns {string} Conversation ID
 */
function isGroupConversation(conversation) {
  return Boolean(
    conversation?.isGroup ||
    (typeof conversation?.groupName === 'string' && conversation.groupName.trim().length > 0) ||
    (Array.isArray(conversation?.participantUids) && conversation.participantUids.length > 2)
  );
}

function renderErrorBox(container, headingText, detailText, extraStyle = '') {
  container.textContent = '';
  const wrapper = document.createElement('div');
  wrapper.className = 'error-state';
  if (extraStyle) wrapper.style.cssText = extraStyle;

  const heading = document.createElement('p');
  heading.textContent = headingText;

  const detail = document.createElement('p');
  detail.style.cssText = 'font-size: 14px; margin-top: 8px;';
  detail.textContent = detailText || '';

  wrapper.appendChild(heading);
  wrapper.appendChild(detail);
  container.appendChild(wrapper);
}

export function generateConversationId(uid1, uid2) {
  const sorted = [uid1.trim(), uid2.trim()].sort();
  return `${sorted[0]}_${sorted[1]}`;
}

/**
 * Format Firestore timestamp to human-readable string
 * @param {object} timestamp - Firestore Timestamp
 * @returns {string} Formatted time string
 */
function formatTimestamp(timestamp) {
  if (!timestamp || !timestamp.toDate) {
    return '';
  }
  
  const date = timestamp.toDate();
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const messageDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  
  // If today, return HH:mm
  if (messageDate.getTime() === today.getTime()) {
    const hours = date.getHours().toString().padStart(2, '0');
    const minutes = date.getMinutes().toString().padStart(2, '0');
    return `${hours}:${minutes}`;
  }
  
  // If yesterday
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (messageDate.getTime() === yesterday.getTime()) {
    return 'Ontem';
  }
  
  // If this year, return DD/MM
  if (date.getFullYear() === now.getFullYear()) {
    const day = date.getDate().toString().padStart(2, '0');
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    return `${day}/${month}`;
  }
  
  // Older, return DD/MM/YYYY
  const day = date.getDate().toString().padStart(2, '0');
  const month = (date.getMonth() + 1).toString().padStart(2, '0');
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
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
 * Scroll messages list to bottom
 */
function scrollToBottom() {
  setTimeout(() => {
    const messagesList = document.getElementById('messages-list');
    if (messagesList) {
      messagesList.scrollTop = messagesList.scrollHeight;
    }
  }, 100);
}

/**
 * Cleanup active Firestore listeners
 */
function cleanupListeners() {
  activeListeners.forEach(unsubscribe => {
    if (typeof unsubscribe === 'function') {
      unsubscribe();
    }
  });
  activeListeners = [];
}

/**
 * Render chat list screen
 * Displays all conversations where current user is participant
 * @returns {function} Unsubscribe function for cleanup
 */
export function renderChatList() {
  // Cleanup previous listeners
  cleanupListeners();
  
  const app = document.getElementById('app');
  const currentUser = auth.currentUser;
  
  if (!currentUser) {
    console.error('[Chat] User not authenticated');
    window.location.hash = '#/login';
    return () => {};
  }
  
  app.innerHTML = `
    <div class="chat-header">
      <h1 class="header-title">ZapChat</h1>
      <div class="header-actions">
        <button id="profile-btn" class="btn btn-secondary" style="padding: 8px 16px; font-size: 14px; margin-right: 8px;">
          Perfil
        </button>
        <button id="contacts-btn" class="btn btn-secondary" style="padding: 8px 16px; font-size: 14px; margin-right: 8px;">
          Contatos
        </button>
        <button id="logout-btn" class="btn btn-secondary" style="padding: 8px 16px; font-size: 14px;">
          Sair
        </button>
      </div>
    </div>
    <div id="chat-list" class="chat-list-container">
      <div class="loading-indicator">Carregando conversas...</div>
    </div>
  `;
  
  // Setup profile button
  const profileBtn = document.getElementById('profile-btn');
  profileBtn.addEventListener('click', () => {
    window.location.hash = '#/profile';
  });
  
  // Setup contacts button
  const contactsBtn = document.getElementById('contacts-btn');
  contactsBtn.addEventListener('click', () => {
    window.location.hash = '#/contacts';
  });
  
  // Setup logout button
  const logoutBtn = document.getElementById('logout-btn');
  logoutBtn.addEventListener('click', async () => {
    try {
      // Import setUserOnline from profile module
      const { setUserOnline } = await import('./profile.js');
      await setUserOnline(false);
      await auth.signOut();
      console.log('[Chat] User signed out');
      window.location.hash = '#/login';
    } catch (error) {
      console.error('[Chat] Logout error:', error);
      alert('Erro ao sair. Tente novamente.');
    }
  });
  
  // Setup Firestore query for conversations
  const conversationsQuery = query(
    collection(db, 'conversations'),
    where('participantUids', 'array-contains', currentUser.uid),
    orderBy('lastMessageAt', 'desc')
  );
  
  // Attach snapshot listener
  const unsubscribe = onSnapshot(
    conversationsQuery,
    (snapshot) => {
      const chatList = document.getElementById('chat-list');
      
      if (snapshot.empty) {
        chatList.innerHTML = `
          <div class="empty-state" style="padding: 32px; text-align: center; color: var(--text-light);">
            <p>Nenhuma conversa ainda</p>
            <p style="font-size: 14px; margin-top: 8px;">Adicione contatos para começar a conversar</p>
          </div>
        `;
        return;
      }
      
      chatList.innerHTML = '';
      
      snapshot.forEach((docSnap) => {
        const conversation = docSnap.data();
        const conversationId = docSnap.id;
        
        const isGroup = isGroupConversation(conversation);
        const otherUid = isGroup
          ? ''
          : (conversation.participantUids?.find(uid => uid !== currentUser.uid) || '');
        const displayName = isGroup
          ? (conversation.groupName?.trim() || 'Grupo ZapChat')
          : (conversation.participantNames?.[otherUid] || 'Contato ZapChat');
        const otherAvatar = isGroup ? null : conversation.participantAvatars?.[otherUid];
        const unreadCount = conversation.unreadCounts?.[currentUser.uid] || 0;
        
        // Format last message preview
        let lastMessageText = conversation.lastMessage || '';
        if (conversation.lastMessageType === 'IMAGE') {
          lastMessageText = '📷 Foto';
        } else if (conversation.lastMessageType === 'FILE') {
          lastMessageText = '📎 Arquivo';
        } else if (lastMessageText.length > 50) {
          lastMessageText = lastMessageText.substring(0, 50) + '...';
        }
        
        const timestamp = formatTimestamp(conversation.lastMessageAt);
        const initials = getInitials(displayName);
        
        // Create conversation item - using DOM methods to prevent XSS
        const item = document.createElement('div');
        item.className = 'chat-list-item';
        
        // Create avatar container
        const avatarDiv = document.createElement('div');
        avatarDiv.className = 'chat-avatar';
        
        if (otherAvatar && (otherAvatar.startsWith('http://') || otherAvatar.startsWith('https://'))) {
          const avatarImg = document.createElement('img');
          avatarImg.setAttribute('src', otherAvatar);
          avatarImg.setAttribute('alt', displayName);
          avatarImg.style.cssText = 'width: 100%; height: 100%; border-radius: 50%; object-fit: cover;';
          avatarDiv.appendChild(avatarImg);
        } else {
          avatarDiv.textContent = initials;
        }
        
        // Create preview container
        const previewDiv = document.createElement('div');
        previewDiv.className = 'chat-preview';
        
        // Create top row (name + time)
        const topRow = document.createElement('div');
        topRow.style.cssText = 'display: flex; justify-content: space-between; align-items: center;';
        
        const nameSpan = document.createElement('span');
        nameSpan.className = 'chat-name';
        nameSpan.textContent = displayName;
        
        const timeSpan = document.createElement('span');
        timeSpan.className = 'chat-time';
        timeSpan.textContent = timestamp;
        
        topRow.appendChild(nameSpan);
        topRow.appendChild(timeSpan);
        
        // Create bottom row (message + badge)
        const bottomRow = document.createElement('div');
        bottomRow.style.cssText = 'display: flex; justify-content: space-between; align-items: center; gap: 8px;';
        
        const messageSpan = document.createElement('span');
        messageSpan.className = 'chat-last-message';
        messageSpan.textContent = lastMessageText;
        
        bottomRow.appendChild(messageSpan);
        
        if (unreadCount > 0) {
          const badge = document.createElement('span');
          badge.className = 'unread-badge';
          badge.textContent = unreadCount.toString();
          bottomRow.appendChild(badge);
        }
        
        previewDiv.appendChild(topRow);
        previewDiv.appendChild(bottomRow);
        
        item.appendChild(avatarDiv);
        item.appendChild(previewDiv);
        
        // Click handler to navigate to chat detail
        item.addEventListener('click', () => {
          window.location.hash = `#/chat/${conversationId}`;
        });
        
        chatList.appendChild(item);
      });
    },
    (error) => {
      console.error('[Chat] Error loading conversations:', error);
      const chatList = document.getElementById('chat-list');
      renderErrorBox(
        chatList,
        'Erro ao carregar conversas',
        error.message,
        'padding: 32px; text-align: center; color: #c53030;'
      );
    }
  );
  
  activeListeners.push(unsubscribe);
  return unsubscribe;
}

/**
 * Render chat detail screen
 * Displays message history and real-time messages for a conversation
 * @param {string} conversationId - Conversation ID
 * @returns {function} Unsubscribe function for cleanup
 */
export function renderChatDetail(conversationId) {
  // Cleanup previous listeners
  cleanupListeners();
  
  if (!conversationId) {
    console.error('[Chat] Invalid conversation ID');
    window.location.hash = '#/chats';
    return () => {};
  }
  
  const app = document.getElementById('app');
  const currentUser = auth.currentUser;
  
  if (!currentUser) {
    console.error('[Chat] User not authenticated');
    window.location.hash = '#/login';
    return () => {};
  }
  
  app.innerHTML = `
    <div class="chat-detail-container" style="display: flex; flex-direction: column; height: 100vh;">
      <div class="chat-header">
        <button id="back-btn" class="btn-icon" style="background: none; border: none; color: white; font-size: 24px; cursor: pointer; padding: 4px 8px;">
          ←
        </button>
        <div style="flex: 1;">
          <div id="chat-other-name" class="header-title" style="font-size: 18px;">Carregando...</div>
          <div id="chat-online-status" style="font-size: 12px; opacity: 0.9;"></div>
        </div>
      </div>
      <div id="messages-list" style="flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 8px; background-color: #e5ddd5;"></div>
      <div id="typing-indicator" class="typing-indicator" style="display: none;">digitando...</div>
      <form id="message-input-form" class="message-input-form">
        <input 
          type="text" 
          id="message-input" 
          class="input-field" 
          placeholder="Mensagem" 
          autocomplete="off"
          style="margin: 0;"
        >
        <button type="submit" id="send-btn" class="btn btn-primary" style="padding: 12px 20px;">
          Enviar
        </button>
      </form>
    </div>
  `;
  
  // Setup back button
  const backBtn = document.getElementById('back-btn');
  backBtn.addEventListener('click', () => {
    window.location.hash = '#/chats';
  });
  
  // Typing indicator state
  let typingTimeout = null;
  
  // Setup conversation listener
  const conversationRef = doc(db, 'conversations', conversationId);
  const unsubscribeConversation = onSnapshot(
    conversationRef,
    (docSnap) => {
      if (!docSnap.exists()) {
        console.error('[Chat] Conversation not found');
        window.location.hash = '#/chats';
        return;
      }
      
      const conversation = docSnap.data();
      const isGroup = isGroupConversation(conversation);
      const otherUid = isGroup
        ? ''
        : (conversation.participantUids?.find(uid => uid !== currentUser.uid) || '');
      const displayName = isGroup
        ? (conversation.groupName?.trim() || 'Grupo ZapChat')
        : (conversation.participantNames?.[otherUid] || 'Contato ZapChat');
      
      // Update header
      document.getElementById('chat-other-name').textContent = displayName;
      const statusEl = document.getElementById('chat-online-status');
      const inputEl = document.getElementById('message-input');
      const sendBtnEl = document.getElementById('send-btn');
      const typingIndicator = document.getElementById('typing-indicator');

      if (isGroup) {
        statusEl.textContent = 'Grupos ainda não são suportados no PWA';
        inputEl.disabled = true;
        inputEl.placeholder = 'Grupos ainda não são suportados no PWA';
        sendBtnEl.disabled = true;
        typingIndicator.style.display = 'none';
      } else {
        statusEl.textContent = '';
        inputEl.disabled = false;
        inputEl.placeholder = 'Mensagem';
        sendBtnEl.disabled = false;
        const isOtherTyping = conversation.typingUserIds?.includes(otherUid);
        typingIndicator.style.display = isOtherTyping ? 'block' : 'none';
      }
    },
    (error) => {
      console.error('[Chat] Error loading conversation:', error);
    }
  );
  
  activeListeners.push(unsubscribeConversation);
  
  // Setup messages listener
  const messagesQuery = query(
    collection(db, 'conversations', conversationId, 'messages'),
    where('participantUids', 'array-contains', currentUser.uid),
    orderBy('createdAt', 'asc')
  );
  
  const unsubscribeMessages = onSnapshot(
    messagesQuery,
    (snapshot) => {
      const messagesList = document.getElementById('messages-list');
      
      if (snapshot.empty) {
        messagesList.innerHTML = `
          <div style="text-align: center; color: var(--text-light); padding: 32px;">
            Nenhuma mensagem ainda. Envie uma para começar!
          </div>
        `;
        return;
      }
      
      messagesList.innerHTML = '';
      
      snapshot.forEach((docSnap) => {
        const message = docSnap.data();
        const isSent = message.senderId === currentUser.uid;
        
        // Create message bubble using DOM methods to prevent XSS
        const bubble = document.createElement('div');
        bubble.className = `message-bubble ${isSent ? 'sent' : 'received'}`;
        
        // Handle different message types
        if (message.messageType === 'IMAGE' && message.mediaUrl) {
          const mediaUrl = message.mediaUrl || '';
          if (mediaUrl.startsWith('http://') || mediaUrl.startsWith('https://')) {
            const img = document.createElement('img');
            img.setAttribute('src', mediaUrl);
            img.setAttribute('alt', 'Imagem');
            img.style.cssText = 'max-width: 100%; border-radius: 8px; margin-bottom: 4px;';
            bubble.appendChild(img);
          }
        } else if (message.messageType === 'FILE' && message.mediaUrl) {
          const fileDiv = document.createElement('div');
          fileDiv.style.cssText = 'display: flex; align-items: center; gap: 8px; margin-bottom: 4px;';
          
          const iconSpan = document.createElement('span');
          iconSpan.style.fontSize = '20px';
          iconSpan.textContent = '📎';
          
          const nameSpan = document.createElement('span');
          nameSpan.style.textDecoration = 'underline';
          nameSpan.textContent = message.mediaName || 'Arquivo';
          
          fileDiv.appendChild(iconSpan);
          fileDiv.appendChild(nameSpan);
          bubble.appendChild(fileDiv);
        }
        
        // Add text content - safe from XSS
        if (message.content) {
          const contentDiv = document.createElement('div');
          contentDiv.textContent = message.content;
          bubble.appendChild(contentDiv);
        }
        
        // Add timestamp and status
        const timestamp = formatTimestamp(message.createdAt);
        const statusIcon = isSent ? (message.status === 'READ' ? '✓✓' : '✓') : '';
        
        const metaDiv = document.createElement('div');
        metaDiv.style.cssText = 'display: flex; justify-content: flex-end; gap: 4px; font-size: 11px; margin-top: 4px; opacity: 0.8;';
        
        const timeSpan = document.createElement('span');
        timeSpan.textContent = timestamp;
        metaDiv.appendChild(timeSpan);
        
        if (statusIcon) {
          const statusSpan = document.createElement('span');
          statusSpan.textContent = statusIcon;
          metaDiv.appendChild(statusSpan);
        }
        
        bubble.appendChild(metaDiv);
        messagesList.appendChild(bubble);
      });
      
      scrollToBottom();
    },
    (error) => {
      console.error('[Chat] Error loading messages:', error);
    }
  );
  
  activeListeners.push(unsubscribeMessages);
  
  // Setup message input typing indicator
  const messageInput = document.getElementById('message-input');
  messageInput.addEventListener('input', async () => {
    // Clear previous timeout
    if (typingTimeout) {
      clearTimeout(typingTimeout);
    }
    
    // Update typing status to true
    try {
      await updateDoc(conversationRef, {
        typingUserIds: arrayUnion(currentUser.uid)
      });
    } catch (error) {
      console.error('[Chat] Error updating typing status:', error);
    }
    
    // Set timeout to clear typing status after 2.5s
    typingTimeout = setTimeout(async () => {
      try {
        await updateDoc(conversationRef, {
          typingUserIds: arrayRemove(currentUser.uid)
        });
      } catch (error) {
        console.error('[Chat] Error clearing typing status:', error);
      }
    }, 2500);
  });
  
  // Setup message send form
  const messageForm = document.getElementById('message-input-form');
  messageForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const content = messageInput.value.trim();
    if (!content) return;
    
    // Clear input immediately for better UX
    messageInput.value = '';
    
    try {
      await sendTextMessage(conversationId, content);
    } catch (error) {
      console.error('[Chat] Error sending message:', error);
      alert('Erro ao enviar mensagem. Tente novamente.');
      // Restore message in input
      messageInput.value = content;
    }
  });
  
  // Mark conversation as read when opened
  markConversationRead(conversationId).catch(error => {
    console.error('[Chat] Error marking conversation as read:', error);
  });
  
  return () => {
    // Clear typing status before cleanup
    if (conversationId && currentUser) {
      updateDoc(conversationRef, {
        typingUserIds: arrayRemove(currentUser.uid)
      }).catch(err => console.warn('[Chat] Typing cleanup failed:', err));
    }
    cleanupListeners();
  };
}

/**
 * Send text message to conversation
 * @param {string} conversationId - Conversation ID
 * @param {string} content - Message content
 * @returns {Promise<void>}
 */
export async function sendTextMessage(conversationId, content) {
  const currentUser = auth.currentUser;
  
  if (!currentUser) {
    throw new Error('User not authenticated');
  }
  
  const trimmedContent = content.trim();
  if (!trimmedContent) {
    throw new Error('Message content is empty');
  }
  
  try {
    // Get conversation doc to retrieve participantUids
    const conversationRef = doc(db, 'conversations', conversationId);
    const conversationSnap = await getDoc(conversationRef);
    
    if (!conversationSnap.exists()) {
      throw new Error('Conversation not found');
    }
    
    const conversation = conversationSnap.data();
    if (isGroupConversation(conversation)) {
      throw new Error('Grupos ainda não são suportados no PWA');
    }
    const participantUids = conversation.participantUids || [];
    
    if (participantUids.length !== 2) {
      throw new Error('Invalid conversation participants');
    }
    
    const otherUid = participantUids.find(uid => uid !== currentUser.uid);
    if (!otherUid) {
      throw new Error('Other participant not found');
    }
    
    // Add message to messages subcollection
    const messagesRef = collection(db, 'conversations', conversationId, 'messages');
    const messageDoc = await addDoc(messagesRef, {
      conversationId: conversationId,
      senderId: currentUser.uid,
      participantUids: participantUids,
      content: trimmedContent.substring(0, 4000),
      messageType: 'TEXT',
      status: 'SENT',
      deleted: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    
    console.log('[Chat] Message created:', messageDoc.id);
    
    // Update conversation doc without overwriting the unreadCounts map
    const preview = trimmedContent.substring(0, 200);
    
    await updateDoc(conversationRef, {
      lastMessage: preview,
      lastMessageType: 'TEXT',
      lastMessageSenderId: currentUser.uid,
      lastMessageAt: serverTimestamp(),
      [`unreadCounts.${currentUser.uid}`]: 0,
      [`unreadCounts.${otherUid}`]: increment(1),
      typingUserIds: arrayRemove(currentUser.uid),
      updatedAt: serverTimestamp()
    });
    
    console.log('[Chat] Conversation updated');
    
    // Get Firebase ID token
    const idToken = await currentUser.getIdToken();
    
    // Call Supabase gateway to trigger push notification
    try {
      await invokeGateway('send_message', {
        conversationId: conversationId,
        messageId: messageDoc.id
      });
      console.log('[Chat] Supabase gateway called successfully');
    } catch (gatewayError) {
      console.error('[Chat] Supabase gateway error (non-blocking):', gatewayError);
      // Don't throw - message was already sent to Firestore
    }
    
  } catch (error) {
    console.error('[Chat] Send message error:', error);
    throw error;
  }
}

/**
 * Mark conversation as read (reset unread count and update message status)
 * @param {string} conversationId - Conversation ID
 * @returns {Promise<void>}
 */
export async function markConversationRead(conversationId) {
  const currentUser = auth.currentUser;
  
  if (!currentUser || !conversationId) {
    return;
  }
  
  try {
    // Get conversation
    const conversationRef = doc(db, 'conversations', conversationId);
    const conversationSnap = await getDoc(conversationRef);
    
    if (!conversationSnap.exists()) {
      return;
    }
    
    const conversation = conversationSnap.data();
    if (isGroupConversation(conversation)) {
      return;
    }
    const currentUnread = conversation.unreadCounts?.[currentUser.uid] || 0;
    
    // Query unread messages (messages sent by other user, not READ)
    const messagesQuery = query(
      collection(db, 'conversations', conversationId, 'messages'),
      where('senderId', '!=', currentUser.uid),
      limit(25)
    );
    
    const messagesSnap = await getDocs(messagesQuery);
    
    // Update unread messages to READ status
    const updatePromises = [];
    messagesSnap.forEach((docSnap) => {
      const message = docSnap.data();
      if (message.status !== 'READ') {
        const messageRef = doc(db, 'conversations', conversationId, 'messages', docSnap.id);
        updatePromises.push(
          updateDoc(messageRef, {
            status: 'READ',
            updatedAt: serverTimestamp()
          })
        );
      }
    });
    
    await Promise.all(updatePromises);
    
    // Reset unread count for current user if > 0 without overwriting the map
    if (currentUnread > 0) {
      await updateDoc(conversationRef, {
        [`unreadCounts.${currentUser.uid}`]: 0,
        updatedAt: serverTimestamp()
      });
    }
    
    console.log('[Chat] Conversation marked as read');
  } catch (error) {
    console.error('[Chat] Mark read error:', error);
    // Don't throw - this is a non-critical operation
  }
}

