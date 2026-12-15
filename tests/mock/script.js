import { extension_settings } from './scripts/extensions.js';

const listeners = new Map();

export const eventSource = {
  on(type, handler) {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(handler);
  },
  removeListener(type, handler) {
    listeners.get(type)?.delete(handler);
  },
  emit(type, ...args) {
    for (const handler of listeners.get(type) || []) {
      handler(...args);
    }
  },
};

export const event_types = {
  USER_MESSAGE_RENDERED: 'USER_MESSAGE_RENDERED',
  CHARACTER_MESSAGE_RENDERED: 'CHARACTER_MESSAGE_RENDERED',
  MORE_MESSAGES_LOADED: 'MORE_MESSAGES_LOADED',
  CHAT_CHANGED: 'CHAT_CHANGED',
  MESSAGE_DELETED: 'MESSAGE_DELETED',
};

let saveCount = 0;
export function saveSettingsDebounced() {
  saveCount++;
  window.__ST_SAVE_COUNT__ = saveCount;
  try {
    localStorage.setItem('tlk_mock_extension_settings', JSON.stringify(extension_settings));
  } catch {
    // ignore quota errors in the mock
  }
}

export async function showMoreMessages(count) {
  window.__ST_SHOW_MORE_CALLS__ = (window.__ST_SHOW_MORE_CALLS__ || 0) + 1;
  window.__ST_SHOW_MORE_LAST__ = count;
}

window.__ST_MOCK_EVENTS__ = eventSource;
