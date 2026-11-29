import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './firebase-config.js';
import { auth } from './firebase-config.js';

/**
 * Get Firebase ID token with refresh retry logic
 * @param {object} user - Firebase user object
 * @param {number} maxRetries - Maximum retry attempts (default: 2)
 * @returns {Promise<string>} ID token
 */
async function getIdTokenWithRetry(user, maxRetries = 2) {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      // Force refresh on retry attempts
      const forceRefresh = attempt > 1;
      const idToken = await user.getIdToken(forceRefresh);
      return idToken;
    } catch (error) {
      console.error(`[Supabase] Token fetch attempt ${attempt} failed:`, error);
      
      if (attempt === maxRetries) {
        throw new Error('Failed to get authentication token. Please sign in again.');
      }
      
      // Wait briefly before retry
      await new Promise(resolve => setTimeout(resolve, 500 * attempt));
    }
  }
}

/**
 * Invoke Supabase Edge Function (zapchat-gateway)
 * @param {string} action - Action name (e.g., 'send_message')
 * @param {object} params - Action parameters
 * @returns {Promise<object>} Response data
 */
export async function invokeGateway(action, params) {
  try {
    if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || SUPABASE_URL.length === 0 || SUPABASE_PUBLISHABLE_KEY.length === 0) {
      console.warn('[Supabase] Credentials not configured. Gateway calls will be skipped. Add SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY to firebase-config.js');
      // Return empty success response to avoid blocking app functionality
      return { success: false, message: 'Supabase not configured' };
    }

    // Get Firebase ID token for authentication with retry
    const user = auth.currentUser;
    if (!user) {
      throw new Error('User not authenticated');
    }
    const idToken = await getIdTokenWithRetry(user);

    const response = await fetch(`${SUPABASE_URL}/functions/v1/zapchat-gateway`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_PUBLISHABLE_KEY,
        'Authorization': `Bearer ${idToken}`
      },
      body: JSON.stringify({ action, ...params })
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Gateway error: ${response.status} - ${errorText}`);
    }

    return await response.json();
  } catch (error) {
    console.error('[Supabase] Gateway invocation failed:', error);
    throw error;
  }
}

/**
 * Upload file to Supabase Storage
 * @param {string} bucket - Storage bucket name
 * @param {string} path - File path in bucket
 * @param {Blob} blob - File blob
 * @param {string} mimeType - MIME type (e.g., 'image/jpeg')
 * @returns {Promise<object>} Upload response
 */
export async function uploadToStorage(bucket, path, blob, mimeType) {
  try {
    if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || SUPABASE_URL.length === 0 || SUPABASE_PUBLISHABLE_KEY.length === 0) {
      console.warn('[Supabase] Credentials not configured. Upload skipped.');
      return { success: false, message: 'Supabase not configured' };
    }

    const user = auth.currentUser;
    if (!user) {
      throw new Error('User not authenticated');
    }
    const idToken = await getIdTokenWithRetry(user);

    const response = await fetch(`${SUPABASE_URL}/storage/v1/object/${bucket}/${path}`, {
      method: 'POST',
      headers: {
        'apikey': SUPABASE_PUBLISHABLE_KEY,
        'Authorization': `Bearer ${idToken}`,
        'Content-Type': mimeType,
        'x-upsert': 'true'
      },
      body: blob
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Storage upload error: ${response.status} - ${errorText}`);
    }

    return await response.json();
  } catch (error) {
    console.error('[Supabase] Storage upload failed:', error);
    throw error;
  }
}

/**
 * Subscribe to real-time messages via Supabase Realtime
 * @param {string} conversationId - Conversation ID to monitor
 * @param {function} callback - Callback function for new messages
 * @returns {object} Subscription object with unsubscribe method
 */
export function subscribeRealtimeMessages(conversationId, callback) {
  try {
    if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || SUPABASE_URL.length === 0 || SUPABASE_PUBLISHABLE_KEY.length === 0) {
      console.warn('[Supabase] Realtime not configured, using Firestore only');
      return { unsubscribe: () => {} };
    }

    const supabaseHost = new URL(SUPABASE_URL).host;
    const wsUrl = `wss://${supabaseHost}/realtime/v1/websocket?apikey=${SUPABASE_PUBLISHABLE_KEY}&vsn=1.0.0`;
    
    const ws = new WebSocket(wsUrl);
    let heartbeatInterval;

    ws.onopen = () => {
      console.log('[Supabase] WebSocket connected');

      // Join channel for messages table
      const joinMessage = {
        topic: `realtime:public:messages`,
        event: 'phx_join',
        payload: {
          config: {
            postgres_changes: [
              {
                event: 'INSERT',
                schema: 'public',
                table: 'messages',
                filter: `conversation_id=eq.${conversationId}`
              }
            ]
          }
        },
        ref: '1'
      };
      ws.send(JSON.stringify(joinMessage));

      // Heartbeat to keep connection alive
      heartbeatInterval = setInterval(() => {
        ws.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: Date.now() }));
      }, 30000);
    };

    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.event === 'postgres_changes' && data.payload?.type === 'INSERT') {
        callback(data.payload.record);
      }
    };

    ws.onerror = (error) => {
      console.error('[Supabase] WebSocket error:', error);
    };

    ws.onclose = () => {
      console.log('[Supabase] WebSocket disconnected');
      if (heartbeatInterval) {
        clearInterval(heartbeatInterval);
      }
    };

    return {
      unsubscribe: () => {
        if (heartbeatInterval) {
          clearInterval(heartbeatInterval);
        }
        ws.close();
      }
    };
  } catch (error) {
    console.error('[Supabase] Realtime subscription failed:', error);
    return { unsubscribe: () => {} };
  }
}
