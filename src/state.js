import { extension_settings, saveSettingsDebounced } from '../host.js';
import {
  EXT_ID,
  createDefaultSettings,
  mergeDefaults,
  migrateLegacySettings,
} from './pure.js';

/** 取得扩展设置对象，并补全缺失字段。 */
export function getSettings() {
  extension_settings[EXT_ID] = extension_settings[EXT_ID] || {};
  const migrated = migrateLegacySettings(extension_settings[EXT_ID]);
  const merged = mergeDefaults(extension_settings[EXT_ID], createDefaultSettings());
  if (migrated) saveSettingsDebounced();
  return merged;
}

export function saveSettings() {
  saveSettingsDebounced();
}
