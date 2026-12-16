import {
  getContext,
  eventSource,
  event_types,
  showMoreMessages,
} from '../host.js';
import { getSettings, saveSettings } from './state.js';
import {
  buildHideSegments,
  buildSearchResults,
  debounce,
  formatHideSegment,
} from './pure.js';

let settings = null;
let eventsBound = false;
let domEventsBound = false;
let lastSearchResult = null;
let hideOverlay = null;
let autoJumpTimer = null;
let hasUserInteracted = false;
let quickReplyObserver = null;
let quickReplyInjectFrame = null;

const SEARCH_WRAP_SELECTOR = '.tlk-chat-search-wrap';

function toast(message, level = 'info') {
  const toastr = globalThis.toastr;
  if (toastr && typeof toastr[level] === 'function') {
    toastr[level](message);
    return;
  }
  if (level === 'error') console.error('[tavern-lite-kit]', message);
  else console.log('[tavern-lite-kit]', message);
}

function cssEscape(value) {
  return globalThis.CSS?.escape
    ? globalThis.CSS.escape(String(value))
    : String(value).replace(/["\\\]]/g, '\\$&');
}

function getChat() {
  const context = getContext();
  return Array.isArray(context?.chat) ? context.chat : [];
}

function findMessageElement(id) {
  const safeId = cssEscape(id);
  return document.querySelector(`#chat .mes[mesid="${safeId}"]`)
    || document.querySelector(`.mes[mesid="${safeId}"]`);
}

function scrollChatToLatest() {
  const chat = document.querySelector('#chat');
  if (!chat) return;
  chat.scrollTop = chat.scrollHeight;
}

/** 初次加载时停在最后一条消息的顶部。 */
function scrollToLastMessageTop() {
  const chat = document.querySelector('#chat');
  if (!chat) return;
  const messages = chat.querySelectorAll('.mes[mesid]');
  const last = messages[messages.length - 1];
  if (!last) return;
  const chatRect = chat.getBoundingClientRect();
  const targetRect = last.getBoundingClientRect();
  chat.scrollTop += targetRect.top - chatRect.top;
}

function scheduleAutoJump(delay = 150, scroll = scrollChatToLatest) {
  if (!settings.chat.autoJump.enabled) return;
  if (autoJumpTimer) clearTimeout(autoJumpTimer);
  autoJumpTimer = setTimeout(() => {
    autoJumpTimer = null;
    if (settings.chat.autoJump.enabled) scroll();
  }, delay);
}

/* ----------------------------- 聊天工具条 ----------------------------- */

function buildToolbarContent(bar) {
  const navEnabled = !!settings.chat.nav.enabled;
  const hideEnabled = !!settings.chat.hide.enabled;

  const parts = [];
  if (navEnabled) {
    parts.push(`
      <div class="tlk-chat-search-wrap">
        <i class="fa-solid fa-magnifying-glass"></i>
        <input type="search" id="tlk-chat-search" class="text_pole tlk-chat-search-input"
          placeholder="搜索当前聊天..." autocomplete="off" spellcheck="false">
        <div id="tlk-chat-search-results" class="tlk-search-results" hidden></div>
      </div>
    `);
  }

  const right = [];
  right.push('<span class="tlk-chat-count" id="tlk-chat-count"></span>');
  if (navEnabled) {
    right.push(`
      <span class="tlk-chat-jump-wrap">
        <input type="number" id="tlk-chat-jump" class="tlk-chat-jump-input" min="0" step="1"
          inputmode="numeric" placeholder="楼层号" title="楼层号从 0 开始">
        <button type="button" id="tlk-chat-jump-go" class="tlk-icon-button" title="跳转到该楼层" aria-label="跳转到该楼层">
          <i class="fa-solid fa-arrow-right"></i>
        </button>
      </span>
    `);
  }
  if (hideEnabled) {
    right.push(`
      <button type="button" id="tlk-open-hide" class="tlk-text-button" title="查看楼层隐藏状态">
        <i class="fa-solid fa-layer-group"></i><span>楼层</span>
      </button>
    `);
  }

  bar.classList.toggle('tlk-chat-toolbar-minimal', !navEnabled);
  bar.innerHTML = `
    ${parts.join('')}
    <div class="tlk-chat-toolbar-right">${right.join('')}</div>
  `;

  const searchInput = bar.querySelector('#tlk-chat-search');
  if (searchInput) {
    const searchDebounced = debounce(() => runSearch(), 180);
    searchInput.addEventListener('input', () => {
      if (!searchInput.value.trim()) {
        lastSearchResult = null;
        hideSearchResults();
      } else {
        searchDebounced();
      }
    });
    searchInput.addEventListener('focus', () => {
      if (searchInput.value.trim()) runSearch();
    });
    searchInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        if (lastSearchResult?.results?.length) {
          void jumpToMessage(lastSearchResult.results[0].index);
        }
      } else if (event.key === 'Escape') {
        hideSearchResults();
      }
    });
  }

  const jumpInput = bar.querySelector('#tlk-chat-jump');
  const jumpButton = bar.querySelector('#tlk-chat-jump-go');
  const tryJump = () => {
    if (!jumpInput) return;
    const value = Number(jumpInput.value);
    if (!Number.isInteger(value)) {
      toast('请输入整数楼层号。', 'warning');
      return;
    }
    void jumpToMessage(value);
    jumpInput.value = '';
  };
  jumpInput?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      tryJump();
    }
  });
  jumpButton?.addEventListener('click', tryJump);
}

function insertToolbar(bar) {
  const sendForm = document.querySelector('#send_form');
  if (sendForm?.parentElement) {
    if (bar.parentElement !== sendForm.parentElement || bar.nextElementSibling !== sendForm) {
      sendForm.parentElement.insertBefore(bar, sendForm);
    }
    return;
  }
  const qrBar = document.querySelector('#qr--bar');
  if (qrBar?.parentElement) {
    if (bar.parentElement !== qrBar.parentElement) qrBar.parentElement.insertBefore(bar, qrBar);
    return;
  }
  if (!bar.isConnected) {
    bar.classList.add('tlk-chat-toolbar-floating');
    document.body.appendChild(bar);
  }
}

function getQuickReplyButtonContainer() {
  const bar = document.getElementById('qr--bar');
  if (!bar) return null;
  return bar.querySelector(':scope > .qr--buttons') || bar;
}

function ensureLatestButton() {
  const existing = document.getElementById('tlk-scroll-latest');
  if (!settings.chat.autoJump.enabled) {
    existing?.remove();
    return;
  }

  const container = getQuickReplyButtonContainer();
  if (!container) return;

  if (!existing) {
    const button = document.createElement('button');
    button.type = 'button';
    button.id = 'tlk-scroll-latest';
    button.className = 'qr--button menu_button tlk-qr-latest';
    button.title = '滚动至最新消息';
    button.innerHTML = '<i class="fa-solid fa-arrow-down"></i><span>最新</span>';
    container.appendChild(button);
    return;
  }

  if (existing.parentElement !== container) {
    container.appendChild(existing);
  }
}

function scheduleLatestButtonInjection() {
  if (quickReplyInjectFrame) return;
  quickReplyInjectFrame = requestAnimationFrame(() => {
    quickReplyInjectFrame = null;
    ensureLatestButton();
  });
}

function observeQuickReplyArea() {
  if (quickReplyObserver) return;
  const host = document.getElementById('form_sheld');
  if (!host) return;
  quickReplyObserver = new MutationObserver(scheduleLatestButtonInjection);
  quickReplyObserver.observe(host, { childList: true, subtree: true });
}

function syncQuickReplyObserver() {
  if (!settings.chat.autoJump.enabled) {
    quickReplyObserver?.disconnect();
    quickReplyObserver = null;
    return;
  }
  observeQuickReplyArea();
}

function toolbarSignature() {
  return `${settings.chat.nav.enabled ? '1' : '0'}${settings.chat.hide.enabled ? '1' : '0'}`;
}

function ensureToolbar() {
  syncQuickReplyObserver();
  ensureLatestButton();

  if (!settings.chat.nav.enabled && !settings.chat.hide.enabled) {
    document.getElementById('tlk-chat-toolbar')?.remove();
    hideSearchResults();
    return;
  }

  let bar = document.getElementById('tlk-chat-toolbar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'tlk-chat-toolbar';
    bar.className = 'tlk-chat-toolbar';
  }
  const signature = toolbarSignature();
  if (bar.dataset.tlkSignature !== signature || !bar.firstElementChild) {
    buildToolbarContent(bar);
    bar.dataset.tlkSignature = signature;
  }
  insertToolbar(bar);
  updateChatCount();
}

function updateChatCount() {
  const count = getChat().length;
  const countEl = document.getElementById('tlk-chat-count');
  if (countEl) countEl.textContent = `共 ${count} 条`;
  const jumpInput = document.getElementById('tlk-chat-jump');
  if (jumpInput) {
    jumpInput.max = count > 0 ? String(count - 1) : '0';
    jumpInput.placeholder = count > 0 ? `0-${count - 1}` : '楼层号';
  }
}

function hideSearchResults() {
  const dropdown = document.getElementById('tlk-chat-search-results');
  if (dropdown) dropdown.hidden = true;
}

function runSearch() {
  const searchInput = document.getElementById('tlk-chat-search');
  if (!searchInput || !settings.chat.nav.enabled) return;
  const query = searchInput.value.trim();
  if (!query) {
    lastSearchResult = null;
    hideSearchResults();
    return;
  }
  const result = buildSearchResults(getChat(), query, {
    searchUser: !!settings.chat.nav.searchUser,
    searchAI: !!settings.chat.nav.searchAI,
    limit: 60,
  });
  lastSearchResult = result;
  renderSearchResults(result);
}

function appendHighlighted(parent, text, start, length) {
  const safeStart = Math.max(0, Math.min(text.length, Number(start) || 0));
  const safeLength = Math.max(0, Math.min(text.length - safeStart, Number(length) || 0));
  if (safeStart > 0) parent.append(document.createTextNode(text.slice(0, safeStart)));
  if (safeLength > 0) {
    const mark = document.createElement('mark');
    mark.textContent = text.slice(safeStart, safeStart + safeLength);
    parent.append(mark);
  }
  if (safeStart + safeLength < text.length) {
    parent.append(document.createTextNode(text.slice(safeStart + safeLength)));
  }
}

function renderSearchResults(result) {
  const dropdown = document.getElementById('tlk-chat-search-results');
  if (!dropdown) return;
  dropdown.replaceChildren();
  dropdown.hidden = false;

  const summary = document.createElement('div');
  summary.className = 'tlk-search-summary';
  summary.textContent = result.total === 0
    ? '没有匹配的消息'
    : `匹配 ${result.total} 条${result.total > result.results.length ? `，显示前 ${result.results.length} 条` : ''}`;
  dropdown.appendChild(summary);

  if (result.results.length === 0) return;

  const list = document.createElement('div');
  list.className = 'tlk-search-list';
  for (const item of result.results) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tlk-search-result';
    button.dataset.index = String(item.index);

    const floor = document.createElement('span');
    floor.className = 'tlk-search-floor';
    floor.textContent = `#${item.index}`;
    button.appendChild(floor);

    const role = document.createElement('span');
    role.className = `tlk-search-role ${item.isUser ? 'is-user' : 'is-ai'}`;
    role.textContent = `${item.isUser ? '用户' : 'AI'}${item.isSystem ? ' · 隐藏' : ''}`;
    button.appendChild(role);

    const snippet = document.createElement('span');
    snippet.className = 'tlk-search-snippet';
    appendHighlighted(snippet, item.snippet, item.matchStart, item.matchLength);
    button.appendChild(snippet);

    list.appendChild(button);
  }
  dropdown.appendChild(list);
}

async function jumpToMessage(index) {
  const number = Number(index);
  const chat = getChat();
  if (!Number.isInteger(number) || number < 0 || number >= chat.length) {
    toast(`楼层号无效，当前范围是 0-${Math.max(0, chat.length - 1)}。`, 'warning');
    return;
  }

  let mesElement = findMessageElement(number);
  if (!mesElement && typeof showMoreMessages === 'function') {
    try {
      await showMoreMessages(number + 1);
      await new Promise((resolve) => setTimeout(resolve, 120));
      mesElement = findMessageElement(number);
      if (!mesElement) {
        await showMoreMessages(Number.MAX_SAFE_INTEGER);
        await new Promise((resolve) => setTimeout(resolve, 120));
        mesElement = findMessageElement(number);
      }
    } catch (error) {
      console.warn('[tavern-lite-kit] 加载历史消息失败', error);
    }
  }

  if (!mesElement) {
    toast('该消息还没有渲染出来，暂时无法跳转。', 'warning');
    return;
  }

  hideSearchResults();
  mesElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
  mesElement.classList.remove('tlk-jump-flash');
  void mesElement.offsetWidth;
  mesElement.classList.add('tlk-jump-flash');
  setTimeout(() => mesElement?.classList.remove('tlk-jump-flash'), 1400);
}

/* ----------------------------- 楼层隐藏面板 ----------------------------- */

function fillInput(command) {
  const textarea = document.querySelector('#send_textarea');
  if (!textarea) {
    toast('找不到聊天输入框。', 'error');
    return;
  }
  textarea.value = command;
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
  textarea.focus();
}

function closeHidePanel() {
  hideOverlay?.remove();
  hideOverlay = null;
}

function renderHidePanel() {
  if (!hideOverlay) return;
  const modal = hideOverlay.querySelector('.tlk-modal');
  if (!modal) return;
  const chat = getChat();
  const segments = buildHideSegments(chat);
  const hasAutoHidden = segments.some((segment) => segment.autoHiddenCount > 0);

  modal.innerHTML = `
    <div class="tlk-modal-head">
      <div class="tlk-modal-title">
        <i class="fa-solid fa-layer-group"></i>
        <span>楼层隐藏状态</span>
      </div>
      <div class="tlk-modal-actions">
        <button type="button" class="tlk-icon-button" id="tlk-hide-refresh" title="刷新" aria-label="刷新">
          <i class="fa-solid fa-rotate-right"></i>
        </button>
        <button type="button" class="tlk-icon-button" id="tlk-hide-close" title="关闭" aria-label="关闭">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>
    </div>
    <p class="tlk-hint">点击一段范围，会把对应的 /hide 或 /unhide 指令填入输入框；要自己按发送才会执行。</p>
    ${hasAutoHidden ? '<p class="tlk-hint">标有“自动”的楼层由小白X剧情总结自动隐藏，手动 /unhide 后可能被它再次隐藏。</p>' : ''}
    <div class="tlk-hide-list"></div>
  `;

  modal.querySelector('#tlk-hide-refresh')?.addEventListener('click', () => renderHidePanel());
  modal.querySelector('#tlk-hide-close')?.addEventListener('click', closeHidePanel);

  const list = modal.querySelector('.tlk-hide-list');
  if (!list) return;
  if (segments.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'tlk-empty';
    empty.textContent = '当前聊天还没有消息。';
    list.appendChild(empty);
    return;
  }

  for (const segment of segments) {
    const info = formatHideSegment(segment);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `tlk-hide-segment ${segment.hidden ? 'is-hidden' : 'is-visible'}`;
    button.title = `点击填入：${info.command}`;

    const icon = document.createElement('i');
    icon.className = `fa-solid ${segment.hidden ? 'fa-eye-slash' : 'fa-eye'}`;
    button.appendChild(icon);

    const range = document.createElement('span');
    range.className = 'tlk-hide-range';
    range.textContent = info.label;
    button.appendChild(range);

    if (segment.autoHiddenCount > 0) {
      const auto = document.createElement('span');
      auto.className = 'tlk-hide-auto';
      auto.textContent = `自动 ${segment.autoHiddenCount}`;
      auto.title = '这部分楼层里有小白X剧情总结自动隐藏的楼层，/unhide 后可能被再次隐藏';
      button.appendChild(auto);
    }

    button.addEventListener('click', () => {
      fillInput(info.command);
      closeHidePanel();
    });
    list.appendChild(button);
  }
}

function openHidePanel() {
  if (!settings.chat.hide.enabled) {
    toast('请先在设置里勾选“楼层隐藏”。', 'warning');
    return;
  }
  closeHidePanel();

  hideOverlay = document.createElement('div');
  hideOverlay.className = 'tlk-modal-overlay';
  const modal = document.createElement('div');
  modal.className = 'tlk-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', '楼层隐藏状态');
  hideOverlay.appendChild(modal);
  document.body.appendChild(hideOverlay);

  hideOverlay.addEventListener('mousedown', (event) => {
    if (event.target === hideOverlay) closeHidePanel();
  });
  renderHidePanel();
}

/* ----------------------------- 事件绑定 ----------------------------- */

function onDocumentClickCapture(event) {
  const target = event.target;
  const targetElement = target && typeof target.closest === 'function' ? target : null;
  if (!targetElement) return;

  const searchResult = targetElement.closest('.tlk-search-result');
  if (searchResult) {
    event.preventDefault();
    event.stopImmediatePropagation();
    const index = Number(searchResult.dataset.index);
    if (Number.isInteger(index)) void jumpToMessage(index);
    return;
  }

  if (targetElement.closest('#tlk-open-hide')) {
    if (!settings.chat.hide.enabled) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    openHidePanel();
    return;
  }

  if (targetElement.closest('#tlk-scroll-latest')) {
    if (!settings.chat.autoJump.enabled) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (autoJumpTimer) {
      clearTimeout(autoJumpTimer);
      autoJumpTimer = null;
    }
    scrollChatToLatest();
    return;
  }

  if (!targetElement.closest(SEARCH_WRAP_SELECTOR)) {
    hideSearchResults();
  }
}

function onDocumentKeydown(event) {
  if (event.key !== 'Escape') return;
  if (hideOverlay) {
    event.preventDefault();
    closeHidePanel();
    return;
  }
  const dropdown = document.getElementById('tlk-chat-search-results');
  if (dropdown && !dropdown.hidden) {
    hideSearchResults();
  }
}

function onMessageRendered() {
  updateChatCount();
}

function onUserMessageRendered() {
  updateChatCount();
  scheduleAutoJump(150);
}

function onChatChanged() {
  closeHidePanel();
  hideSearchResults();
  lastSearchResult = null;
  ensureToolbar();
  scheduleAutoJump(150, hasUserInteracted ? scrollChatToLatest : scrollToLastMessageTop);
  setTimeout(() => {
    ensureToolbar();
    updateChatCount();
  }, 80);
}

function onMessageDeleted() {
  closeHidePanel();
  ensureToolbar();
  updateChatCount();
  // 有的酒馆版本先发事件、后重排 DOM；再补一次工具条位置。
  setTimeout(() => {
    ensureToolbar();
    updateChatCount();
  }, 80);
}

function onMoreMessagesLoaded() {
  updateChatCount();
}

function markUserInteraction() {
  hasUserInteracted = true;
  document.removeEventListener('pointerdown', markUserInteraction, true);
  document.removeEventListener('keydown', markUserInteraction, true);
}

function bindEvents() {
  if (eventsBound) return;
  eventsBound = true;

  const on = (name, handler) => {
    const type = event_types?.[name];
    if (type) eventSource.on(type, handler);
  };
  on('USER_MESSAGE_RENDERED', onUserMessageRendered);
  on('CHARACTER_MESSAGE_RENDERED', onMessageRendered);
  on('MORE_MESSAGES_LOADED', onMoreMessagesLoaded);
  on('CHAT_CHANGED', onChatChanged);
  on('MESSAGE_DELETED', onMessageDeleted);

  if (!domEventsBound) {
    domEventsBound = true;
    document.addEventListener('click', onDocumentClickCapture, true);
    document.addEventListener('keydown', onDocumentKeydown);
    document.addEventListener('pointerdown', markUserInteraction, true);
    document.addEventListener('keydown', markUserInteraction, true);
  }
}

/* ----------------------------- 设置 UI ----------------------------- */

function bindCheckbox(root, id, getValue, onChange) {
  const input = root.querySelector(`#${id}`);
  if (!input) return;
  input.checked = !!getValue();
  input.addEventListener('change', () => {
    onChange(!!input.checked);
    saveSettings();
  });
}

export function bindChatToolsUi(root) {
  if (!root) return;

  bindCheckbox(root, 'tlk-nav-enabled', () => settings.chat.nav.enabled, (value) => {
    settings.chat.nav.enabled = value;
    ensureToolbar();
    if (!value) hideSearchResults();
  });
  bindCheckbox(root, 'tlk-nav-user', () => settings.chat.nav.searchUser, (value) => {
    settings.chat.nav.searchUser = value;
    if (settings.chat.nav.enabled && document.getElementById('tlk-chat-search')?.value?.trim()) {
      runSearch();
    }
  });
  bindCheckbox(root, 'tlk-nav-ai', () => settings.chat.nav.searchAI, (value) => {
    settings.chat.nav.searchAI = value;
    if (settings.chat.nav.enabled && document.getElementById('tlk-chat-search')?.value?.trim()) {
      runSearch();
    }
  });

  bindCheckbox(root, 'tlk-hide-enabled', () => settings.chat.hide.enabled, (value) => {
    settings.chat.hide.enabled = value;
    ensureToolbar();
    if (!value) closeHidePanel();
  });

  bindCheckbox(root, 'tlk-auto-jump-enabled', () => settings.chat.autoJump.enabled, (value) => {
    settings.chat.autoJump.enabled = value;
    ensureToolbar();
  });

  root.querySelector('#tlk-open-hide-panel')?.addEventListener('click', () => openHidePanel());
}

export function initChatTools() {
  settings = getSettings();
  bindEvents();
  ensureToolbar();
  scheduleAutoJump(300, scrollToLastMessageTop);
  setTimeout(() => {
    ensureToolbar();
    updateChatCount();
  }, 600);
}
