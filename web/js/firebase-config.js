import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getMessaging } from 'firebase/messaging';

// Firebase configuration provided by user
const firebaseConfig = {
  apiKey: "AIzaSyBmD8BopwHr42HrXc0QI3rg8R0IGiw1ipg",
  authDomain: "gen-lang-client-0740582324.firebaseapp.com",
  databaseURL: "https://gen-lang-client-0740582324-default-rtdb.firebaseio.com",
  projectId: "gen-lang-client-0740582324",
  storageBucket: "gen-lang-client-0740582324.firebasestorage.app",
  messagingSenderId: "422833785143",
  appId: "1:422833785143:web:b7668aa52ab3fb0e91b2b2"
};

// Add SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY here
// Extract from Android .env or Supabase dashboard
// IMPORTANT: Replace these placeholder values with actual Supabase credentials
// Example:
// export const SUPABASE_URL = 'https://your-project.supabase.co';
// export const SUPABASE_PUBLISHABLE_KEY = 'your-anon-key';

// TODO: User must replace these with actual values from Supabase dashboard
export const SUPABASE_URL = '';
export const SUPABASE_PUBLISHABLE_KEY = '';

// Flag to check if Supabase is configured
export const isSupabaseConfigured = () => {
  return SUPABASE_URL.length > 0 && SUPABASE_PUBLISHABLE_KEY.length > 0;
};

// Initialize Firebase
let app;
let auth;
let db;
let messaging;

export function initFirebase() {
  try {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
    
    // Messaging requires HTTPS or localhost
    if ('Notification' in window && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      messaging = getMessaging(app);
    } else {
      console.warn('[Firebase] Messaging not available (requires HTTPS or localhost)');
    }
    
    console.log('[Firebase] Initialized successfully');
    return { app, auth, db, messaging };
  } catch (error) {
    console.error('[Firebase] Initialization error:', error);
    throw error;
  }
}

// Export instances after initialization
export { auth, db, messaging };
