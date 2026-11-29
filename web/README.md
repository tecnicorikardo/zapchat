# ZapChat PWA - Setup and Testing Guide

## Overview
ZapChat is a Progressive Web App (PWA) for real-time messaging with Firebase and Supabase integration.

## Prerequisites
- Modern web browser (Chrome, Edge, Firefox, Safari)
- Python 3.x OR Node.js (for local server)
- Firebase project configured
- Supabase project configured (optional but recommended)

## Configuration

### 1. Firebase Configuration
Firebase configuration is already set in `/js/firebase-config.js`. The following credentials are configured:
- API Key: AIzaSyBmD8BopwHr42HrXc0QI3rg8R0IGiw1ipg
- Project ID: gen-lang-client-0740582324
- Auth Domain: gen-lang-client-0740582324.firebaseapp.com

### 2. Firebase Cloud Messaging (FCM) - VAPID Key Setup
**REQUIRED for push notifications to work:**

1. Go to [Firebase Console](https://console.firebase.google.com/)
2. Select project: `gen-lang-client-0740582324`
3. Navigate to: **Project Settings** > **Cloud Messaging**
4. Scroll to **Web Push certificates** section
5. If no key pair exists, click **Generate key pair**
6. Copy the **Key pair** value (starts with `B...`)
7. Open `/js/notifications.js`
8. Replace line 10:
   ```javascript
   export const VAPID_KEY = 'YOUR_VAPID_PUBLIC_KEY';
   ```
   With your actual key:
   ```javascript
   export const VAPID_KEY = 'BYourActualVapidKeyHere...';
   ```

### 3. Supabase Configuration (Optional)
**Required for backend features (message delivery, storage, real-time sync):**

1. Get your Supabase credentials from the Supabase dashboard
2. Open `/js/firebase-config.js`
3. Update lines 32-33:
   ```javascript
   export const SUPABASE_URL = 'https://your-project.supabase.co';
   export const SUPABASE_PUBLISHABLE_KEY = 'your-anon-key-here';
   ```

**Note:** The app will work without Supabase but with limited functionality (no server-side message processing, no push notifications to other users).

### 4. Firestore Indexes Setup (REQUIRED)
**The queries in this app require composite Firestore indexes:**

1. Go to [Firebase Console](https://console.firebase.google.com/)
2. Select project: `gen-lang-client-0740582324`
3. Navigate to: **Firestore Database** > **Indexes** tab
4. Click **Import Indexes**
5. Upload the file: `/web/firestore.indexes.json`
6. Wait for indexes to build (5-15 minutes)

**OR manually create these indexes:**
- `conversations`: `participantUids` (array-contains) + `lastMessageAt` (desc)
- `messages`: `participantUids` (array-contains) + `createdAt` (asc)
- `usernames`: `isDiscoverable` (==) + `nameSearchTokens` (array-contains)
- `contacts`: `displayName` (asc)

**Without indexes**, queries will fail with error: "The query requires an index."

## Running the PWA

### Option 1: Python HTTP Server (Recommended)
```bash
cd web
python -m http.server 8000
```

Then open: http://localhost:8000

### Option 2: Node.js HTTP Server
```bash
cd web
npx serve -p 8000
```

Then open: http://localhost:8000

### Option 3: Any Static File Server
Serve the `/web` directory using any static file server (nginx, Apache, Firebase Hosting, Vercel, etc.)

## Testing Guide

### Manual Testing Checklist

#### 1. PWA Installation Test
- [ ] Open http://localhost:8000 in Chrome/Edge
- [ ] Open DevTools > Application > Manifest
- [ ] Verify manifest loads without errors
- [ ] Check "Service Workers" section - should show "Activated and Running"
- [ ] Look for browser install prompt (may appear after 30 seconds of usage)

#### 2. Authentication Flow
- [ ] Click "Criar uma conta" (Create account)
- [ ] Fill in: Name, Email, Password (min 6 chars)
- [ ] Click "Cadastrar" (Sign up)
- [ ] Should redirect to chat list (#/chats)
- [ ] Click "Sair" (Logout)
- [ ] Enter same email/password on login screen
- [ ] Should login successfully

#### 3. Profile Management
- [ ] Click "Perfil" button
- [ ] Update display name, bio, avatar URL
- [ ] Toggle "Permitir que outros me encontrem" (Discoverable)
- [ ] Click "Salvar" (Save)
- [ ] Should show success toast "Perfil atualizado"

#### 4. Notification Permission (requires VAPID key)
- [ ] In Profile screen, click "Ativar Notificações"
- [ ] Browser should request notification permission
- [ ] Allow notifications
- [ ] Should show success toast "Notificações ativadas"
- [ ] Check browser DevTools console for FCM token

#### 5. Contact Search and Add
- [ ] Click "Contatos" button
- [ ] Type a name or @username in search box
- [ ] Should show search results (if other users exist)
- [ ] Click "Adicionar" on a contact
- [ ] Should show "Contato adicionado" toast

#### 6. Start Conversation
- [ ] In Contacts screen, click on a saved contact
- [ ] Should navigate to chat detail screen (#/chat/:id)
- [ ] Should show empty chat screen

#### 7. Send and Receive Messages
**Single Device Test:**
- [ ] Type message in input field
- [ ] Click "Enviar" (Send)
- [ ] Message appears in chat bubble (green, right-aligned)
- [ ] Should see checkmark (✓) status indicator

**Multi-Device Test (requires VAPID + Supabase):**
- [ ] Open second browser/device with same app
- [ ] Login with different account
- [ ] Add first user as contact and start conversation
- [ ] Send message from Device A
- [ ] Should receive real-time message on Device B
- [ ] If Device B is in background, should receive push notification

#### 8. Real-time Features
- [ ] Open same conversation on 2 devices with different accounts
- [ ] Start typing on Device A
- [ ] Should show "digitando..." (typing) indicator on Device B
- [ ] Send message from Device A
- [ ] Message appears immediately on Device B (Firestore real-time)
- [ ] Unread count badge updates on chat list

#### 9. Offline Functionality
- [ ] With app loaded, open DevTools > Network tab
- [ ] Check "Offline" checkbox
- [ ] Reload page (Ctrl+R)
- [ ] App shell should load from cache
- [ ] Should show cached chat list (if previously loaded)
- [ ] Sending messages will fail (expected without network)

#### 10. Responsive Design
- [ ] Resize browser window to mobile width (< 768px)
- [ ] Check layout adapts properly
- [ ] Test all screens: login, chats, chat detail, contacts, profile
- [ ] Open DevTools > Toggle device toolbar (Ctrl+Shift+M)
- [ ] Test on iPhone SE, iPad, responsive mode

## Common Issues and Solutions

### 1. "Firebase Messaging not available"
- **Cause:** Not using HTTPS or localhost
- **Solution:** Use `localhost:8000` or deploy to HTTPS server

### 2. "VAPID_KEY not configured" error
- **Cause:** Default placeholder not replaced
- **Solution:** Follow section 2 above to get and set VAPID key

### 3. "Supabase credentials not configured" warning
- **Cause:** Supabase URLs are empty strings
- **Solution:** Follow section 3 above OR ignore if testing without backend

### 4. No push notifications received
- **Causes:**
  - VAPID key not configured
  - Notification permission denied
  - Supabase not configured (backend can't send notifications)
  - FCM token not stored properly
- **Solutions:**
  - Check browser console for errors
  - Verify notification permission in browser settings
  - Confirm VAPID key matches Firebase Console

### 5. Service Worker not activating
- **Cause:** Previous version cached
- **Solution:** 
  - Open DevTools > Application > Service Workers
  - Click "Unregister"
  - Reload page

### 6. Chat not loading
- **Cause:** Firestore security rules may be too restrictive
- **Solution:** Check Firebase Console > Firestore > Rules
  - For testing, use:
    ```
    rules_version = '2';
    service cloud.firestore {
      match /databases/{database}/documents {
        match /{document=**} {
          allow read, write: if request.auth != null;
        }
      }
    }
    ```

## Architecture Notes

### Technology Stack
- **Frontend:** Vanilla JavaScript ES6+, HTML5, CSS3
- **Authentication:** Firebase Auth (Email/Password)
- **Database:** Firestore (users, conversations, messages)
- **Push Notifications:** Firebase Cloud Messaging (FCM)
- **Backend:** Supabase Edge Functions (optional)
- **Real-time:** Firestore snapshots + Supabase Realtime WebSocket

### File Structure
```
web/
├── index.html              # App shell (SPA entry point)
├── manifest.json           # PWA manifest
├── service-worker.js       # Offline caching
├── firebase-messaging-sw.js # FCM background handler
├── css/
│   └── styles.css          # Responsive CSS (WhatsApp-style theme)
├── js/
│   ├── app.js              # Router and app initialization
│   ├── firebase-config.js  # Firebase and Supabase config
│   ├── auth.js             # Login/Signup logic
│   ├── chat.js             # Chat list and detail screens
│   ├── contacts.js         # Contact search and management
│   ├── profile.js          # Profile editing
│   ├── notifications.js    # FCM setup and handlers
│   └── supabase-service.js # Supabase API client
└── assets/
    └── icons/              # PWA icons (192x192, 512x512)
```

### Data Models
See `/app/src/main/java/com/example/core/model/Models.kt` in Android app for Firestore schema details.

## Production Deployment

### Recommended Hosts
1. **Firebase Hosting** (easiest, automatic HTTPS)
   ```bash
   firebase init hosting
   # Select 'web' as public directory
   firebase deploy
   ```

2. **Vercel/Netlify** (auto-deploy from Git)
   - Connect GitHub repo
   - Set build directory to `/web`
   - Deploy

3. **Custom Server** (nginx, Apache)
   - Serve `/web` directory
   - **MUST use HTTPS** for FCM and service workers

### Pre-Deployment Checklist
- [ ] Replace VAPID_KEY placeholder
- [ ] Add Supabase credentials (if using backend)
- [ ] Update Firebase Hosting configuration
- [ ] Test on HTTPS domain (not http://)
- [ ] Configure Firestore security rules for production
- [ ] Set up Firebase Authentication domain in Firebase Console

## Support
For issues related to:
- **Firebase setup:** Check [Firebase Documentation](https://firebase.google.com/docs/web/setup)
- **FCM Web Push:** Check [Firebase Cloud Messaging](https://firebase.google.com/docs/cloud-messaging/js/client)
- **Supabase setup:** Check [Supabase Documentation](https://supabase.com/docs)

---

**Last Updated:** 2024
**Version:** 1.0.0
