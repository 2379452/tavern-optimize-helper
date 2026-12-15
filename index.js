/**
 * 酒馆轻简工坊（tavern-lite-kit）
 *
 * 轻量 SillyTavern 扩展。
 * 只保留：聊天自动跳转 / 搜索跳转 / 楼层隐藏、字体管理、
 * 阅读美化开关与自定义 CSS。设置面板 HTML 内联在 src/panel.js 里。
 */

import { PANEL_HTML } from './src/panel.js';
import { getSettings, saveSettings } from './src/state.js';
import { initChatTools, bindChatToolsUi } from './src/chat-tools.js';
import { initFonts, bindFontUi } from './src/fonts.js';
import { initBeautify, bindBeautifyUi } from './src/beautify.js';
import { VERSION } from './src/pure.js';

function reportError(error) {
  console.error('[tavern-lite-kit] 初始化失败', error);
  if (globalThis.toastr?.error) {
    globalThis.toastr.error(`酒馆轻简工坊初始化失败：${error?.message || error}`);
  }
}

async function waitForSettingsContainer() {
  const selectors = ['#extensions_settings', '#extensions_settings2', '#extensions_settings_content'];
  const started = Date.now();
  while (Date.now() - started < 15000) {
    for (const selector of selectors) {
      const element = document.querySelector(selector);
      if (element) return element;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return null;
}

function bindTabs(root) {
  const tabs = [...root.querySelectorAll('.tlk-tab')];
  const panes = [...root.querySelectorAll('.tlk-pane')];
  for (const tab of tabs) {
    tab.addEventListener('click', () => {
      const name = tab.dataset.tlkTab;
      for (const item of tabs) {
        const active = item === tab;
        item.classList.toggle('tlk-active', active);
        item.setAttribute('aria-selected', active ? 'true' : 'false');
      }
      for (const pane of panes) {
        pane.classList.toggle('tlk-active', pane.dataset.tlkPane === name);
      }
    });
  }
}

function bindCardCollapses(root) {
  const settings = getSettings();
  const collapsedSections = settings.ui.collapsedSections;

  for (const card of root.querySelectorAll('[data-tlk-collapsible]')) {
    const key = card.dataset.tlkCollapsible;
    const toggle = card.querySelector(':scope > .tlk-card-head .tlk-card-toggle');
    const body = card.querySelector(':scope > .tlk-card-body');
    if (!key || !toggle || !body) continue;

    let collapsed = collapsedSections[key] === true;
    const render = () => {
      card.classList.toggle('is-collapsed', collapsed);
      toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      body.hidden = collapsed;
    };

    render();
    toggle.addEventListener('click', () => {
      collapsed = !collapsed;
      collapsedSections[key] = collapsed;
      render();
      saveSettings();
    });
  }
}

function mountSettingsPanel() {
  if (document.getElementById('tlk-settings')) return;
  return waitForSettingsContainer().then((container) => {
    if (!container) {
      console.warn('[tavern-lite-kit] 没找到扩展设置容器，功能仍可使用，但设置面板无法显示。');
      return;
    }
    if (document.getElementById('tlk-settings')) return;

    container.insertAdjacentHTML('beforeend', PANEL_HTML);
    const root = document.getElementById('tlk-settings');
    if (!root) return;

    bindTabs(root);
    bindCardCollapses(root);
    bindChatToolsUi(root);
    bindFontUi(root);
    bindBeautifyUi(root);
  });
}

async function boot() {
  if (globalThis.__tavernLiteKitBooted) return;
  globalThis.__tavernLiteKitBooted = true;
  globalThis.TavernLiteKit = { version: VERSION };

  // 先初始化模块，确保设置面板即使还没挂载，字体/美化/聊天工具也已经生效。
  getSettings();
  initChatTools();
  initFonts();
  initBeautify();

  await mountSettingsPanel();
}

function scheduleBoot() {
  const run = () => {
    boot().catch(reportError);
  };
  if (typeof globalThis.jQuery === 'function') {
    globalThis.jQuery(run);
  } else if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', run, { once: true });
  } else {
    run();
  }
}

scheduleBoot();
