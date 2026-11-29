# ZapChat PWA Implementation Plan

## Overview
Create a Progressive Web App version of ZapChat using vanilla JavaScript, Firebase (Auth, Firestore, FCM), and Supabase (Edge Functions, Storage, Realtime). The PWA will be created from scratch at `c:\projetos\ZapChat\web\` and will replicate the Android app's core functionality: authentication, real-time messaging, contacts, user search, profile management, and push notifications.

## Architecture Summary
- **Frontend**: Vanilla JS ES6+ modules, HTML5, CSS3, SPA with hash-based routing
- **Auth**: Firebase Authentication (email/password)
- **Database**: Firestore with real-time snapshot listeners
- **Backend**: Supabase Edge Functions via zapchat-gateway (sync_profile, sync_conversation, send_message)
- **Storage**: Supabase Storage for media uploads
- **Real-time**: Firestore snapshot listeners + optional Supabase Realtime WebSocket
- **Push**: Firebase Cloud Messaging (FCM) web push with VAPID
- **Offline**: Service Worker with cache-first strategy for app shell

## Firestore Collection Paths & Query Patterns

### Collections
1. **users/{uid}** - User profiles
   - Fields: userId, email, displayName, username, isDiscoverable, bio, avatarUrl, online, showOnlineStatus, fcmToken, lastSeenAt, createdAt, updatedAt
   - Queries: `doc(db, 'users', uid)` for profile read/update

2. **presence/{uid}** - Real-time online status (denormalized from users for performance)
   - Fields: userId, displayName, bio, avatarUrl, online, showOnlineStatus, lastSeenAt, createdAt, updatedAt
   - Queries: `doc(db, 'presence', uid)` for online status updates

3. **usernames/{username}** - Username index for user search
   - Fields: id (=username), userId, username, displayName, nameSearchTokens[], bio, avatarUrl, isDiscoverable, createdAt
   - Queries: 
     - Exact username: `doc(db, 'usernames', normalizedUsername)`
     - Name search: `query(collection(db, 'usernames'), where('isDiscoverable', '==', true), where('nameSearchTokens', 'array-contains', token), limit(30))`

4. **conversations/{conversationId}** - Conversation metadata
   - ID pattern: Deterministic sorted join `${uid1}_${uid2}` (uids sorted alphabetically)
   - Fields: id, participantUids[], participantNames{}, participantAvatars{}, lastMessage, lastMessageType, lastMessageSenderId, lastMessageAt, typingUserIds[], unreadCounts{}, hiddenFor[], createdAt, updatedAt
   - Queries: `query(collection(db, 'conversations'), where('participantUids', 'array-contains', currentUid), orderBy('lastMessageAt', 'desc'))`

5. **conversations/{conversationId}/messages/{messageId}** - Messages subcollection
   - Fields: id, conversationId, senderId, participantUids[], content, mediaUrl, mediaName, messageType (TEXT|IMAGE|FILE), status (SENT|DELIVERED|READ), deleted, createdAt, updatedAt
   - Queries: `query(collection(db, 'conversations', conversationId, 'messages'), where('participantUids', 'array-contains', currentUid), orderBy('createdAt', 'asc'))`

6. **users/{uid}/contacts/{contactUid}** - Saved contacts (private subcollection)
   - Fields: id, contactUid, displayName, bio, avatarUrl, username, emailHash, createdAt, updatedAt
   - Queries: `query(collection(db, 'users', currentUid, 'contacts'), orderBy('displayName', 'asc'))`

## File-by-File Implementation Breakdown

### 1. web/index.html
**Purpose**: SPA shell, entry point  
**Key elements**:
- `<!DOCTYPE html>` with `<html lang="pt-BR">`
- `<head>`: viewport meta, theme-color meta, link to manifest.json, link to css/styles.css
- Firebase SDK v10 import via import maps or ESM CDN:
  ```html
  <script type="importmap">
  {
    "imports": {
      "firebase/app": "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js",
      "firebase/auth": "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js",
      "firebase/firestore": "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js",
      "firebase/messaging": "https://www.gstatic.com/firebasejs/10.7.1/firebase-messaging.js"
    }
  }
  </script>
  ```
- `<body>`: `<div id="app"></div>`, `<script type="module" src="js/app.js"></script>`

### 2. web/manifest.json
**Purpose**: PWA manifest for installability  
**Key fields**:
```json
{
  "name": "ZapChat",
  "short_name": "ZapChat",
  "description": "Mensagens em tempo real",
  "start_url": "./",
  "display": "standalone",
  "background_color": "#075E54",
  "theme_color": "#075E54",
  "orientation": "portrait-primary",
  "icons": [
    {"src": "assets/icons/icon-192.png", "sizes": "192x192", "type": "image/png"},
    {"src": "assets/icons/icon-512.png", "sizes": "512x512", "type": "image/png"}
  ]
}
```

### 3. web/service-worker.js
**Purpose**: Offline caching, PWA installability  
**Key functions**:
- `install` event: Cache app shell assets (index.html, css/styles.css, js/*.js, assets/icons/*.png) in CACHE_NAME v1
- `activate` event: Delete old caches
- `fetch` event: 
  - Cache-first for app shell assets (check cache, fallback to network)
  - Network-first for Firebase/Supabase API calls (try network, fallback to cache for offline resilience)
- Cache strategy: Use `caches.match()` for reads, `cache.put()` for writes

### 4. web/firebase-messaging-sw.js
**Purpose**: FCM background message handler  
**Key functions**:
- Import Firebase Messaging SDK: `importScripts('https://www.gstatic.com/firebasejs/10.7.1/firebase-app-compat.js')` and firebase-messaging-compat
- Initialize Firebase app with same config as main app
- `onBackgroundMessage(messaging, payload => ...)`: Extract `senderName`, `messagePreview`, `conversationId` from `payload.data`, call `self.registration.showNotification(senderName, {body: messagePreview, icon, badge, tag: conversationId, data: {url: `/#/chat/${conversationId}`}})`
- `notificationclick` event: Open or focus client at `data.url`

### 5. web/js/firebase-config.js
**Purpose**: Firebase initialization, exports auth/db/messaging instances  
**Key exports**:
```javascript
import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getMessaging } from 'firebase/messaging';

const firebaseConfig = {
  apiKey: "AIzaSyBmD8BopwHr42HrXc0QI3rg8R0IGiw1ipg",
  authDomain: "gen-lang-client-0740582324.firebaseapp.com",
  databaseURL: "https://gen-lang-client-0740582324-default-rtdb.firebaseio.com",
  projectId: "gen-lang-client-0740582324",
  storageBucket: "gen-lang-client-0740582324.firebasestorage.app",
  messagingSenderId: "422833785143",
  appId: "1:422833785143:web:b7668aa52ab3fb0e91b2b2"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const messaging = getMessaging(app);

// Add these constants (user must supply actual values):
export const SUPABASE_URL = 'YOUR_SUPABASE_URL'; // e.g. https://xxxxx.supabase.co
export const SUPABASE_PUBLISHABLE_KEY = 'YOUR_SUPABASE_PUBLISHABLE_KEY';
```

### 6. web/js/supabase-service.js
**Purpose**: Supabase Edge Functions and Storage wrapper  
**Key functions**:
- `async invokeGateway(action, params = {})`: POST to `${SUPABASE_URL}/functions/v1/zapchat-gateway` with headers `apikey: ${SUPABASE_PUBLISHABLE_KEY}`, `Authorization: Bearer ${firebaseIdToken}`, `Content-Type: application/json`, body `{action, ...params}`. Get firebaseIdToken via `auth.currentUser.getIdToken()`. Actions: 'sync_profile', 'sync_conversation' (requires conversationId), 'send_message' (requires conversationId + messageId), 'test_push'. Returns `Promise<Response>`.
- `async uploadToStorage(bucket, path, blob, mimeType)`: POST to `${SUPABASE_URL}/storage/v1/object/${bucket}/${path}` with headers `apikey`, `Authorization: Bearer ${SUPABASE_PUBLISHABLE_KEY}`, `x-upsert: true`, body blob. Returns public URL `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${path}`.
- `subscribeRealtimeMessages(conversationId, callback)`: WebSocket to `wss://${supabase_host}/realtime/v1/websocket?apikey=${SUPABASE_PUBLISHABLE_KEY}&vsn=1.0.0`, send phx_join message with topic `realtime:public:messages:conversation_id=eq.${conversationId}`, postgres_changes config. On message with event 'postgres_changes', call callback with payload. Returns unsubscribe function.

### 7. web/js/app.js
**Purpose**: SPA router, app initialization  
**Key functions**:
- `initApp()`: 
  - Register service worker: `navigator.serviceWorker.register('/service-worker.js')`
  - Set up auth state listener: `onAuthStateChanged(auth, user => ...)` - redirect to #/login if null, #/chats if authenticated
  - Set up hash routing: `window.addEventListener('hashchange', router)`, call `router()` on init
  - Call `notifications.registerForegroundMessageHandler()`
  - Set user online status on login: `setUserOnline(true)`
  - Register beforeunload listener: `window.addEventListener('beforeunload', () => setUserOnline(false))`
- `router()`: Parse `location.hash`, match routes:
  - `#/` or `#/login` -> `auth.renderLogin()`
  - `#/signup` -> `auth.renderSignup()`
  - `#/chats` -> `chat.renderChatList()`
  - `#/chat/:id` -> `chat.renderChatDetail(conversationId)`
  - `#/contacts` -> `contacts.renderContacts()`
  - `#/profile` -> `profile.renderProfile()`
  - Clean up previous screen's listeners before rendering new screen
- Call `initApp()` on DOMContentLoaded

### 8. web/js/auth.js
**Purpose**: Authentication screens and logic  
**Key functions**:
- `renderLogin()`: Clear #app, create form with email input, password input, login button, error div, 'Create account' link (#/signup). On login button click: validate inputs, call `signInWithEmailAndPassword(auth, email, password)`, on success navigate to #/chats, on error display error message via `mapAuthError(e.code)`.
- `renderSignup()`: Create form with displayName input, email input, password input (minlength 6), signup button, error div, 'Already have account' link (#/login). On signup button click: validate, call `createUserWithEmailAndPassword(auth, email, password)`, then `updateProfile(auth.currentUser, {displayName})`, navigate to #/chats, on error display error.
- `validateEmail(email)`: Regex `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`
- `validatePassword(password)`: Length >= 6
- `mapAuthError(errorCode)`: Map Firebase error codes to Portuguese messages

### 9. web/js/chat.js
**Purpose**: Chat list and chat detail screens  
**Key functions**:
- `generateConversationId(uid1, uid2)`: Sort [uid1, uid2], return `${sorted[0]}_${sorted[1]}`
- `renderChatList()`: Create header with title, contacts button, profile button, logout button. Create #chat-list container. Query `conversations` where participantUids array-contains currentUid, orderBy lastMessageAt desc. Attach `onSnapshot` listener, render each conversation as list item with avatar, name, last message preview, timestamp, unread badge. Click handler navigates to #/chat/{id}. Return unsubscribe function.
- `renderChatDetail(conversationId)`: Create header with back button, other participant name, online status. Create #messages-list container (scrollable). Create #typing-indicator. Create message input form with text input and send button. Set up two listeners:
  1. Conversation doc listener: Update header with participantNames, check typingUserIds for other participant
  2. Messages subcollection listener: Render messages as bubbles (.sent or .received class), show media thumbnails, format timestamps, auto-scroll to bottom
  - Attach send button click handler calling `sendTextMessage(conversationId, content)`
  - Attach input event listener updating typingUserIds with debounce (2.5s timeout)
  - Call `markConversationRead(conversationId)` on render
  - Return unsubscribe function
- `async sendTextMessage(conversationId, content)`: Get conversation doc for participantUids. Add message doc to messages subcollection with fields {conversationId, senderId, participantUids, content, messageType: 'TEXT', status: 'SENT', deleted: false, createdAt: serverTimestamp(), updatedAt: serverTimestamp()}. Update conversation doc with {lastMessage: preview, lastMessageType: 'TEXT', lastMessageSenderId: currentUid, lastMessageAt: serverTimestamp(), unreadCounts: {[otherUid]: increment(1), [currentUid]: 0}, typingUserIds: arrayRemove(currentUid)}. Call `invokeGateway('send_message', {conversationId, messageId})`. Clear input.
- `async markConversationRead(conversationId)`: Query unread messages (where senderId != currentUid, status != 'READ', limit 25). Update each message status to 'READ'. Update conversation unreadCounts[currentUid] to 0.
- `formatTimestamp(firestoreTimestamp)`: Format as 'HH:mm' if today, 'DD/MM' if older

### 10. web/js/contacts.js
**Purpose**: Contacts list and user search  
**Key functions**:
- `renderContacts()`: Create header with title, back button. Create search input (#contact-search-input). Create #search-results container (hidden). Create #saved-contacts-list container. Set up listener for saved contacts: `users/{currentUid}/contacts` subcollection, orderBy displayName asc. Render each contact with avatar, name, username, bio, click handler calls `startConversation(contactUid)`. Attach input event listener (debounced 300ms) to search input calling `searchUsers(query)` when length >= 2. Return unsubscribe function.
- `async searchUsers(query)`: Normalize query for username (lowercase). Generate name tokens (split by space, lowercase, max 4). Query 1: Exact username match - `doc(db, 'usernames', normalizedQuery)`. Query 2: Name token search - for each token, query `usernames` where nameSearchTokens array-contains token, limit 30. Intersect results (AND logic). Render results in #search-results with 'Adicionar' button calling `addContact(contactUid, contactData)`.
- `async startConversation(contactUid)`: Get current user profile, contact profile. Generate conversationId. Check if conversation exists. If not, create with participantUids, participantNames, participantAvatars, etc. If exists, update hiddenFor (remove currentUid), refresh participantNames. Save contact to users/{currentUid}/contacts subcollection. Call `invokeGateway('sync_conversation', {conversationId})`. Navigate to #/chat/{conversationId}.
- `async addContact(contactUid, contactData)`: Save to users/{currentUid}/contacts subcollection with setDoc merge. Show toast 'Contato adicionado'.
- `normalizeUsername(username)`: Lowercase, remove spaces
- `generateNameTokens(displayName)`: Split by spaces, lowercase, filter empty, max 4 tokens
- `debounce(func, delay)`: Delay function execution until user stops typing for `delay` ms

### 11. web/js/profile.js
**Purpose**: Profile view and edit  
**Key functions**:
- `renderProfile()`: Load user profile from `users/{uid}`. Create form with inputs: displayName (text, required, maxlength 80), username (text, readonly), bio (textarea, maxlength 200), avatarUrl (url, maxlength 1000), isDiscoverable (checkbox), showOnlineStatus (checkbox). Create 'Salvar' button, 'Ativar Notificações' button. Attach save button click handler calling `updateProfile(formData)`. Attach notifications button click handler calling `requestNotificationPermission()`.
- `async updateProfile(formData)`: Validate inputs. Update `users/{uid}`, `usernames/{username}`, `presence/{uid}` docs with new displayName, bio, avatarUrl, isDiscoverable, showOnlineStatus. Call `invokeGateway('sync_profile')`. Show toast 'Perfil atualizado'.
- `validateProfileForm(formData)`: Check displayName non-empty, bio <=200, avatarUrl valid URL or empty. Return {valid, errors}.
- `async setUserOnline(isOnline)`: Update `users/{uid}.online` and `presence/{uid}.online` to isOnline, set lastSeenAt to serverTimestamp(). Called on login (true), logout (false), beforeunload (false).

### 12. web/js/notifications.js
**Purpose**: FCM web push notifications  
**Key exports**:
- `const VAPID_KEY = 'YOUR_VAPID_PUBLIC_KEY'` (user must replace from Firebase Console > Cloud Messaging > Web Push certificates)
- `async requestNotificationPermission()`: Check if Notification API available. Request permission: `await Notification.requestPermission()`. If granted, call `getToken(messaging, {vapidKey: VAPID_KEY, serviceWorkerRegistration: await navigator.serviceWorker.ready})`. Store token in `users/{uid}.fcmToken`. Call `invokeGateway('sync_profile')`. Show toast 'Notificações ativadas'. If denied, show error toast.
- `registerForegroundMessageHandler()`: Call `onMessage(messaging, payload => { showBrowserNotification(payload.data.senderName, payload.data.messagePreview, payload.data.conversationId); })`. Called once in app.js initApp().
- `showBrowserNotification(title, body, conversationId)`: Create `new Notification(title, {body, icon, badge, tag: conversationId})`. Attach click handler navigating to #/chat/{conversationId}.

### 13. web/css/styles.css
**Purpose**: Responsive UI styles, WhatsApp-inspired theme  
**Key styles**:
- CSS reset: `*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }`
- :root variables:
  ```css
  :root {
    --primary-green: #075E54;
    --accent-green: #25D366;
    --secondary-green: #128C7E;
    --bg-light: #f0f2f5;
    --text-dark: #111;
    --text-light: #667781;
    --white: #fff;
    --border-color: #e0e0e0;
  }
  ```
- Mobile-first base: `body { font-family: system-ui, -apple-system, sans-serif; background-color: var(--bg-light); color: var(--text-dark); }`
- Header: `.header { background: var(--primary-green); color: var(--white); padding: 16px; display: flex; align-items: center; gap: 12px; }`
- Buttons: `.btn-primary { background: var(--accent-green); color: var(--white); border: none; border-radius: 8px; padding: 12px 24px; cursor: pointer; font-size: 16px; font-weight: 600; }`
- Inputs: `.input-field { border: 1px solid var(--border-color); padding: 12px; border-radius: 8px; width: 100%; font-size: 16px; }`
- Message bubbles: `.message-bubble { padding: 8px 12px; border-radius: 12px; max-width: 70%; word-wrap: break-word; } .message-bubble.sent { align-self: flex-end; background: var(--accent-green); color: var(--white); } .message-bubble.received { align-self: flex-start; background: var(--white); border: 1px solid var(--border-color); }`
- Responsive breakpoints:
  - `@media (min-width: 768px)` - Tablet adjustments (wider max-widths, larger fonts)
  - `@media (min-width: 1024px)` - Desktop layout (sidebar + main content split for chat screens)

## CSS Approach

### Color Palette (WhatsApp-inspired)
- Primary green: #075E54 (headers, branding)
- Accent green: #25D366 (action buttons, sent message bubbles)
- Secondary green: #128C7E (hover states, secondary buttons)
- Background light: #f0f2f5 (body background)
- Text dark: #111 (primary text)
- Text light: #667781 (secondary text, timestamps)
- White: #fff (cards, received message bubbles)
- Border: #e0e0e0 (dividers, input borders)

### Layout Structure
- Mobile-first: Single-column, full-width, vertical scroll
- Tablet (768px+): Wider max-widths (600px for forms, 800px for chat), larger touch targets
- Desktop (1024px+): Split layout for chat (sidebar with chat list 320px, main content flex 1)

### Responsive Breakpoints
```css
/* Mobile: 0-767px - base styles, no media query */
/* Tablet: 768px-1023px */
@media (min-width: 768px) {
  .auth-container { max-width: 500px; }
  .message-bubble { max-width: 60%; }
}

/* Desktop: 1024px+ */
@media (min-width: 1024px) {
  .chat-layout { display: flex; }
  .chat-sidebar { width: 320px; border-right: 1px solid var(--border-color); }
  .chat-main { flex: 1; }
}
```

## FCM Setup Steps

### VAPID Key Requirement
FCM web push requires a VAPID public key. User must:
1. Go to Firebase Console > Project Settings > Cloud Messaging
2. Scroll to "Web Push certificates"
3. Click "Generate key pair" if no key exists
4. Copy the public key (starts with "B...")
5. Replace `YOUR_VAPID_PUBLIC_KEY` in `web/js/notifications.js` with the actual key

### Service Worker Registration
- `firebase-messaging-sw.js` must be at web root (not in js/ subdirectory) for FCM to find it
- Must be served over HTTPS in production (localhost is exempt)

### Token Storage Flow
1. User clicks 'Ativar Notificações' button in profile
2. Browser requests permission: `Notification.requestPermission()`
3. If granted, `getToken(messaging, {vapidKey, serviceWorkerRegistration})` retrieves FCM token
4. Token is stored in Firestore `users/{uid}.fcmToken`
5. Token is synced to Supabase via `sync_profile` gateway (Supabase Edge Function updates Supabase tables and can send FCM push notifications server-side)

### Foreground vs Background Messages
- **Foreground** (app open in active tab): `onMessage(messaging, ...)` handler in app.js shows browser notification via Notification API
- **Background** (app closed or tab inactive): Service worker `onBackgroundMessage` handler shows system notification via `self.registration.showNotification()`

## Offline Strategy

### Cache-First Assets (app shell)
- index.html
- css/styles.css
- js/*.js (all JS modules)
- assets/icons/*.png
- Rationale: These are static app assets that don't change often. Cache-first ensures instant load even offline.

### Network-First Assets (dynamic data)
- Firebase API calls (firestore.googleapis.com, identitytoolkit.googleapis.com)
- Supabase API calls (*.supabase.co)
- Rationale: Always try to fetch latest data from network. If offline, fallback to cached response (if available) for resilience.

### Cache Update Strategy
- On service worker install: Pre-cache app shell assets
- On service worker activate: Delete old caches (versioned by CACHE_NAME)
- On fetch: For cached assets, serve from cache immediately; for network-first assets, fetch from network and update cache on success

## Edge Cases & Gotchas

### 1. Conversation ID Generation
- **Pattern**: Deterministic sorted join of two UIDs
- **Implementation**: `generateConversationId(uidA, uidB) { return [uidA, uidB].sort().join('_'); }`
- **Gotcha**: Always sort UIDs before joining. If user A creates conversation with user B, the ID must be identical to when user B creates conversation with user A. Otherwise, duplicate conversations will be created.

### 2. Unread Count Reset
- **When**: On opening chat detail screen (renderChatDetail)
- **Implementation**: Call `markConversationRead(conversationId)` which updates conversation.unreadCounts[currentUid] to 0 and sets message.status to 'READ' for incoming messages
- **Gotcha**: Must reset unread count even if no messages are unread (e.g., conversation was already read). Otherwise, stale unread badges may persist.

### 3. Typing Indicator Debounce
- **Pattern**: Set typing=true on input event, start 2.5s timeout to set typing=false
- **Implementation**: Store timeout ID, clear previous timeout on each input event, set new timeout
- **Gotcha**: Must clear timeout on component unmount (when navigating away from chat detail) to prevent memory leaks and incorrect typing status.

### 4. Real-time Listener Cleanup
- **Pattern**: Firestore `onSnapshot` returns unsubscribe function. Store it and call on route change.
- **Implementation**: In app.js router, store current unsubscribe function in variable, call it before rendering new route
- **Gotcha**: Failing to unsubscribe causes memory leaks and duplicate listener fires. Each onSnapshot listener consumes a Firestore read on every change, so cleanup is critical for cost and performance.

### 5. Message Auto-Scroll
- **When**: On initial message load and on each new message
- **Implementation**: `scrollToBottom() { messagesContainer.scrollTop = messagesContainer.scrollHeight; }`
- **Gotcha**: Call scrollToBottom in setTimeout (100ms delay) to ensure DOM is updated with new messages before scrolling. Without delay, scroll may happen before message is rendered, leaving scroll position above new message.

### 6. Firebase ID Token Expiration
- **Pattern**: Firebase ID tokens expire after 1 hour. Supabase gateway validates token on each request.
- **Implementation**: Call `auth.currentUser.getIdToken(false)` before each Supabase gateway call. Firebase SDK automatically refreshes expired tokens.
- **Gotcha**: If user stays logged in for >1 hour without activity, first Supabase call after expiration will fail if using cached token. Always call getIdToken() fresh, never cache it.

### 7. Service Worker Scope
- **Pattern**: Service worker registered at root path ('/service-worker.js') controls all pages under that scope
- **Implementation**: `navigator.serviceWorker.register('/service-worker.js')` - leading slash is important
- **Gotcha**: If registered as './service-worker.js' (relative path), scope is limited to current directory. For SPA, must use absolute path from root.

### 8. FCM HTTPS Requirement
- **Pattern**: FCM web push requires HTTPS in production (localhost is exempt for testing)
- **Implementation**: Deploy to Firebase Hosting, Vercel, or any HTTPS-enabled static host
- **Gotcha**: Testing FCM notifications locally works on http://localhost, but will fail on http://192.168.x.x (local network IP). Use localhost or deploy to staging with HTTPS.

### 9. Firestore Security Rules
- **Pattern**: Web client runs in untrusted environment. Firestore security rules must enforce all access control.
- **Implementation**: Ensure Firestore rules allow authenticated users to:
  - Read/write own user doc (users/{uid})
  - Read conversations where participantUids contains their uid
  - Write messages to conversations they participate in
  - Read usernames docs where isDiscoverable=true
- **Gotcha**: If rules are too permissive (e.g., allow read on all users docs), sensitive data like FCM tokens or emails could leak. If too restrictive, app features will break with permission-denied errors.

### 10. Supabase Secrets in Web Code
- **Pattern**: Supabase publishable key is safe to expose in client-side code (anon key). Supabase service role key must NEVER be in web code.
- **Implementation**: Use SUPABASE_PUBLISHABLE_KEY (anon key) in web/js/firebase-config.js. Backend Edge Functions use service role key server-side.
- **Gotcha**: Double-check that SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY are the anon key (starts with "eyJ..."), not the service role key. Service role key grants full database access and would be a critical security vulnerability if exposed.

## Verification Commands

### Serve Web Directory
```powershell
# Option 1: Python HTTP server (Python 3)
cd c:\projetos\ZapChat\web
python -m http.server 8000
# Access at http://localhost:8000

# Option 2: Node.js serve (requires npx)
npx serve c:\projetos\ZapChat\web
# Access at http://localhost:3000 (or port shown in terminal)
```

### Manual Testing Checklist
1. **PWA Manifest**: Chrome DevTools > Application > Manifest - verify no errors, name is 'ZapChat', icons load
2. **Service Worker**: Chrome DevTools > Application > Service Workers - verify 'activated' status, no errors in console
3. **Auth Flow**: Sign up new user, verify redirect to #/chats, check Firebase Console > Authentication for new user
4. **Chat List**: Verify conversations load from Firestore, unread badges display, clicking item navigates to chat detail
5. **Chat Detail**: Send message, verify real-time appearance in both sender and receiver tabs, verify typing indicator
6. **Contacts**: Search for user by username, verify exact match, search by display name tokens (AND logic), add contact
7. **Profile**: Edit displayName and bio, save, verify Firestore update and Supabase sync_profile call in Network tab
8. **FCM Notifications**: 
   - Grant permission, verify token stored in Firestore users/{uid}.fcmToken
   - Send message from user B to user A (user A tab is active), verify foreground notification via Notification API
   - Close user A tab, send message from user B, verify background system notification
   - Click notification, verify app opens at #/chat/{conversationId}
9. **Offline Mode**: Enable offline in DevTools Network tab, reload page, verify app shell loads from cache, verify error handling for Firestore queries
10. **Responsive Layout**: Test on mobile viewport (375px), tablet (768px), desktop (1024px+), verify layout adapts correctly

## Summary

This plan follows the patterns established in the Android app while adapting for web constraints (no native APIs, browser security model, PWA requirements). Key architectural decisions:

1. **Vanilla JS over framework**: Keeps bundle size small, leverages native browser APIs, no build step required, aligns with AGENTS.MD simplicity principle (KISS)
2. **Hash-based routing over History API**: Simpler for static hosting, works without server-side rewrites, easier to debug
3. **Firestore-first real-time**: Primary real-time mechanism is Firestore snapshot listeners (reliable, automatic reconnection). Supabase Realtime is optional enhancement.
4. **Supabase Edge Functions for server logic**: FCM push notifications require server-side Firebase Admin SDK. Supabase gateway handles sync_profile, sync_conversation, send_message actions that trigger notifications.
5. **Cache-first offline**: App shell cached aggressively for instant load. Dynamic data fetched from network when available, cached as fallback.

Implementation order: Foundation (FEAT-001) → Auth (FEAT-002) → Chat (FEAT-003) → Contacts (FEAT-004) → Profile & Notifications (FEAT-005). Each feature builds on previous ones and can be verified independently.
