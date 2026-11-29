import { auth, db, messaging } from './firebase-config.js';
import { getToken, onMessage } from 'firebase/messaging';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { invokeGateway } from './supabase-service.js';

/**
 * VAPID public key from Firebase Console
 * Firebase Console > Project Settings > Cloud Messaging > Web Push certificates > Key pair
 */
export const VAPID_KEY = 'BHsCJYaQcpwEzDXe_mypc5YTn0siV4Lz-homSGfKzWg1LsRjuqh60QIN7G-qRoU-F0lueViOQQE4KiKTiic6YnY';

/**
 * Show toast notification
 * @param {string} message - Message text
 * @param {string} type - Toast type (success, error)
 */
function showToast(message, type = 'info') {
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
  `;
  
  document.body.appendChild(toast);
  
  setTimeout(() => {
    toast.remove();
  }, 3000);
}

/**
 * Request notification permission and get FCM token
 * @returns {Promise<void>}
 */
export async function requestNotificationPermission() {
  // Check if Notification API is supported
  if (!('Notification' in window)) {
    alert('Notificações não são suportadas neste navegador.');
    return;
  }
  
  // Check if Service Worker is available
  if (!('serviceWorker' in navigator)) {
    alert('Service Worker não é suportado neste navegador.');
    return;
  }
  
  // Check if messaging is initialized
  if (!messaging) {
    alert('Firebase Messaging não está disponível. Certifique-se de usar HTTPS ou localhost.');
    return;
  }
  
  try {
    // Request permission
    const permission = await Notification.requestPermission();
    
    if (permission === 'granted') {
      console.log('[Notifications] Permission granted');
      
      // Check VAPID key
      if (VAPID_KEY === 'YOUR_VAPID_PUBLIC_KEY') {
        console.error('[Notifications] VAPID_KEY not configured. Replace with actual key from Firebase Console.');
        showToast('Erro: VAPID_KEY não configurada. Consulte o desenvolvedor.', 'error');
        return;
      }
      
      // Get service worker registration
      const registration = await navigator.serviceWorker.ready;
      
      // Get FCM token
      const token = await getToken(messaging, {
        vapidKey: VAPID_KEY,
        serviceWorkerRegistration: registration
      });
      
      if (token) {
        console.log('[Notifications] FCM token retrieved:', token);
        
        // Store token in Firestore
        const currentUser = auth.currentUser;
        if (currentUser) {
          const userRef = doc(db, 'users', currentUser.uid);
          await updateDoc(userRef, {
            fcmToken: token,
            updatedAt: serverTimestamp()
          });
          
          console.log('[Notifications] FCM token stored in Firestore');
          
          // Sync to Supabase
          try {
            await invokeGateway('sync_profile');
            console.log('[Notifications] Profile synced to Supabase');
          } catch (syncError) {
            console.error('[Notifications] Supabase sync error (non-blocking):', syncError);
          }
          
          showToast('Notificações ativadas', 'success');
        }
      } else {
        console.error('[Notifications] No FCM token retrieved');
        showToast('Erro ao obter token de notificação', 'error');
      }
      
    } else if (permission === 'denied') {
      console.warn('[Notifications] Permission denied');
      showToast('Permissão de notificação negada', 'error');
    } else {
      console.warn('[Notifications] Permission dismissed');
    }
    
  } catch (error) {
    console.error('[Notifications] Error requesting permission:', error);
    showToast('Erro ao ativar notificações: ' + error.message, 'error');
  }
}

/**
 * Show browser notification
 * @param {string} title - Notification title
 * @param {string} body - Notification body
 * @param {string} conversationId - Conversation ID
 */
function showBrowserNotification(title, body, conversationId) {
  if (!('Notification' in window) || Notification.permission !== 'granted') {
    return;
  }
  
  try {
    const notification = new Notification(title, {
      body: body,
      icon: '/assets/icons/icon-192.png',
      badge: '/assets/icons/icon-192.png',
      tag: conversationId,
      requireInteraction: false
    });
    
    // Handle notification click
    notification.onclick = () => {
      window.focus();
      window.location.hash = `#/chat/${conversationId}`;
      notification.close();
    };
    
    console.log('[Notifications] Browser notification shown');
  } catch (error) {
    console.error('[Notifications] Error showing notification:', error);
  }
}

/**
 * Register foreground message handler
 * Handles FCM messages when app is in foreground
 */
export function registerForegroundMessageHandler() {
  if (!messaging) {
    console.warn('[Notifications] Messaging not available, skipping foreground handler registration');
    return;
  }
  
  try {
    onMessage(messaging, async (payload) => {
      console.log('[Notifications] Foreground message received:', payload);
      
      const { senderName, messagePreview, conversationId } = payload.data || {};
      
      if (senderName && messagePreview) {
        showBrowserNotification(senderName, messagePreview, conversationId);
        
        // Update unread count in Firestore
        if (conversationId) {
          try {
            const currentUser = auth.currentUser;
            if (currentUser) {
              const { doc, getDoc, updateDoc } = await import('firebase/firestore');
              const conversationRef = doc(db, 'conversations', conversationId);
              const conversationSnap = await getDoc(conversationRef);
              
              if (conversationSnap.exists()) {
                const conversation = conversationSnap.data();
                const currentUnread = conversation.unreadCounts?.[currentUser.uid] || 0;
                
                // Increment unread count
                const updatedUnreads = { ...conversation.unreadCounts };
                updatedUnreads[currentUser.uid] = currentUnread + 1;
                
                await updateDoc(conversationRef, {
                  unreadCounts: updatedUnreads
                });
                
                console.log('[Notifications] Unread count updated for conversation:', conversationId);
              }
            }
          } catch (error) {
            console.error('[Notifications] Error updating unread count:', error);
          }
        }
      }
    });
    
    console.log('[Notifications] Foreground message handler registered');
  } catch (error) {
    console.error('[Notifications] Error registering foreground handler:', error);
  }
}
