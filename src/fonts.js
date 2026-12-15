import { getSettings, saveSettings } from './state.js';
import {
  buildFontApplicationCss,
  generateId,
  parseFontInput,
} from './pure.js';

const STYLE_ID = 'tlk-font-style';
let settings = null;
let uiRoot = null;

function toast(message, level = 'info') {
  const toastr = globalThis.toastr;
  if (toastr && typeof toastr[level] === 'function') {
    toastr[level](message);
    return;
  }
  if (level === 'error') console.error('[tavern-lite-kit]', message);
  else console.log('[tavern-lite-kit]', message);
}

function isValidFont(font) {
  return !!font
    && typeof font === 'object'
    && typeof font.id === 'string'
    && !!font.id
    && typeof font.family === 'string'
    && !!font.family
    && typeof font.css === 'string';
}

function sanitizeFontSettings() {
  const list = Array.isArray(settings.fonts.list) ? settings.fonts.list : [];
  settings.fonts.list = list
    .filter(isValidFont)
    .map((font) => ({
      id: font.id,
      name: typeof font.name === 'string' && font.name ? font.name : font.family,
      family: font.family,
      type: font.type === 'fontface' ? 'fontface' : 'import',
      css: font.css,
    }));
  if (!settings.fonts.list.some((font) => font.id === settings.fonts.currentId)) {
    settings.fonts.currentId = null;
  }
}

function getCurrentFont() {
  if (!settings.fonts.currentId) return null;
  return settings.fonts.list.find((font) => font.id === settings.fonts.currentId) || null;
}

function isFontActive(font) {
  return !!settings.fonts.enabled && !!font && settings.fonts.currentId === font.id;
}

function removeAppliedFont() {
  document.getElementById(STYLE_ID)?.remove();
}

function applyCurrentFont() {
  removeAppliedFont();
  if (!settings.fonts.enabled) return;
  const font = getCurrentFont();
  if (!font) return;
  const css = buildFontApplicationCss(font);
  if (!css) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = css;
  document.head.appendChild(style);
}

function setFontEnabled(enabled) {
  settings.fonts.enabled = !!enabled;
  saveSettings();
  applyCurrentFont();
}

function addFont(name, cssText) {
  const parsed = parseFontInput(cssText, name);
  if (!parsed.ok) {
    toast(parsed.error, 'error');
    return false;
  }

  if (settings.fonts.list.some((font) => font.name === parsed.font.name)) {
    toast(`已经有名为“${parsed.font.name}”的字体了，请换个名字或先删除旧的。`, 'warning');
    return false;
  }

  const font = {
    id: generateId('font'),
    ...parsed.font,
  };
  settings.fonts.list.push(font);
  settings.fonts.currentId = font.id;
  settings.fonts.enabled = true;
  saveSettings();
  applyCurrentFont();
  refreshFontUi();
  toast(`已添加并应用字体：${font.name}`);
  return true;
}

function deleteFont(id) {
  const font = settings.fonts.list.find((item) => item.id === id);
  if (!font) return;
  settings.fonts.list = settings.fonts.list.filter((item) => item.id !== id);
  if (settings.fonts.currentId === id) settings.fonts.currentId = null;
  saveSettings();
  applyCurrentFont();
  refreshFontUi();
  toast(`已删除字体：${font.name}`);
}

function clearAllFonts() {
  if (settings.fonts.list.length === 0) {
    toast('字体库已经是空的。');
    return;
  }
  const confirmed = globalThis.confirm?.('确定清空所有字体吗？');
  if (confirmed === false) return;
  settings.fonts.list = [];
  settings.fonts.currentId = null;
  saveSettings();
  applyCurrentFont();
  refreshFontUi();
  toast('已清空字体库。');
}

function toggleFont(id) {
  const font = settings.fonts.list.find((item) => item.id === id);
  if (!font) return;
  if (!settings.fonts.enabled) {
    // 字体功能关闭时点击“应用”，直接启用并应用这个字体。
    settings.fonts.enabled = true;
    settings.fonts.currentId = id;
  } else {
    settings.fonts.currentId = settings.fonts.currentId === id ? null : id;
  }
  saveSettings();
  applyCurrentFont();
  refreshFontUi();
}

function createIconButton(action, font, label, iconClass) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `menu_button tlk-btn tlk-btn-small ${action === 'delete' ? 'tlk-danger' : ''}`;
  button.dataset.fontAction = action;
  button.dataset.fontId = font.id;
  button.title = label;
  button.innerHTML = `<i class="fa-solid ${iconClass}"></i>`;
  return button;
}

function renderFontList() {
  if (!uiRoot) return;
  const listEl = uiRoot.querySelector('#tlk-font-list');
  const currentNameEl = uiRoot.querySelector('#tlk-font-current-name');
  if (!listEl) return;

  const selected = getCurrentFont();
  const current = settings.fonts.enabled ? selected : null;
  if (currentNameEl) {
    currentNameEl.textContent = current
      ? current.name
      : (selected ? `${selected.name}（未启用）` : '未选择');
  }
  listEl.replaceChildren();

  if (settings.fonts.list.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'tlk-empty';
    empty.textContent = '字体库是空的。还没有添加任何字体。';
    listEl.appendChild(empty);
    return;
  }

  for (const font of settings.fonts.list) {
    const item = document.createElement('div');
    item.className = 'tlk-font-item';
    const active = isFontActive(font);
    item.classList.toggle('is-current', active);

    const info = document.createElement('div');
    info.className = 'tlk-font-info';

    const name = document.createElement('div');
    name.className = 'tlk-font-name';
    name.textContent = font.name;
    info.appendChild(name);

    const meta = document.createElement('div');
    meta.className = 'tlk-font-meta';
    meta.textContent = `font-family: ${font.family} · ${font.type === 'fontface' ? '@font-face' : '@import'}`;
    info.appendChild(meta);

    const actions = document.createElement('div');
    actions.className = 'tlk-font-actions';

    const applyButton = createIconButton(
      'apply',
      font,
      active ? '停用这个字体' : '应用这个字体',
      active ? 'fa-toggle-on' : 'fa-toggle-off',
    );
    applyButton.classList.add('tlk-font-apply');
    applyButton.title = active ? '停用字体' : '应用字体';
    applyButton.setAttribute('aria-label', applyButton.title);

    const deleteButton = createIconButton('delete', font, '删除字体', 'fa-trash');
    deleteButton.classList.add('tlk-font-delete');
    deleteButton.setAttribute('aria-label', '删除字体');

    actions.appendChild(applyButton);
    actions.appendChild(deleteButton);
    item.appendChild(info);
    item.appendChild(actions);
    listEl.appendChild(item);
  }
}

function refreshFontUi() {
  if (!uiRoot) return;
  const enabled = uiRoot.querySelector('#tlk-font-enabled');
  if (enabled) enabled.checked = !!settings.fonts.enabled;
  renderFontList();
}

export function bindFontUi(root) {
  if (!root) return;
  uiRoot = root;

  const enabled = root.querySelector('#tlk-font-enabled');
  enabled?.addEventListener('change', () => {
    setFontEnabled(enabled.checked);
    refreshFontUi();
  });

  root.querySelector('#tlk-font-add')?.addEventListener('click', () => {
    const nameInput = root.querySelector('#tlk-font-name');
    const cssInput = root.querySelector('#tlk-font-css');
    if (!cssInput) return;
    const ok = addFont(nameInput?.value || '', cssInput.value);
    if (ok) {
      if (nameInput) nameInput.value = '';
      cssInput.value = '';
    }
  });

  root.querySelector('#tlk-font-clear-all')?.addEventListener('click', clearAllFonts);

  root.querySelector('#tlk-font-list')?.addEventListener('click', (event) => {
    const button = event.target?.closest?.('button[data-font-action]');
    if (!button) return;
    const id = button.dataset.fontId;
    if (!id) return;
    if (button.dataset.fontAction === 'apply') toggleFont(id);
    else if (button.dataset.fontAction === 'delete') deleteFont(id);
  });

  refreshFontUi();
}

export function initFonts() {
  settings = getSettings();
  sanitizeFontSettings();
  applyCurrentFont();
}
