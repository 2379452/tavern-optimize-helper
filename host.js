/**
 * 酒馆 API 的统一入口。
 * 子模块只从这里拿 API，路径只在这个文件里写一次。
 */
export {
  extension_settings,
  getContext,
} from '../../../extensions.js';

export {
  saveSettingsDebounced,
  eventSource,
  event_types,
  showMoreMessages,
} from '../../../../script.js';
