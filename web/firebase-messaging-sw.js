// Firebase Messaging Service Worker for background notifications
importScripts('https://www.gstatic.com/firebasejs/10.7.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.7.1/firebase-messaging-compat.js');

// Firebase configuration (must match main app config)
const firebaseConfig = {
  apiKey: "AIzaSyBmD8BopwHr42HrXc0QI3rg8R0IGiw1ipg",
  authDomain: "gen-lang-client-0740582324.firebaseapp.com",
  databaseURL: "https://gen-lang-client-0740582324-default-rtdb.firebaseio.com",
  projectId: "gen-lang-client-0740582324",
  storageBucket: "gen-lang-client-0740582324.firebasestorage.app",
  messagingSenderId: "422833785143",
  appId: "1:422833785143:web:b7668aa52ab3fb0e91b2b2"
};

// Initialize Firebase app
firebase.initializeApp(firebaseConfig);

// Retrieve Firebase Messaging instance
const messaging = firebase.messaging();

// Handle background messages
messaging.onBackgroundMessage((payload) => {
  console.log('[firebase-messaging-sw] Received background message:', payload);

  const notificationTitle = payload.data?.senderName || 'Nova mensagem';
  const notificationOptions = {
    body: payload.data?.messagePreview || 'Você recebeu uma nova mensagem',
    icon: '/assets/icons/icon-192.png',
    badge: '/assets/icons/icon-192.png',
    tag: payload.data?.conversationId || 'default',
    data: {
      conversationId: payload.data?.conversationId,
      url: payload.data?.conversationId 
        ? `/#/chat/${payload.data.conversationId}` 
        : '/#/chats'
    }
  };

  self.registration.showNotification(notificationTitle, notificationOptions);
});

// Handle notification click
self.addEventListener('notificationclick', (event) => {
  console.log('[firebase-messaging-sw] Notification click:', event);
  event.notification.close();

  const urlToOpen = event.notification.data?.url || '/#/chats';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        // Check if a window is already open
        for (const client of clientList) {
          if (client.url.includes(self.location.origin) && 'focus' in client) {
            client.focus();
            client.postMessage({
              type: 'NOTIFICATION_CLICK',
              url: urlToOpen
            });
            return;
          }
        }
        // Open new window if none exists
        if (clients.openWindow) {
          return clients.openWindow(urlToOpen);
        }
      })
  );
});
