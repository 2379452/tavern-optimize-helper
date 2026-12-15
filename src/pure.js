/**
 * 无 DOM / 无酒馆 API 依赖的纯逻辑。
 * 方便在 Node 里直接测试；浏览器端由其他模块调用。
 */

export const EXT_ID = 'tavern-lite-kit';
export const VERSION = '1.0.0';

export function createDefaultSettings() {
  return {
    chat: {
      fold: {
        enabled: true,
        allowUser: true,
        allowAI: true,
      },
      nav: {
        enabled: true,
        searchUser: true,
        searchAI: true,
      },
      hide: {
        enabled: true,
      },
      // { [avatarKey]: { [chatId]: { [mesId]: { title, collapsed } } } }
      folds: {},
    },
    fonts: {
      enabled: true,
      currentId: null,
      // { id, name, family, type, css }
      list: [],
    },
    beautify: {
      fullwidth: false,
      fullwidthWidth: 0,
      fullwidthHideAvatar: false,
      fullwidthHideName: false,
      fullwidthShowGhost: false,
      hideNames: false,
      hideCopyButton: false,
      hideScrollbar: false,
      hideMainScrollbar: false,
      wiButtonVertical: false,
      chatFontIndependent: false,
      chatFontScale: 1,
      customCssEnabled: false,
      customCss: '',
    },
  };
}

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** 把已保存的设置补全默认字段，不删除多余字段。 */
export function mergeDefaults(target, defaults) {
  if (!isPlainObject(target)) target = {};
  for (const [key, def] of Object.entries(defaults)) {
    if (Array.isArray(def)) {
      if (!Array.isArray(target[key])) target[key] = [];
    } else if (isPlainObject(def)) {
      target[key] = mergeDefaults(target[key], def);
    } else if (target[key] === undefined || typeof target[key] !== typeof def) {
      target[key] = def;
    }
  }
  return target;
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeCssString(value) {
  return String(value ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

export function escapeAttribute(value) {
  return escapeHtml(value).replace(/`/g, '&#96;');
}

export function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

export function debounce(fn, wait = 150) {
  let timer = null;
  return function debounced(...args) {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn.apply(this, args);
    }, wait);
  };
}

export function generateId(prefix = 'pp') {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return `${prefix}-${uuid}`;
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * 把消息正文转成用于搜索的纯文本。
 * 浏览器里用 DOM 解析，Node 测试里退化为正则清理。
 */
export function messageToPlainText(value) {
  let html = String(value ?? '');
  if (!html) return '';

  if (typeof document !== 'undefined') {
    const holder = document.createElement('div');
    holder.innerHTML = html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|tr|h[1-6]|blockquote)>/gi, '\n');
    html = holder.textContent || '';
  } else {
    html = html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|tr|h[1-6]|blockquote)>/gi, '\n')
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
  }

  return html.replace(/\s+/g, ' ').trim();
}

/** 轻量字符串哈希（djb2），只用于给消息做删除/插入后的稳定指纹。 */
export function hashString(value) {
  const text = String(value ?? '');
  let hash = 5381;
  for (let index = 0; index < text.length; index++) {
    hash = ((hash << 5) + hash + text.charCodeAt(index)) >>> 0;
  }
  return hash.toString(36);
}

/**
 * 消息指纹：当消息被删除、前面的楼层号变化时，折叠记录还能找回原消息。
 * 注意：消息正文改了以后指纹会变，对应折叠记录会被当成失效。
 */
export function messageFingerprint(message) {
  if (!message || typeof message !== 'object') return '';
  const content = String(message.mes ?? message.text ?? '');
  return [
    message.is_user ? 'u' : 'a',
    String(message.send_date ?? ''),
    hashString(content),
  ].join('|');
}

/**
 * 用消息指纹重新对齐折叠记录和当前聊天楼层号。
 * 返回新对象（changed 为 true 时）或原对象；不会修改传入的 folds。
 * @param {Record<string, any>} folds
 * @param {Array<Record<string, any>>} chat
 * @returns {{ folds: Record<string, any>, changed: boolean }}
 */
export function reconcileFoldsWithChat(folds, chat) {
  const entries = Object.entries(folds || {});
  if (entries.length === 0) return { folds: folds || {}, changed: false };

  const messages = Array.isArray(chat) ? chat : [];
  const next = {};
  const claimed = new Set();
  let changed = false;

  for (const [oldId, state] of entries) {
    if (!state || typeof state !== 'object') {
      changed = true;
      continue;
    }
    const oldIndex = Number(oldId);
    const fingerprint = typeof state.fingerprint === 'string' ? state.fingerprint : '';

    if (!fingerprint) {
      if (Number.isInteger(oldIndex) && oldIndex >= 0 && oldIndex < messages.length && !claimed.has(oldIndex)) {
        next[oldIndex] = state;
        claimed.add(oldIndex);
      } else {
        changed = true;
      }
      continue;
    }

    const sameIndexMessage = messages[oldIndex];
    if (
      sameIndexMessage
      && !claimed.has(oldIndex)
      && messageFingerprint(sameIndexMessage) === fingerprint
    ) {
      next[oldIndex] = state;
      claimed.add(oldIndex);
      continue;
    }

    let foundIndex = -1;
    for (let index = 0; index < messages.length; index++) {
      if (claimed.has(index)) continue;
      if (messageFingerprint(messages[index]) === fingerprint) {
        foundIndex = index;
        break;
      }
    }

    if (foundIndex >= 0) {
      next[foundIndex] = state;
      claimed.add(foundIndex);
      changed = true;
    } else {
      changed = true;
    }
  }

  return { folds: changed ? next : folds, changed };
}

/**
 * 搜索当前聊天。
 * @param {Array<Record<string, any>>} chat
 * @param {string} rawQuery
 * @param {{ searchUser?: boolean, searchAI?: boolean, limit?: number }} options
 * @returns {{ query: string, total: number, results: Array<{ index: number, isUser: boolean, isSystem: boolean, snippet: string, matchStart: number, matchLength: number }> }}
 */
export function buildSearchResults(chat, rawQuery, options = {}) {
  const query = String(rawQuery ?? '').trim();
  const limit = Math.max(1, Number(options.limit) || 50);
  const empty = { query, total: 0, results: [] };
  if (!query || !Array.isArray(chat)) return empty;

  const searchUser = options.searchUser !== false;
  const searchAI = options.searchAI !== false;
  const lowerQuery = query.toLowerCase();
  const results = [];
  let total = 0;

  for (let index = 0; index < chat.length; index++) {
    const message = chat[index] || {};
    const isUser = !!message.is_user;
    if (isUser && !searchUser) continue;
    if (!isUser && !searchAI) continue;

    const content = messageToPlainText(
      message.mes ?? message.text ?? message.extra?.first_chunk ?? '',
    );
    if (!content) continue;

    const matchIndex = content.toLowerCase().indexOf(lowerQuery);
    if (matchIndex === -1) continue;

    total++;
    if (results.length >= limit) continue;

    const before = 26;
    const after = 44;
    const start = Math.max(0, matchIndex - before);
    const end = Math.min(content.length, matchIndex + lowerQuery.length + after);
    const prefix = start > 0 ? '…' : '';
    const suffix = end < content.length ? '…' : '';
    results.push({
      index,
      isUser,
      isSystem: !!message.is_system,
      snippet: prefix + content.slice(start, end) + suffix,
      matchStart: prefix.length + matchIndex - start,
      matchLength: lowerQuery.length,
    });
  }

  return { query, total, results };
}

/**
 * 把聊天的 is_system 状态压缩成连续段。
 * @param {Array<Record<string, any>>} chat
 * @returns {Array<{ start: number, end: number, hidden: boolean, autoHiddenCount: number }>}
 */
export function buildHideSegments(chat) {
  if (!Array.isArray(chat) || chat.length === 0) return [];

  const segments = [];
  let start = 0;
  let hidden = !!chat[0]?.is_system;
  let autoHiddenCount = hidden && chat[0]?.xb_summary_hidden === true ? 1 : 0;

  for (let index = 1; index < chat.length; index++) {
    const nextHidden = !!chat[index]?.is_system;
    if (nextHidden !== hidden) {
      segments.push({ start, end: index - 1, hidden, autoHiddenCount });
      start = index;
      hidden = nextHidden;
      autoHiddenCount = hidden && chat[index]?.xb_summary_hidden === true ? 1 : 0;
    } else if (hidden && chat[index]?.xb_summary_hidden === true) {
      autoHiddenCount++;
    }
  }
  segments.push({ start, end: chat.length - 1, hidden, autoHiddenCount });
  return segments;
}

export function formatHideSegment(segment) {
  const range = segment.start === segment.end
    ? String(segment.start)
    : `${segment.start}-${segment.end}`;
  return {
    range,
    label: segment.start === segment.end ? String(segment.start) : `${segment.start}-${segment.end}`,
    command: `${segment.hidden ? '/unhide' : '/hide'} ${range}`,
  };
}

function extractFamilyFromCss(css) {
  const match = String(css ?? '').match(/font-family\s*:\s*([^;}{]+)/i);
  if (!match) return '';
  const firstFamily = match[1].split(',')[0].trim();
  return firstFamily.replace(/^["']|["']$/g, '').trim();
}

const FONT_FACE_PATTERN = /@font-face\s*\{[^{}]*\}/gi;

/**
 * 解析用户粘贴的字体 CSS。支持 @font-face、@import 和字体直链（紫色/cdn 链接）。
 * @param {string} rawInput
 * @param {string} nameOverride
 * @returns {{ ok: true, font: { name: string, family: string, type: 'fontface'|'import', css: string } } | { ok: false, error: string }}
 */
export function parseFontInput(rawInput, nameOverride = '') {
  const input = String(rawInput ?? '').trim();
  const customName = String(nameOverride ?? '').trim();

  if (!input) {
    return { ok: false, error: '请粘贴字体 CSS 或字体链接。' };
  }

  if (/^https?:\/\/\S+$/i.test(input)) {
    if (!customName) {
      return { ok: false, error: '字体直链需要填写字体名称（即 CSS 里的 font-family）。' };
    }
    return {
      ok: true,
      font: {
        name: customName,
        family: customName,
        type: 'import',
        css: `@import url("${escapeCssString(input)}");`,
      },
    };
  }

  const blocks = [...input.matchAll(FONT_FACE_PATTERN)].map((match) => match[0]);
  if (blocks.length > 0) {
    const cssFamily = extractFamilyFromCss(blocks[0]);
    const family = cssFamily || customName;
    if (!family) {
      return { ok: false, error: '这段 @font-face 里没有 font-family，请在“字体名称”里填写。' };
    }
    // 如果 @font-face 没写 font-family，帮用户补上，免得规则无效。
    const css = cssFamily
      ? input
      : blocks
          .map((block) => block.replace('{', `{\n  font-family: "${escapeCssString(family)}";`))
          .join('\n');
    return {
      ok: true,
      font: {
        name: customName || family,
        family,
        type: 'fontface',
        css,
      },
    };
  }

  if (/@import/i.test(input)) {
    const family = extractFamilyFromCss(input) || customName;
    if (!family) {
      return { ok: false, error: '这段 @import 里没有 font-family，请在“字体名称”里填写。' };
    }
    return {
      ok: true,
      font: {
        name: customName || family,
        family,
        type: 'import',
        css: input,
      },
    };
  }

  return {
    ok: false,
    error: '没认出字体格式：请粘贴 @import / @font-face CSS，或直接填 http(s) 字体链接。',
  };
}

/** 生成应用到页面的字体 CSS（放在独立 style 标签里）。 */
export function buildFontApplicationCss(font) {
  if (!font || !font.family) return '';
  const family = escapeCssString(font.family);
  return [
    String(font.css || ''),
    '',
    '/* tavern-lite-kit: 全局字体 */',
    '*:not(i):not([class*="fa-"]):not(.fa):not(.fas):not(.far):not(.fab):not(.fa-solid):not(.fa-regular):not(.fa-light):not(.fa-thin):not(.fa-duotone):not([class*="material-symbols"]):not([class*="material-icons"]) {',
    `  font-family: "${family}", sans-serif !important;`,
    '}',
    '',
  ].join('\n');
}
