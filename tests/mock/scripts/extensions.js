const STORAGE_KEY = 'tlk_mock_extension_settings';

function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export const extension_settings = loadSettings();

export function getContext() {
  return window.__ST_CONTEXT__;
}
