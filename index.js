/**
 * 优化助手（tavern-lite-kit）
 *
 * 轻量 SillyTavern 扩展。
 * 只保留：聊天自动跳转 / 搜索跳转 / 楼层隐藏、字体管理、
 * 阅读美化开关与自定义 CSS。设置面板 HTML 内联在 src/panel.js 里。
 */

import { getSettings } from './src/state.js';
import { initChatTools, bindChatToolsUi } from './src/chat-tools.js';
import { initFonts, bindFontUi } from './src/fonts.js';
import { initBeautify, bindBeautifyUi } from './src/beautify.js';
import { VERSION } from './src/pure.js';

function reportError(error) {
  console.error('[tavern-lite-kit] 初始化失败', error);
  if (globalThis.toastr?.error) {
    globalThis.toastr.error(`优化助手初始化失败：${error?.message || error}`);
  }
}

const SETTINGS_SELECTORS = ['#extensions_settings', '#extensions_settings2', '#extensions_settings_content'];

function findSettingsContainer() {
  for (const selector of SETTINGS_SELECTORS) {
    const element = document.querySelector(selector);
    if (element) return element;
  }
  return null;
}

/** 等待扩展设置容器出现：用 MutationObserver 代替每 100ms 轮询。 */
function waitForSettingsContainer(timeout = 15000) {
  const existing = findSettingsContainer();
  if (existing) return Promise.resolve(existing);

  return new Promise((resolve) => {
    let timer = null;
    const finish = (element) => {
      observer.disconnect();
      if (timer) clearTimeout(timer);
      resolve(element);
    };
    const observer = new MutationObserver(() => {
      const element = findSettingsContainer();
      if (element) finish(element);
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
    timer = setTimeout(() => finish(findSettingsContainer()), timeout);
  });
}

/** 等浏览器空闲再挂载面板；没有 requestIdleCallback 时退回下一个任务。 */
function waitForIdle(timeout = 1500) {
  return new Promise((resolve) => {
    if (typeof globalThis.requestIdleCallback === 'function') {
      globalThis.requestIdleCallback(() => resolve(), { timeout });
    } else {
      setTimeout(resolve, 0);
    }
  });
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

async function mountSettingsPanel() {
  if (document.getElementById('tlk-settings')) return;
  const container = await waitForSettingsContainer();
  if (!container) {
    console.warn('[tavern-lite-kit] 没找到扩展设置容器，功能仍可使用，但设置面板无法显示。');
    return;
  }

  // 设置面板不是首屏必需内容：等启动任务做完、主线程空闲时再加载并挂载，
  // 避免在酒馆启动时解析面板 HTML、创建节点和绑定一堆监听器。
  await waitForIdle();
  if (document.getElementById('tlk-settings')) return;

  const liveContainer = container.isConnected ? container : findSettingsContainer();
  if (!liveContainer) {
    console.warn('[tavern-lite-kit] 扩展设置容器已消失，设置面板无法显示。');
    return;
  }

  const { PANEL_HTML } = await import('./src/panel.js');
  if (document.getElementById('tlk-settings')) return;
  liveContainer.insertAdjacentHTML('beforeend', PANEL_HTML);
  const root = document.getElementById('tlk-settings');
  if (!root) return;

  bindTabs(root);
  bindChatToolsUi(root);
  bindFontUi(root);
  bindBeautifyUi(root);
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

  // 面板挂载放到空闲时间，不阻塞其他模块在启动阶段生效。
  void mountSettingsPanel().catch(reportError);
}

function scheduleBoot() {
  const run = () => {
    boot().catch(reportError);
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', run, { once: true });
  } else {
    run();
  }
}

scheduleBoot();
