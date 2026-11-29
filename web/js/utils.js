/**
 * Utility functions for ZapChat PWA
 */

/**
 * Sanitizes user-controlled text by escaping HTML entities
 * @param {string} text - User input text
 * @returns {string} Escaped text safe for innerHTML
 */
export function escapeHtml(text) {
  if (typeof text !== 'string') return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

/**
 * Validates and sanitizes URL for images
 * Only allows http/https protocols
 * @param {string} url - URL to validate
 * @returns {string|null} Sanitized URL or null if invalid
 */
export function sanitizeImageUrl(url) {
  if (!url || typeof url !== 'string') return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

/**
 * Creates a safe image element with sanitized URL
 * @param {string} url - Image URL
 * @param {string} alt - Alt text
 * @param {string} className - CSS class
 * @returns {HTMLImageElement|null} Image element or null if invalid URL
 */
export function createSafeImage(url, alt = '', className = '') {
  const sanitized = sanitizeImageUrl(url);
  if (!sanitized) return null;
  
  const img = document.createElement('img');
  img.src = sanitized;
  img.alt = alt;
  if (className) img.className = className;
  return img;
}

/**
 * Shows a toast notification
 * @param {string} message - Message to display
 * @param {string} type - 'success' or 'error'
 */
export function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  document.body.appendChild(toast);
  
  setTimeout(() => {
    toast.classList.add('show');
  }, 10);
  
  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

/**
 * Formats timestamp for display
 * @param {any} timestamp - Firestore Timestamp or Date
 * @returns {string} Formatted time string
 */
export function formatTimestamp(timestamp) {
  if (!timestamp) return '';
  
  let date;
  if (timestamp?.toDate) {
    date = timestamp.toDate();
  } else if (timestamp instanceof Date) {
    date = timestamp;
  } else {
    return '';
  }
  
  const now = new Date();
  const diff = now - date;
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);
  
  if (minutes < 1) return 'agora';
  if (minutes < 60) return `${minutes}min`;
  if (hours < 24) return `${hours}h`;
  if (days < 7) return `${days}d`;
  
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

/**
 * Gets initials from name
 * @param {string} name - Full name
 * @returns {string} Initials (max 2 chars)
 */
export function getInitials(name) {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
}

/**
 * Checks if user is offline
 * @returns {boolean} True if offline
 */
export function isOffline() {
  return !navigator.onLine;
}

/**
 * Generates name search tokens for contact discovery
 * @param {string} name - Display name
 * @returns {Array<string>} Array of lowercase search tokens
 */
export function generateNameTokens(name) {
  if (!name || typeof name !== 'string') return [];
  
  const normalized = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, ''); // Remove diacritics
  
  const words = normalized
    .split(/\s+/)
    .filter(w => w.length >= 2)
    .slice(0, 4); // Max 4 tokens
  
  return [...new Set(words)];
}

/**
 * Normalizes username (lowercase alphanumeric + underscore)
 * @param {string} username - Raw username
 * @returns {string} Normalized username
 */
export function normalizeUsername(username) {
  if (!username || typeof username !== 'string') return '';
  return username
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .substring(0, 20);
}
