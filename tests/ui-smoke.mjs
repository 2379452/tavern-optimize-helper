/**
 * 用无头 Chrome + 一个模拟酒馆页面跑 UI 冒烟测试。
 *
 * 运行：node tests/ui-smoke.mjs
 * 需要本机有 Chrome 或 Edge。测试不会读写真实的酒馆数据。
 */
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

const TESTS_DIR = import.meta.dirname;
const PROJECT_ROOT = path.resolve(TESTS_DIR, '..');
const MOCK_ROOT = path.join(TESTS_DIR, 'mock');
const SHOTS_DIR = path.join(TESTS_DIR, 'shots');
const EXT_PREFIX = '/scripts/extensions/third-party/tavern-lite-kit/';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

function safeResolve(root, relativePath) {
  const resolved = path.resolve(root, relativePath);
  const normalizedRoot = path.resolve(root) + path.sep;
  if (resolved !== path.resolve(root) && !resolved.startsWith(normalizedRoot)) return null;
  return resolved;
}

function createStaticServer() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      let filePath = null;
      const pathname = decodeURIComponent(url.pathname);

      if (pathname === '/favicon.ico') {
        res.writeHead(204);
        res.end();
        return;
      } else if (pathname === '/' || pathname === '/index.html') {
        filePath = path.join(MOCK_ROOT, 'index.html');
      } else if (pathname === '/scripts/extensions.js') {
        filePath = path.join(MOCK_ROOT, 'scripts/extensions.js');
      } else if (pathname === '/script.js') {
        filePath = path.join(MOCK_ROOT, 'script.js');
      } else if (pathname === '/mock/ui-tests.js') {
        filePath = path.join(MOCK_ROOT, 'ui-tests.js');
      } else if (pathname.startsWith(EXT_PREFIX)) {
        const relative = pathname.slice(EXT_PREFIX.length);
        filePath = safeResolve(PROJECT_ROOT, relative);
      }

      if (!filePath) {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }

      const data = await fsp.readFile(filePath);
      const type = MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
      res.writeHead(200, {
        'content-type': type,
        'cache-control': 'no-store',
      });
      res.end(data);
    } catch (error) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(`Not found: ${error?.message || error}`);
    }
  });
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error('找不到 Chrome 或 Edge，可用环境变量 CHROME_PATH 指定。');
}

async function waitForDebugger(port, timeout = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (response.ok) {
        const targets = await response.json();
        const page = targets.find((target) => target.type === 'page');
        if (page) return page;
      }
    } catch {
      // not ready yet
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('等待 Chrome 调试端口超时');
}

class CDP {
  constructor(webSocketUrl) {
    this.socket = new WebSocket(webSocketUrl);
    this.nextId = 0;
    this.pending = new Map();
    this.errors = [];
    this.warnings = [];

    this.socket.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const waiter = this.pending.get(message.id);
        if (!waiter) return;
        this.pending.delete(message.id);
        if (message.error) waiter.reject(new Error(JSON.stringify(message.error)));
        else waiter.resolve(message.result);
        return;
      }
      if (message.method === 'Runtime.exceptionThrown') {
        const details = message.params?.exceptionDetails;
        this.errors.push(details?.exception?.description || details?.text || 'Runtime exception');
      } else if (message.method === 'Runtime.consoleAPICalled') {
        const type = message.params?.type;
        const text = (message.params?.args || [])
          .map((arg) => arg.value ?? arg.description ?? '')
          .join(' ');
        if (type === 'error') this.errors.push(text || 'console.error');
        else if (type === 'warning') this.warnings.push(text || 'console.warn');
      } else if (message.method === 'Log.entryAdded') {
        const entry = message.params?.entry;
        if (entry?.level === 'error') this.errors.push(entry.text || 'log error');
      }
    };
  }

  async open() {
    await new Promise((resolve, reject) => {
      this.socket.onopen = resolve;
      this.socket.onerror = reject;
    });
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++this.nextId;
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result.exceptionDetails) {
      throw new Error(
        result.exceptionDetails.text
        + ' '
        + (result.exceptionDetails.exception?.description || ''),
      );
    }
    return result.result?.value;
  }

  async waitFor(expression, timeout = 8000, label = expression) {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      try {
        if (await this.evaluate(`Boolean(${expression})`)) return;
      } catch {
        // page may still be loading
      }
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
    throw new Error(`等待超时：${label}`);
  }

  async navigate(url) {
    await this.send('Page.navigate', { url });
    await this.waitFor('document.readyState === "complete"', 10000, `页面加载 ${url}`);
  }

  async screenshot(filePath, { fullPage = false } = {}) {
    const params = { format: 'png', fromSurface: true };
    if (fullPage) {
      const metrics = await this.send('Page.getLayoutMetrics');
      const content = metrics.cssContentSize;
      params.clip = {
        x: 0,
        y: 0,
        width: content.width,
        height: content.height,
        scale: 1,
      };
      params.captureBeyondViewport = true;
    }
    const result = await this.send('Page.captureScreenshot', params);
    await fsp.writeFile(filePath, Buffer.from(result.data, 'base64'));
  }

  close() {
    try {
      this.socket.close();
    } catch {
      // ignore
    }
  }
}

async function main() {
  await fsp.mkdir(SHOTS_DIR, { recursive: true });
  const browser = findBrowser();
  const httpPort = await getFreePort();
  const debugPort = await getFreePort();
  const server = createStaticServer();
  server.listen(httpPort, '127.0.0.1');
  await once(server, 'listening');

  const userDataDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'tlk-ui-'));
  const chrome = spawn(browser, [
    '--headless=new',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userDataDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu',
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-sync',
    '--metrics-recording-only',
    '--mute-audio',
    '--window-size=1440,1200',
    'about:blank',
  ], { stdio: 'ignore' });

  let cdp = null;
  try {
    const target = await waitForDebugger(debugPort);
    cdp = new CDP(target.webSocketDebuggerUrl);
    await cdp.open();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 1200,
      deviceScaleFactor: 1,
      mobile: false,
    });

    const baseUrl = `http://127.0.0.1:${httpPort}`;

    // 1. 手动模式：先截一张干净的设置面板图
    await cdp.navigate(`${baseUrl}/?manual=1`);
    await cdp.waitFor(
      '!!document.getElementById("tlk-settings")',
      8000,
      '手动模式面板',
    );
    await new Promise((resolve) => setTimeout(resolve, 450));
    await cdp.screenshot(path.join(SHOTS_DIR, 'ui-desktop.png'));
    await cdp.evaluate(`document.querySelector('.tlk-tab[data-tlk-tab="beautify"]').click()`);
    await new Promise((resolve) => setTimeout(resolve, 150));
    await cdp.screenshot(path.join(SHOTS_DIR, 'ui-beautify.png'));
    await cdp.evaluate(`document.querySelector('.tlk-tab[data-tlk-tab="chat"]').click()`);

    // 2. 自动测试
    await cdp.navigate(`${baseUrl}/?autorun=1`);
    await cdp.waitFor('!!window.__UI_TEST_RESULT__', 20000, '页面内 UI 测试完成');
    const result = await cdp.evaluate('window.__UI_TEST_RESULT__');
    console.log(JSON.stringify(result, null, 2));
    if (!result?.ok) {
      throw new Error(`页面内 UI 测试失败：${result?.error || '未知错误'}`);
    }
    for (const stepName of result.steps) {
      console.log(`PASS  ${stepName}`);
    }

    // 3. 刷新后验证设置持久化与消息折叠功能移除
    await cdp.navigate(`${baseUrl}/?manual=1`);
    await cdp.waitFor('!!document.getElementById("tlk-settings")', 8000, '刷新后设置面板');
    const removed = await cdp.evaluate(`(() => {
      const saved = JSON.parse(localStorage.getItem('tlk_mock_extension_settings') || '{}');
      const chatSettings = saved['tavern-lite-kit']?.chat || {};
      return {
        foldSetting: 'fold' in chatSettings || 'folds' in chatSettings,
        foldElements: !!document.querySelector('.tlk-fold-open, .tlk-fold-bar'),
        foldToggle: !!document.querySelector('#tlk-fold-enabled'),
      };
    })()`);
    if (removed.foldSetting || removed.foldElements || removed.foldToggle) {
      throw new Error(`消息折叠功能未彻底移除：${JSON.stringify(removed)}`);
    }
    console.log('PASS  刷新后消息折叠功能与设置已移除');
    const collapsed = await cdp.evaluate(`(() => {
      const card = document.querySelector('[data-tlk-collapsible="beautify-custom-css"]');
      return {
        collapsed: card?.classList.contains('is-collapsed'),
        expanded: card?.querySelector('.tlk-card-toggle')?.getAttribute('aria-expanded'),
        bodyHidden: card?.querySelector('.tlk-card-body')?.hidden,
      };
    })()`);
    if (collapsed.collapsed || collapsed.expanded !== 'true' || collapsed.bodyHidden !== false) {
      throw new Error(`刷新后美化分区折叠状态未恢复：${JSON.stringify(collapsed)}`);
    }
    console.log('PASS  刷新后美化分区折叠状态持久化');
    const autoJump = await cdp.evaluate(`(() => ({
      enabled: document.querySelector('#tlk-auto-jump-enabled')?.checked === true,
      latestButton: !!document.querySelector('#qr--bar #tlk-scroll-latest'),
      toolbarLatest: !!document.querySelector('#tlk-chat-toolbar #tlk-scroll-latest'),
    }))()`);
    if (!autoJump.enabled || !autoJump.latestButton || autoJump.toolbarLatest) {
      throw new Error(`刷新后自动跳转未生效：${JSON.stringify(autoJump)}`);
    }
    console.log('PASS  刷新后自动跳转设置与最新按钮仍生效');
    const fontPersist = await cdp.evaluate(`(() => {
      const saved = JSON.parse(localStorage.getItem('tlk_mock_extension_settings') || '{}')['tavern-lite-kit']?.fonts || {};
      return {
        savedEnabled: saved.enabled === true,
        savedCurrent: typeof saved.currentId === 'string'
          && (saved.list || []).some((font) => font.id === saved.currentId),
        checkbox: document.querySelector('#tlk-font-enabled')?.checked === true,
        styleInjected: !!document.querySelector('#tlk-font-style'),
        currentItem: !!document.querySelector('.tlk-font-item.is-current'),
      };
    })()`);
    if (
      !fontPersist.savedEnabled
      || !fontPersist.savedCurrent
      || !fontPersist.checkbox
      || !fontPersist.styleInjected
      || !fontPersist.currentItem
    ) {
      throw new Error(`刷新后字体未保持启用：${JSON.stringify(fontPersist)}`);
    }
    console.log('PASS  刷新后字体启用状态与当前字体保持');
    await cdp.screenshot(path.join(SHOTS_DIR, 'ui-desktop-after-reload.png'));

    // 4. 旧版设置迁移：右侧滚动条并入隐藏滚动条，消息折叠设置清理
    await cdp.evaluate(`(() => {
      localStorage.setItem('tlk_mock_extension_settings', JSON.stringify({
        'tavern-lite-kit': {
          chat: {
            fold: { enabled: true, allowUser: true, allowAI: true },
            folds: { 'mock.png': { 'mock-chat': { 1: { title: '旧折叠', collapsed: true } } } },
          },
          beautify: { hideMainScrollbar: true, hideScrollbar: false },
        },
      }));
    })()`);
    await cdp.navigate(`${baseUrl}/?manual=1`);
    await cdp.waitFor('!!document.getElementById("tlk-settings")', 8000, '迁移后设置面板');
    const migration = await cdp.evaluate(`(() => {
      const saved = JSON.parse(localStorage.getItem('tlk_mock_extension_settings') || '{}')['tavern-lite-kit'] || {};
      return {
        hideMainScrollbar: 'hideMainScrollbar' in (saved.beautify || {}),
        hideScrollbar: saved.beautify?.hideScrollbar === true,
        mainHiddenClass: document.body.classList.contains('tlk-hide-scrollbar')
          && document.documentElement.classList.contains('tlk-hide-scrollbar'),
        foldSetting: 'fold' in (saved.chat || {}) || 'folds' in (saved.chat || {}),
        foldDom: !!document.querySelector('.tlk-fold-open, .tlk-fold-bar, #tlk-fold-enabled'),
      };
    })()`);
    if (
      migration.hideMainScrollbar
      || !migration.hideScrollbar
      || !migration.mainHiddenClass
      || migration.foldSetting
      || migration.foldDom
    ) {
      throw new Error(`旧版设置迁移失败：${JSON.stringify(migration)}`);
    }
    console.log('PASS  旧版设置自动迁移');

    // 5. 手机宽度检查
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
      screenWidth: 390,
      screenHeight: 844,
    });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await cdp.navigate(`${baseUrl}/?manual=1`);
    await cdp.waitFor('!!document.getElementById("tlk-settings")', 8000, '手机模式面板');
    const mobile = await cdp.evaluate(`(() => {
      const root = document.getElementById('tlk-settings');
      const rect = root?.getBoundingClientRect();
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        panelWidth: rect?.width || 0,
        panelLeft: rect?.left || 0,
        panelRight: rect?.right || 0,
        tabsOverflow: (() => {
          const tabs = root?.querySelector('.tlk-tabs');
          return tabs ? tabs.scrollWidth > tabs.clientWidth : null;
        })(),
      };
    })()`);
    console.log('mobile', JSON.stringify(mobile));
    if (mobile.scrollWidth > mobile.innerWidth + 1) {
      throw new Error(`手机宽度出现横向溢出：${JSON.stringify(mobile)}`);
    }
    if (mobile.panelLeft < -1 || mobile.panelRight > mobile.innerWidth + 1) {
      throw new Error(`手机宽度设置面板超出视口：${JSON.stringify(mobile)}`);
    }
    await cdp.screenshot(path.join(SHOTS_DIR, 'ui-mobile.png'));

    if (cdp.errors.length > 0) {
      throw new Error(`页面出现 console/exception 错误：\n${cdp.errors.join('\n')}`);
    }
    if (cdp.warnings.length > 0) {
      console.log(`页面警告（${cdp.warnings.length} 条）：`);
      for (const warning of cdp.warnings) console.log('  ', warning);
    }
    console.log('UI smoke test passed.');
  } finally {
    cdp?.close();
    chrome.kill();
    await Promise.race([
      once(chrome, 'exit').catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ]);
    await new Promise((resolve) => server.close(resolve));
    try {
      await fsp.rm(userDataDir, { recursive: true, force: true });
    } catch {
      // Chrome may still hold a lock; the temp directory is disposable.
    }
  }
}

main().catch((error) => {
  console.error(error?.stack || error);
  process.exitCode = 1;
});
