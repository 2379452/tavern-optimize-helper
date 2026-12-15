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
  messageFingerprint,
  reconcileFoldsWithChat,
} from './pure.js';

let settings = null;
let eventsBound = false;
let domEventsBound = false;
let lastSearchResult = null;
let hideOverlay = null;

const FOLD_BUTTON_SELECTOR = '.tlk-fold-open';
const FOLD_BAR_SELECTOR = '.tlk-fold-bar';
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

function getScopeKeys() {
  const context = getContext();
  const character = context?.characters?.[context?.characterId];
  let avatar;
  if (context?.groupId) avatar = `group:${context.groupId}`;
  else avatar = character?.avatar;
  if (!avatar) avatar = 'default';
  return {
    avatar,
    chatId: context?.chatId || 'unsaved',
  };
}

function getAllFolds() {
  if (!settings.chat.folds || typeof settings.chat.folds !== 'object') {
    settings.chat.folds = {};
  }
  return settings.chat.folds;
}

function getCurrentFolds() {
  const { avatar, chatId } = getScopeKeys();
  const all = getAllFolds();
  return all?.[avatar]?.[chatId] && typeof all[avatar][chatId] === 'object'
    ? all[avatar][chatId]
    : {};
}

function setCurrentFolds(folds) {
  const { avatar, chatId } = getScopeKeys();
  const all = getAllFolds();
  if (!all[avatar] || typeof all[avatar] !== 'object') all[avatar] = {};
  all[avatar][chatId] = folds;
  saveSettings();
}

function findMessageElement(id) {
  const safeId = cssEscape(id);
  return document.querySelector(`#chat .mes[mesid="${safeId}"]`)
    || document.querySelector(`.mes[mesid="${safeId}"]`);
}

function findFoldBar(id) {
  return document.querySelector(`.tlk-fold-bar[data-tlk-mesid="${cssEscape(id)}"]`);
}

function canFoldMessage(mesElement) {
  const isUser = mesElement.getAttribute('is_user') === 'true';
  if (isUser && !settings.chat.fold.allowUser) return false;
  if (!isUser && !settings.chat.fold.allowAI) return false;
  return true;
}

/** 消息删除/插入后，用指纹把折叠记录挪到正确的楼层号。 */
function reconcileFolds(folds) {
  const result = reconcileFoldsWithChat(folds, getChat());
  if (!result.changed) return folds;
  setCurrentFolds(result.folds);
  return result.folds;
}

function applyFoldVisibility(mesElement, collapsed) {
  if (!mesElement) return;
  if (mesElement.dataset.tlkPrevDisplay === undefined) {
    mesElement.dataset.tlkPrevDisplay = mesElement.style.display || '';
  }
  mesElement.style.display = collapsed ? 'none' : (mesElement.dataset.tlkPrevDisplay || '');
  mesElement.classList.toggle('tlk-folded', true);
}

function updateFoldBar(bar, id, state) {
  if (!bar) return;
  const title = bar.querySelector('.tlk-fold-title');
  if (title) {
    title.textContent = state.title || '未命名折叠';
    title.classList.toggle('tlk-fold-title-empty', !state.title);
  }
  const toggle = bar.querySelector('.tlk-fold-toggle');
  if (toggle) {
    toggle.title = state.collapsed ? '展开消息' : '收起消息';
    toggle.setAttribute('aria-label', state.collapsed ? '展开消息' : '收起消息');
    const icon = toggle.querySelector('i');
    if (icon) {
      icon.className = `fa-solid ${state.collapsed ? 'fa-chevron-down' : 'fa-chevron-up'}`;
    }
  }
  bar.classList.toggle('tlk-fold-expanded', !state.collapsed);
  bar.dataset.tlkMesid = String(id);
}

function createFoldBar(id, state) {
  const bar = document.createElement('div');
  bar.className = 'tlk-fold-bar';
  bar.dataset.tlkMesid = String(id);

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'tlk-fold-toggle';
  toggle.innerHTML = '<i class="fa-solid fa-chevron-down"></i>';
  bar.appendChild(toggle);

  const title = document.createElement('span');
  title.className = 'tlk-fold-title';
  title.textContent = state.title || '未命名折叠';
  bar.appendChild(title);

  const actions = document.createElement('span');
  actions.className = 'tlk-fold-actions';

  const edit = document.createElement('button');
  edit.type = 'button';
  edit.className = 'tlk-fold-edit';
  edit.title = '编辑折叠标题';
  edit.setAttribute('aria-label', '编辑折叠标题');
  edit.innerHTML = '<i class="fa-solid fa-pencil"></i>';
  actions.appendChild(edit);

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'tlk-fold-delete';
  remove.title = '删除折叠栏并还原消息';
  remove.setAttribute('aria-label', '删除折叠栏并还原消息');
  remove.innerHTML = '<i class="fa-solid fa-trash"></i>';
  actions.appendChild(remove);

  bar.appendChild(actions);
  updateFoldBar(bar, id, state);
  return bar;
}

function mountFoldBar(id, state, mesElement, { save = false } = {}) {
  if (!mesElement || !state) return;
  let bar = findFoldBar(id);
  if (!bar) {
    bar = createFoldBar(id, state);
    mesElement.parentNode?.insertBefore(bar, mesElement.nextSibling);
  }
  updateFoldBar(bar, id, state);
  applyFoldVisibility(mesElement, !!state.collapsed);
  if (save) saveSettings();
}

function foldMessage(id, mesElement) {
  if (!settings.chat.fold.enabled || !mesElement) return;
  if (!canFoldMessage(mesElement)) {
    toast('当前设置不允许折叠这类消息。', 'warning');
    return;
  }

  const folds = getCurrentFolds();
  if (folds[id]) return;
  if (findFoldBar(id)) return;

  const chat = getChat();
  const message = chat[Number(id)];
  folds[id] = {
    title: '',
    collapsed: true,
    fingerprint: messageFingerprint(message),
  };
  setCurrentFolds(folds);
  mountFoldBar(id, folds[id], mesElement);
  hideSearchResults();
}

function toggleFold(id) {
  const folds = getCurrentFolds();
  const state = folds[id];
  const mesElement = findMessageElement(id);
  if (!state || !mesElement) return;
  state.collapsed = !state.collapsed;
  setCurrentFolds(folds);
  mountFoldBar(id, state, mesElement);
}

function editFoldTitle(id) {
  const folds = getCurrentFolds();
  const state = folds[id];
  const mesElement = findMessageElement(id);
  if (!state || !mesElement) return;

  const nextTitle = globalThis.prompt?.('请输入折叠标题（可留空）：', state.title || '');
  if (nextTitle === null || nextTitle === undefined) return;
  state.title = String(nextTitle).trim();
  setCurrentFolds(folds);
  mountFoldBar(id, state, mesElement);
}

function deleteFold(id) {
  const folds = getCurrentFolds();
  if (!folds[id]) return;
  delete folds[id];
  setCurrentFolds(folds);

  const bar = findFoldBar(id);
  bar?.remove();
  const mesElement = findMessageElement(id);
  if (mesElement) {
    mesElement.style.display = mesElement.dataset.tlkPrevDisplay || '';
    delete mesElement.dataset.tlkPrevDisplay;
    mesElement.classList.remove('tlk-folded');
  }
}

function cleanupFoldDom() {
  document.querySelectorAll(FOLD_BAR_SELECTOR).forEach((bar) => bar.remove());
  document.querySelectorAll('#chat .mes.tlk-folded').forEach((mesElement) => {
    mesElement.style.display = mesElement.dataset.tlkPrevDisplay || '';
    delete mesElement.dataset.tlkPrevDisplay;
    mesElement.classList.remove('tlk-folded');
  });
  document.querySelectorAll('#chat .mes.tlk-processed').forEach((mesElement) => {
    mesElement.classList.remove('tlk-processed');
  });
  document.querySelectorAll(`#chat ${FOLD_BUTTON_SELECTOR}`).forEach((button) => button.remove());
}

function restoreFolds() {
  const folds = reconcileFolds(getCurrentFolds());
  for (const [id, state] of Object.entries(folds)) {
    const mesElement = findMessageElement(id);
    if (mesElement) mountFoldBar(id, state, mesElement);
  }
}

function injectFoldButton(mesElement) {
  if (!settings.chat.fold.enabled) return;
  if (mesElement.classList.contains('tlk-processed')) return;

  if (!canFoldMessage(mesElement)) {
    mesElement.classList.add('tlk-processed');
    return;
  }

  const extraButtons = mesElement.querySelector('.extraMesButtons');
  if (!extraButtons) return;

  if (!extraButtons.querySelector(FOLD_BUTTON_SELECTOR)) {
    const button = document.createElement('div');
    button.className = 'mes_button tlk-fold-open fa-solid fa-folder-open interactable';
    button.title = '折叠消息';
    button.setAttribute('role', 'button');
    button.tabIndex = 0;
    button.dataset.tlkMesid = mesElement.getAttribute('mesid') || '';
    extraButtons.insertBefore(button, extraButtons.firstChild);
  }
  mesElement.classList.add('tlk-processed');
}

function scanMessages() {
  if (!settings.chat.fold.enabled) return;
  document.querySelectorAll('#chat .mes[mesid]:not(.tlk-processed)').forEach((mesElement) => {
    injectFoldButton(mesElement);
  });
}

function refreshFoldDom() {
  cleanupFoldDom();
  if (!settings.chat.fold.enabled) return;
  restoreFolds();
  scanMessages();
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

function ensureToolbar() {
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
  buildToolbarContent(bar);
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

  const foldOpen = targetElement.closest(FOLD_BUTTON_SELECTOR);
  if (foldOpen) {
    if (!settings.chat.fold.enabled) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const id = foldOpen.dataset.tlkMesid;
    const mesElement = findMessageElement(id);
    if (mesElement) foldMessage(id, mesElement);
    return;
  }

  const foldControl = targetElement.closest('.tlk-fold-toggle, .tlk-fold-edit, .tlk-fold-delete');
  if (foldControl) {
    if (!settings.chat.fold.enabled) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const bar = foldControl.closest(FOLD_BAR_SELECTOR);
    const id = bar?.dataset.tlkMesid;
    if (!id) return;
    if (foldControl.classList.contains('tlk-fold-toggle')) toggleFold(id);
    else if (foldControl.classList.contains('tlk-fold-edit')) editFoldTitle(id);
    else deleteFold(id);
    return;
  }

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

function onMessageRendered(messageId) {
  updateChatCount();
  if (!settings.chat.fold.enabled) return;
  const mesElement = findMessageElement(messageId);
  if (!mesElement) return;
  const id = mesElement.getAttribute('mesid');
  if (id === null) return;
  const state = getCurrentFolds()[id];
  if (state) mountFoldBar(id, state, mesElement);
  injectFoldButton(mesElement);
}

function onChatChanged() {
  closeHidePanel();
  hideSearchResults();
  lastSearchResult = null;
  ensureToolbar();
  refreshFoldDom();
  setTimeout(() => {
    ensureToolbar();
    if (settings.chat.fold.enabled) {
      restoreFolds();
      scanMessages();
    }
    updateChatCount();
  }, 80);
}

function onMessageDeleted() {
  closeHidePanel();
  ensureToolbar();
  refreshFoldDom();
  updateChatCount();
  // 有的酒馆版本先发事件、后重排 DOM；再补一次，避免折叠栏挂到错误的楼层号上。
  setTimeout(() => {
    ensureToolbar();
    refreshFoldDom();
    updateChatCount();
  }, 80);
}

function onMoreMessagesLoaded() {
  updateChatCount();
  if (!settings.chat.fold.enabled) return;
  restoreFolds();
  scanMessages();
}

function bindEvents() {
  if (eventsBound) return;
  eventsBound = true;

  const on = (name, handler) => {
    const type = event_types?.[name];
    if (type) eventSource.on(type, handler);
  };
  on('USER_MESSAGE_RENDERED', onMessageRendered);
  on('CHARACTER_MESSAGE_RENDERED', onMessageRendered);
  on('MORE_MESSAGES_LOADED', onMoreMessagesLoaded);
  on('CHAT_CHANGED', onChatChanged);
  on('MESSAGE_DELETED', onMessageDeleted);

  if (!domEventsBound) {
    domEventsBound = true;
    document.addEventListener('click', onDocumentClickCapture, true);
    document.addEventListener('keydown', onDocumentKeydown);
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

  bindCheckbox(root, 'tlk-fold-enabled', () => settings.chat.fold.enabled, (value) => {
    settings.chat.fold.enabled = value;
    refreshFoldDom();
  });
  bindCheckbox(root, 'tlk-fold-user', () => settings.chat.fold.allowUser, (value) => {
    settings.chat.fold.allowUser = value;
    if (settings.chat.fold.enabled) refreshFoldDom();
  });
  bindCheckbox(root, 'tlk-fold-ai', () => settings.chat.fold.allowAI, (value) => {
    settings.chat.fold.allowAI = value;
    if (settings.chat.fold.enabled) refreshFoldDom();
  });

  root.querySelector('#tlk-fold-clear-current')?.addEventListener('click', () => {
    setCurrentFolds({});
    refreshFoldDom();
    toast('已清除当前聊天的折叠记录。');
  });

  root.querySelector('#tlk-fold-clear-all')?.addEventListener('click', () => {
    settings.chat.folds = {};
    saveSettings();
    refreshFoldDom();
    toast('已清空所有折叠记录。');
  });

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

  root.querySelector('#tlk-open-hide-panel')?.addEventListener('click', () => openHidePanel());
}

export function initChatTools() {
  settings = getSettings();
  bindEvents();
  ensureToolbar();
  refreshFoldDom();
  setTimeout(() => {
    ensureToolbar();
    if (settings.chat.fold.enabled) {
      restoreFolds();
      scanMessages();
    }
    updateChatCount();
  }, 600);
}
