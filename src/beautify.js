import { getSettings, saveSettings } from './state.js';
import { clampNumber } from './pure.js';

const CUSTOM_CSS_STYLE_ID = 'tlk-custom-css';
const WI_GROUP_CLASS = 'tlk-wi-btn-group';
const WI_HEADER_SELECTOR = '.world_entry .inline-drawer-header';
const WI_BUTTON_CLASSES = ['move_entry_button', 'duplicate_entry_button', 'delete_entry_button'];
let settings = null;
let uiRoot = null;
let wiObserver = null;
let wiWrapScheduled = false;
let wiSupportBound = false;

function toast(message, level = 'info') {
  const toastr = globalThis.toastr;
  if (toastr && typeof toastr[level] === 'function') {
    toastr[level](message);
    return;
  }
  if (level === 'error') console.error('[tavern-lite-kit]', message);
  else console.log('[tavern-lite-kit]', message);
}

function normalizeWidth(value) {
  return Math.round(clampNumber(value, 0, 100, 0));
}

function normalizeScale(value) {
  return Math.round(clampNumber(value, 0.5, 2.5, 1) * 100) / 100;
}

function applyBodyClasses() {
  const beautify = settings.beautify;
  const body = document.body;
  if (!body) return;
  const fullwidth = !!beautify.fullwidth;
  body.classList.toggle('tlk-fullwidth-mode', fullwidth);
  body.classList.toggle('tlk-fullwidth-hide-avatar', !!(fullwidth && beautify.fullwidthHideAvatar));
  body.classList.toggle('tlk-fullwidth-hide-name', !!(fullwidth && beautify.fullwidthHideName));
  body.classList.toggle('tlk-fullwidth-show-ghost', !!(fullwidth && beautify.fullwidthShowGhost));
  body.classList.toggle('tlk-hide-names', !!beautify.hideNames);
  body.classList.toggle('tlk-hide-copy-button', !!beautify.hideCopyButton);
  body.classList.toggle('tlk-hide-scrollbar', !!beautify.hideScrollbar);
  document.documentElement.classList.toggle('tlk-hide-main-scrollbar', !!beautify.hideMainScrollbar);
  body.classList.toggle('tlk-wi-button-vertical', !!beautify.wiButtonVertical);
  body.classList.toggle('tlk-chat-font-independent', !!beautify.chatFontIndependent);

  const width = normalizeWidth(beautify.fullwidthWidth);
  document.documentElement.style.setProperty('--tlk-fullwidth-padding', `${width * 0.25}%`);

  const scale = normalizeScale(beautify.chatFontScale);
  document.documentElement.style.setProperty('--tlk-chat-font-scale', String(scale));
}

function removeCustomCss() {
  document.getElementById(CUSTOM_CSS_STYLE_ID)?.remove();
}

function applyCustomCss() {
  removeCustomCss();
  if (!settings.beautify.customCssEnabled) return;
  const css = String(settings.beautify.customCss || '');
  if (!css.trim()) return;
  const style = document.createElement('style');
  style.id = CUSTOM_CSS_STYLE_ID;
  style.textContent = css;
  document.head.appendChild(style);
}

function applyAll() {
  applyBodyClasses();
  applyCustomCss();
}

function wrapWiButtons() {
  document.querySelectorAll(WI_HEADER_SELECTOR).forEach((header) => {
    if (header.closest('.template_element, #entry_edit_template')) return;
    header.querySelectorAll(`.${WI_GROUP_CLASS}:empty`).forEach((empty) => empty.remove());
    if (header.querySelector(`.${WI_GROUP_CLASS}`)) return;

    const buttons = WI_BUTTON_CLASSES
      .map((className) => header.querySelector(`.${className}`))
      .filter(Boolean);
    if (buttons.length < WI_BUTTON_CLASSES.length) return;
    // 已经被其他扩展（如毛球点心铺）包成按钮组时，不重复嵌套。
    if (!buttons.every((button) => button.parentElement === header)) return;

    const group = document.createElement('div');
    group.className = WI_GROUP_CLASS;
    group.append(...buttons);
    header.append(group);
  });
}

function unwrapWiButtons() {
  document.querySelectorAll(`.${WI_GROUP_CLASS}`).forEach((group) => {
    const parent = group.parentElement;
    if (!parent) return;
    while (group.firstChild) parent.appendChild(group.firstChild);
    group.remove();
  });
}

function scheduleWiWrap() {
  if (!settings?.beautify?.wiButtonVertical || wiWrapScheduled) return;
  wiWrapScheduled = true;
  requestAnimationFrame(() => {
    wiWrapScheduled = false;
    if (settings?.beautify?.wiButtonVertical) wrapWiButtons();
  });
}

function observeWiRoot() {
  if (wiObserver) return;
  const root = document.getElementById('WorldInfo');
  if (!root) return;
  wiObserver = new MutationObserver(scheduleWiWrap);
  wiObserver.observe(root, { childList: true, subtree: true });
}

function applyWiButtonLayout() {
  if (!settings) return;
  if (settings.beautify.wiButtonVertical) {
    observeWiRoot();
    wrapWiButtons();
  } else {
    unwrapWiButtons();
  }
}

function bindWiButtonSupport() {
  if (wiSupportBound) return;
  wiSupportBound = true;
  observeWiRoot();
  document.addEventListener('click', (event) => {
    if (!settings?.beautify?.wiButtonVertical) return;
    const target = event.target instanceof Element ? event.target.closest('#WIDrawerIcon') : null;
    if (!target) return;
    observeWiRoot();
    setTimeout(() => {
      if (settings?.beautify?.wiButtonVertical) {
        observeWiRoot();
        wrapWiButtons();
      }
    }, 300);
  });
}

function bindCheckbox(root, id, key, afterChange) {
  const input = root.querySelector(`#${id}`);
  if (!input) return;
  input.checked = !!settings.beautify[key];
  input.addEventListener('change', () => {
    settings.beautify[key] = !!input.checked;
    saveSettings();
    applyBodyClasses();
    refreshSubSettingsVisibility();
    afterChange?.();
  });
}

function bindSlider(root, id, key, normalize, format) {
  const range = root.querySelector(`#${id}`);
  const number = root.querySelector(`#${id}-value`);
  if (!range && !number) return;

  const current = normalize(settings.beautify[key]);
  if (range) range.value = String(current);
  if (number) number.value = format(current);

  const applyValue = (value) => {
    settings.beautify[key] = value;
    saveSettings();
    applyBodyClasses();
  };

  range?.addEventListener('input', () => {
    const value = normalize(range.value);
    applyValue(value);
    range.value = String(value);
    if (number) number.value = format(value);
  });

  if (!number) return;

  const restore = () => {
    const value = normalize(settings.beautify[key]);
    if (range) range.value = String(value);
    number.value = format(value);
  };

  const commitNumber = () => {
    const raw = number.value.trim();
    const numeric = Number(raw);
    if (raw === '' || !Number.isFinite(numeric)) {
      restore();
      return;
    }
    const value = normalize(numeric);
    applyValue(value);
    if (range) range.value = String(value);
    number.value = format(value);
  };

  number.addEventListener('change', commitNumber);
  number.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    commitNumber();
    number.blur();
  });
}

function refreshSubSettingsVisibility() {
  if (!uiRoot) return;
  const fullwidthRow = uiRoot.querySelector('#tlk-fullwidth-width-row');
  if (fullwidthRow) fullwidthRow.hidden = !settings.beautify.fullwidth;
  const fontRow = uiRoot.querySelector('#tlk-chat-font-row');
  if (fontRow) fontRow.hidden = !settings.beautify.chatFontIndependent;
}

function refreshBeautifyUi() {
  if (!uiRoot) return;
  const beautify = settings.beautify;
  const setChecked = (id, key) => {
    const input = uiRoot.querySelector(`#${id}`);
    if (input) input.checked = !!beautify[key];
  };
  setChecked('tlk-fullwidth', 'fullwidth');
  setChecked('tlk-fullwidth-hide-avatar', 'fullwidthHideAvatar');
  setChecked('tlk-fullwidth-hide-name', 'fullwidthHideName');
  setChecked('tlk-fullwidth-show-ghost', 'fullwidthShowGhost');
  setChecked('tlk-hide-names', 'hideNames');
  setChecked('tlk-hide-copy', 'hideCopyButton');
  setChecked('tlk-hide-scrollbar', 'hideScrollbar');
  setChecked('tlk-hide-main-scrollbar', 'hideMainScrollbar');
  setChecked('tlk-wi-button-vertical', 'wiButtonVertical');
  setChecked('tlk-chat-font-enabled', 'chatFontIndependent');
  setChecked('tlk-css-enabled', 'customCssEnabled');

  const widthInput = uiRoot.querySelector('#tlk-fullwidth-width');
  const widthValue = uiRoot.querySelector('#tlk-fullwidth-width-value');
  const width = normalizeWidth(beautify.fullwidthWidth);
  if (widthInput) widthInput.value = String(width);
  if (widthValue) widthValue.value = String(width);

  const scaleInput = uiRoot.querySelector('#tlk-chat-font-scale');
  const scaleValue = uiRoot.querySelector('#tlk-chat-font-scale-value');
  const scale = normalizeScale(beautify.chatFontScale);
  if (scaleInput) scaleInput.value = String(scale);
  if (scaleValue) scaleValue.value = scale.toFixed(2);

  const cssInput = uiRoot.querySelector('#tlk-css-text');
  if (cssInput) cssInput.value = String(beautify.customCss || '');

  refreshSubSettingsVisibility();
}

export function bindBeautifyUi(root) {
  if (!root) return;
  uiRoot = root;

  bindCheckbox(root, 'tlk-fullwidth', 'fullwidth');
  bindCheckbox(root, 'tlk-fullwidth-hide-avatar', 'fullwidthHideAvatar');
  bindCheckbox(root, 'tlk-fullwidth-hide-name', 'fullwidthHideName');
  bindCheckbox(root, 'tlk-fullwidth-show-ghost', 'fullwidthShowGhost');
  bindCheckbox(root, 'tlk-hide-names', 'hideNames');
  bindCheckbox(root, 'tlk-hide-copy', 'hideCopyButton');
  bindCheckbox(root, 'tlk-hide-scrollbar', 'hideScrollbar');
  bindCheckbox(root, 'tlk-hide-main-scrollbar', 'hideMainScrollbar');
  bindCheckbox(root, 'tlk-wi-button-vertical', 'wiButtonVertical', applyWiButtonLayout);
  bindCheckbox(root, 'tlk-chat-font-enabled', 'chatFontIndependent');

  bindSlider(root, 'tlk-fullwidth-width', 'fullwidthWidth', normalizeWidth, (value) => String(value));
  bindSlider(root, 'tlk-chat-font-scale', 'chatFontScale', normalizeScale, (value) => value.toFixed(2));

  const cssEnabled = root.querySelector('#tlk-css-enabled');
  cssEnabled?.addEventListener('change', () => {
    settings.beautify.customCssEnabled = !!cssEnabled.checked;
    saveSettings();
    applyCustomCss();
  });

  const cssText = root.querySelector('#tlk-css-text');
  root.querySelector('#tlk-css-apply')?.addEventListener('click', () => {
    settings.beautify.customCss = cssText?.value || '';
    settings.beautify.customCssEnabled = true;
    if (cssEnabled) cssEnabled.checked = true;
    saveSettings();
    applyCustomCss();
    toast('自定义 CSS 已保存并应用。');
  });

  root.querySelector('#tlk-css-clear')?.addEventListener('click', () => {
    settings.beautify.customCss = '';
    if (cssText) cssText.value = '';
    saveSettings();
    applyCustomCss();
    toast('自定义 CSS 已清空。');
  });

  refreshBeautifyUi();
}

export function initBeautify() {
  settings = getSettings();
  applyAll();
  bindWiButtonSupport();
  applyWiButtonLayout();
}
