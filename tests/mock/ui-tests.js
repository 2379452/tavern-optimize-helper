const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function waitFor(condition, timeout = 5000, label = '条件') {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    try {
      if (condition()) return;
    } catch {
      // keep polling while the DOM is still changing
    }
    await sleep(40);
  }
  throw new Error(`等待超时：${label}`);
}

function readSavedSettings() {
  const raw = localStorage.getItem('tlk_mock_extension_settings');
  return raw ? JSON.parse(raw) : {};
}

const steps = [];

async function step(name, fn) {
  await fn();
  steps.push(name);
}

function lastMessageAtTop(chatEl) {
  const messages = [...chatEl.querySelectorAll('.mes[mesid]')];
  const last = messages[messages.length - 1];
  if (!last) return false;
  return Math.abs(last.getBoundingClientRect().top - chatEl.getBoundingClientRect().top) <= 2;
}

async function runTests() {
  await waitFor(
    () => !!document.getElementById('tlk-settings') && !!document.querySelector('#tlk-chat-toolbar'),
    8000,
    '设置面板和聊天工具条出现',
  );
  await sleep(450);
  await step('初始面板与工具条', async () => {
    const tabs = [...document.querySelectorAll('.tlk-tab')].map((tab) => tab.dataset.tlkTab);
    assert(tabs.join(',') === 'chat,beautify,fonts', `标签页异常：${tabs.join(',')}`);
    assert(document.querySelector('.tlk-pane.tlk-active')?.dataset.tlkPane === 'chat', '默认应显示聊天页');
    assert(document.querySelector('#tlk-chat-count')?.textContent === '共 8 条', '消息计数不正确');
    assert(!document.querySelector('#tlk-fold-enabled'), '消息折叠设置应已移除');
    assert(!document.querySelector('.tlk-fold-open, .tlk-fold-bar'), '不应再注入消息折叠按钮或折叠栏');
    assert(
      document.querySelectorAll('.tlk-pane[data-tlk-pane="chat"] .tlk-card').length === 3,
      '聊天页应有搜索与跳转、楼层隐藏、自动跳转三个分区',
    );
    assert(document.querySelector('#tlk-auto-jump-enabled')?.checked === true, '自动跳转默认应启用');
    assert(document.querySelector('#tlk-font-enabled')?.checked === true, '字体默认应启用');
    const toolbar = document.querySelector('#tlk-chat-toolbar');
    assert(toolbar?.parentElement?.id === 'form_sheld', '工具条应放在 #form_sheld 中');
    assert(!document.querySelector('#qr--bar #tlk-chat-toolbar'), '工具条不应进入 #qr--bar');
    assert(document.querySelector('#qr--bar #tlk-scroll-latest'), '最新按钮应在快捷回复栏中');
    assert(
      !document.querySelector('#tlk-chat-toolbar #tlk-scroll-latest'),
      '最新按钮不应留在聊天工具条中',
    );
    assert(document.querySelector('.tlk-tab[data-tlk-tab="chat"]')?.classList.contains('tlk-active'), '聊天标签未激活');

    const chatEl = document.querySelector('#chat');
    assert(chatEl.scrollHeight > chatEl.clientHeight, '模拟聊天区应可滚动，才能验证初次加载位置');
    assert(
      lastMessageAtTop(chatEl),
      '初次加载应停在最后一条消息顶部',
    );
  });

  await step('切换标签页与美化分区折叠', async () => {
    document.querySelector('.tlk-tab[data-tlk-tab="beautify"]').click();
    assert(document.querySelector('.tlk-pane.tlk-active')?.dataset.tlkPane === 'beautify', '美化页未激活');

    const cards = [...document.querySelectorAll('.tlk-pane[data-tlk-pane="beautify"] .tlk-card')];
    assert(cards.length === 2, `美化分区数量应为 2，实际 ${cards.length}`);
    assert(cards.every((card) => !!card.dataset.tlkCollapsible), '美化各分区都应可折叠');
    assert(
      cards.map((card) => card.dataset.tlkCollapsible).join(',') ===
        'beautify-reading,beautify-custom-css',
      '美化分区顺序异常',
    );

    const readingCard = cards[0];
    const readingToggle = readingCard.querySelector('.tlk-card-toggle');
    const readingBody = readingCard.querySelector('.tlk-card-body');
    assert(
      !readingCard.classList.contains('is-collapsed')
        && readingBody.hidden === false
        && readingToggle.getAttribute('aria-expanded') === 'true',
      '阅读布局默认应展开',
    );
    assert(readingCard.querySelector('#tlk-wi-button-vertical'), '世界书按钮竖排应在阅读布局中');
    assert(
      readingCard.querySelector('#tlk-wi-button-vertical')?.closest('.tlk-subsection')
        ?.querySelector('.tlk-subhead')?.textContent === '显示细节',
      '世界书按钮竖排应与显示细节放在一起',
    );
    assert(
      ![...readingCard.querySelectorAll('.tlk-subhead')].some((head) => head.textContent.includes('世界书')),
      '世界书按钮竖排不应作为单独条目',
    );
    assert(!readingCard.textContent.includes('建议'), '阅读布局不应保留建议提示');
    assert(!document.querySelector('.tlk-pane[data-tlk-pane="beautify"] #tlk-font-name'), '字体不应留在美化页');
    assert(!document.querySelector('#tlk-hide-main-scrollbar'), '右侧滚动条独立开关应已移除');

    readingToggle.click();
    assert(readingCard.classList.contains('is-collapsed') && readingBody.hidden === true, '阅读布局未收起');
    assert(readingToggle.getAttribute('aria-expanded') === 'false', '阅读布局 aria-expanded 未更新');
    assert(
      readSavedSettings()['tavern-lite-kit']?.ui?.collapsedSections?.['beautify-reading'] === true,
      '阅读布局收起状态未保存',
    );
    readingToggle.click();
    assert(readingBody.hidden === false, '阅读布局重新展开失败');

    const cssCard = cards[1];
    const cssToggle = cssCard.querySelector('.tlk-card-toggle');
    assert(cssCard.classList.contains('is-collapsed'), '自定义 CSS 默认应处于折叠状态');
    cssToggle.click();
    assert(cssCard.querySelector('.tlk-card-body').hidden === false, '自定义 CSS 未展开');

    document.querySelector('.tlk-tab[data-tlk-tab="fonts"]').click();
    assert(document.querySelector('.tlk-pane.tlk-active')?.dataset.tlkPane === 'fonts', '字体页未激活');
    const fontPane = document.querySelector('.tlk-pane[data-tlk-pane="fonts"]');
    assert(fontPane.querySelector('#tlk-font-name') && fontPane.querySelector('#tlk-font-list'), '字体页缺少添加或字体库面板');
    const addCard = fontPane.querySelector('.tlk-font-add-card');
    const libraryCard = fontPane.querySelector('.tlk-font-library-card');
    assert(addCard && libraryCard, '应有添加字体与字体库两个面板');
    const addRect = addCard.getBoundingClientRect();
    const libRect = libraryCard.getBoundingClientRect();
    assert(
      Math.abs(addRect.top - libRect.top) <= 2 && libRect.left >= addRect.right - 1,
      '添加字体与字体库应左右并排',
    );

    document.querySelector('.tlk-tab[data-tlk-tab="chat"]').click();
  });

  await step('自动跳转与最新按钮', async () => {
    const eventApi = await import('/script.js');
    const chatEl = document.querySelector('#chat');
    const autoJump = document.querySelector('#tlk-auto-jump-enabled');
    const atBottom = () => chatEl.scrollHeight - chatEl.clientHeight - chatEl.scrollTop <= 2;

    assert(autoJump?.checked === true, '自动跳转默认应启用');
    assert(document.querySelector('#qr--bar #tlk-scroll-latest'), '快捷回复栏应有最新按钮');

    document.querySelector('#qr--bar #tlk-scroll-latest').remove();
    await waitFor(
      () => !!document.querySelector('#qr--bar #tlk-scroll-latest'),
      2000,
      '快捷回复栏重绘后恢复最新按钮',
    );

    chatEl.style.maxHeight = '120px';
    chatEl.scrollTop = 0;
    assert(chatEl.scrollHeight > chatEl.clientHeight, '测试前聊天区应可滚动');
    document.querySelector('#qr--bar #tlk-scroll-latest').click();
    assert(atBottom(), '点击最新按钮后应滚动到底部');

    chatEl.scrollTop = 0;
    eventApi.eventSource.emit(eventApi.event_types.USER_MESSAGE_RENDERED, 0);
    await waitFor(atBottom, 1500, '用户消息渲染后自动滚动到底部');

    chatEl.scrollTop = 0;
    eventApi.eventSource.emit(eventApi.event_types.CHAT_CHANGED);
    await waitFor(
      () => lastMessageAtTop(chatEl),
      2000,
      '首次交互前的加载期聊天事件停在最后一条消息顶部',
    );

    chatEl.scrollTop = 0;
    document.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    eventApi.eventSource.emit(eventApi.event_types.CHAT_CHANGED);
    await waitFor(atBottom, 2000, '切换聊天后自动滚动到底部');

    autoJump.click();
    assert(autoJump.checked === false, '自动跳转开关未关闭');
    assert(!document.querySelector('#qr--bar #tlk-scroll-latest'), '关闭自动跳转后最新按钮应隐藏');
    assert(
      readSavedSettings()['tavern-lite-kit']?.chat?.autoJump?.enabled === false,
      '关闭自动跳转未保存',
    );
    chatEl.scrollTop = 0;
    eventApi.eventSource.emit(eventApi.event_types.USER_MESSAGE_RENDERED, 0);
    await sleep(220);
    assert(chatEl.scrollTop === 0, '关闭自动跳转后不应自动滚动');

    autoJump.click();
    assert(autoJump.checked === true, '自动跳转开关未重新打开');
    await waitFor(
      () => !!document.querySelector('#qr--bar #tlk-scroll-latest'),
      2000,
      '重新启用后出现最新按钮',
    );
    assert(
      readSavedSettings()['tavern-lite-kit']?.chat?.autoJump?.enabled === true,
      '重新启用自动跳转未保存',
    );
    chatEl.style.maxHeight = '';
  });

  await step('聊天搜索与跳转', async () => {
    const search = document.querySelector('#tlk-chat-search');
    search.value = 'world';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await waitFor(() => document.querySelectorAll('.tlk-search-result').length === 2, 3000, '搜索结果显示 2 条');
    const results = [...document.querySelectorAll('.tlk-search-result')];
    assert(results[0].dataset.index === '0', '第一条搜索结果楼层号应为 0');
    assert(results[1].dataset.index === '3', '第二条搜索结果楼层号应为 3');
    assert(results[0].querySelector('mark')?.textContent.toLowerCase() === 'world', '搜索关键词未高亮');
    results[0].click();
    await sleep(80);
    assert(document.querySelector('#tlk-chat-search-results').hidden === true, '点击结果后下拉应关闭');
    assert(document.querySelector('.mes[mesid="0"]').classList.contains('tlk-jump-flash'), '点击结果后应定位并高亮消息');

    const jump = document.querySelector('#tlk-chat-jump');
    jump.value = '3';
    document.querySelector('#tlk-chat-jump-go').click();
    await sleep(80);
    assert(document.querySelector('.mes[mesid="3"]').classList.contains('tlk-jump-flash'), '跳转按钮应定位消息');
  });

  await step('字体添加、自动启用与应用、删除', async () => {
    document.querySelector('.tlk-tab[data-tlk-tab="fonts"]').click();
    const fontEnabled = document.querySelector('#tlk-font-enabled');
    const fontCss = document.querySelector('#tlk-font-css');
    assert(fontCss.rows === 3, '字体 CSS 输入框应为 3 行');
    assert(fontEnabled.checked === true, '字体默认应启用');
    fontEnabled.click();
    assert(fontEnabled.checked === false, '字体开关未关闭');
    await waitFor(() => !document.querySelector('#tlk-font-style'), 2000, '关闭字体后移除字体样式');

    document.querySelector('#tlk-font-name').value = 'TestFont';
    fontCss.value = '@font-face { font-family: "TestFont"; src: local("Arial"); }';
    document.querySelector('#tlk-font-add').click();
    await waitFor(() => !!document.querySelector('#tlk-font-style'), 3000, '字体样式标签注入');
    assert(fontEnabled.checked === true, '添加字体会自动启用字体功能');
    assert(
      document.querySelector('#tlk-font-style').textContent.includes('TestFont'),
      '字体样式里没有 TestFont',
    );
    assert(document.querySelector('#tlk-font-current-name').textContent === 'TestFont', '当前字体显示不正确');
    assert(document.querySelectorAll('.tlk-font-item').length === 1, '字体列表数量不正确');
    assert(document.querySelector('#tlk-font-css').value === '', '添加成功后 textarea 应清空');
    const savedFonts = readSavedSettings()['tavern-lite-kit']?.fonts;
    assert(savedFonts?.list?.length === 1, '字体列表未保存');
    assert(savedFonts?.list?.[0]?.family === 'TestFont', '字体 family 未保存');
    assert(savedFonts?.enabled === true, '添加字体后的启用状态未保存');

    fontEnabled.click();
    assert(fontEnabled.checked === false, '字体开关未再次关闭');
    await waitFor(() => !document.querySelector('#tlk-font-style'), 2000, '关闭字体后移除字体样式');
    assert(
      document.querySelector('#tlk-font-current-name').textContent === 'TestFont（未启用）',
      '关闭时当前字体应显示未启用',
    );
    assert(!document.querySelector('.tlk-font-item.is-current'), '关闭时字体项不应显示为已应用');
    document.querySelector('.tlk-font-apply').click();
    await waitFor(() => !!document.querySelector('#tlk-font-style'), 2000, '重新应用字体后注入样式');
    assert(fontEnabled.checked === true, '重新应用字体会自动启用字体功能');
    assert(document.querySelector('#tlk-font-current-name').textContent === 'TestFont', '重新应用后当前字体显示不正确');
    assert(document.querySelector('.tlk-font-item').classList.contains('is-current'), '重新应用后字体项未高亮');
    assert(
      readSavedSettings()['tavern-lite-kit']?.fonts?.enabled === true,
      '重新应用后的启用状态未保存',
    );

    document.querySelector('.tlk-font-delete').click();
    await waitFor(() => !document.querySelector('#tlk-font-style'), 2000, '删除字体后样式标签移除');
    assert(document.querySelectorAll('.tlk-font-item').length === 0, '删除后字体列表应为空');
    assert(document.querySelector('#tlk-font-current-name').textContent === '未选择', '删除后当前字体应为未选择');

    document.querySelector('#tlk-font-name').value = 'PersistFont';
    fontCss.value = '@font-face { font-family: "PersistFont"; src: local("Arial"); }';
    document.querySelector('#tlk-font-add').click();
    await waitFor(
      () => document.querySelector('#tlk-font-current-name')?.textContent === 'PersistFont'
        && !!document.querySelector('#tlk-font-style'),
      3000,
      '留下用于刷新验证的字体',
    );
  });

  await step('美化开关、手动数值与自定义 CSS', async () => {
    document.querySelector('.tlk-tab[data-tlk-tab="beautify"]').click();
    const fullwidth = document.querySelector('#tlk-fullwidth');
    const hideNames = document.querySelector('#tlk-hide-names');
    const cssEnabled = document.querySelector('#tlk-css-enabled');

    fullwidth.click();
    assert(document.body.classList.contains('tlk-fullwidth-mode'), '未开启全宽 class');
    assert(document.querySelector('#tlk-fullwidth-width-row').hidden === false, '全宽宽度条应显示');

    const width = document.querySelector('#tlk-fullwidth-width');
    width.value = '40';
    width.dispatchEvent(new Event('input', { bubbles: true }));
    assert(
      getComputedStyle(document.documentElement).getPropertyValue('--tlk-fullwidth-padding').trim() === '10%',
      '全宽 padding 变量不正确',
    );

    const widthNumber = document.querySelector('#tlk-fullwidth-width-value');
    assert(widthNumber?.type === 'number', '文字宽度应有手动输入框');
    assert(widthNumber.value === '40', '滑块变化后文字宽度输入框未同步');
    widthNumber.value = '37';
    widthNumber.dispatchEvent(new Event('change', { bubbles: true }));
    assert(
      getComputedStyle(document.documentElement).getPropertyValue('--tlk-fullwidth-padding').trim() === '9.25%',
      '手动输入文字宽度后 padding 不正确',
    );
    assert(width.value === '37', '手动输入文字宽度后滑块未同步');
    widthNumber.value = '120';
    widthNumber.dispatchEvent(new Event('change', { bubbles: true }));
    assert(
      getComputedStyle(document.documentElement).getPropertyValue('--tlk-fullwidth-padding').trim() === '25%',
      '文字宽度超上限时未正确限制',
    );
    assert(widthNumber.value === '100' && width.value === '100', '文字宽度超限后输入框/滑块未回填 100');
    assert(readSavedSettings()['tavern-lite-kit']?.beautify?.fullwidthWidth === 100, '手动输入的文字宽度未保存');

    hideNames.click();
    assert(document.body.classList.contains('tlk-hide-names'), '隐藏名字 class 未加上');

    const hideScrollbar = document.querySelector('#tlk-hide-scrollbar');
    assert(hideScrollbar, '未找到隐藏滚动条开关');
    assert(!document.querySelector('#tlk-hide-main-scrollbar'), '右侧滚动条独立开关应已移除');
    hideScrollbar.click();
    assert(document.body.classList.contains('tlk-hide-scrollbar'), '隐藏滚动条 class 未加到 body');
    assert(
      document.documentElement.classList.contains('tlk-hide-scrollbar'),
      '隐藏滚动条 class 未加到 html',
    );
    assert(
      getComputedStyle(document.documentElement).scrollbarWidth === 'none',
      '主滚动条未被 CSS 隐藏',
    );
    assert(
      getComputedStyle(document.querySelector('#chat')).scrollbarWidth === 'none',
      '聊天区右侧滚动条未被 CSS 隐藏',
    );
    assert(
      readSavedSettings()['tavern-lite-kit']?.beautify?.hideScrollbar === true,
      '隐藏滚动条设置未保存',
    );
    hideScrollbar.click();
    assert(!document.body.classList.contains('tlk-hide-scrollbar'), '隐藏滚动条 body class 未移除');
    assert(
      !document.documentElement.classList.contains('tlk-hide-scrollbar'),
      '隐藏滚动条 html class 未移除',
    );

    const fontIndependent = document.querySelector('#tlk-chat-font-enabled');
    const scaleRange = document.querySelector('#tlk-chat-font-scale');
    const scaleNumber = document.querySelector('#tlk-chat-font-scale-value');
    assert(scaleNumber?.type === 'number', '聊天字体比例应有手动输入框');
    fontIndependent.click();
    assert(document.querySelector('#tlk-chat-font-row').hidden === false, '开启字体独立缩放后比例条应显示');

    scaleRange.value = '1.2';
    scaleRange.dispatchEvent(new Event('input', { bubbles: true }));
    assert(
      getComputedStyle(document.documentElement).getPropertyValue('--tlk-chat-font-scale').trim() === '1.2',
      '拖动比例滑块后 CSS 变量不正确',
    );
    assert(scaleNumber.value === '1.20', '拖动比例滑块后数值框未同步');

    scaleNumber.value = '1.35';
    scaleNumber.dispatchEvent(new Event('change', { bubbles: true }));
    assert(
      getComputedStyle(document.documentElement).getPropertyValue('--tlk-chat-font-scale').trim() === '1.35',
      '手动输入字体比例后 CSS 变量不正确',
    );
    assert(scaleRange.value === '1.35', '手动输入字体比例后滑块未同步');
    assert(readSavedSettings()['tavern-lite-kit']?.beautify?.chatFontScale === 1.35, '手动输入的字体比例未保存');

    scaleNumber.value = '3';
    scaleNumber.dispatchEvent(new Event('change', { bubbles: true }));
    assert(scaleNumber.value === '2.50', '字体比例超上限时未正确限制');
    scaleNumber.value = '';
    scaleNumber.dispatchEvent(new Event('change', { bubbles: true }));
    assert(scaleNumber.value === '2.50', '清空字体比例后应恢复当前值');
    scaleNumber.value = '1';
    scaleNumber.dispatchEvent(new Event('change', { bubbles: true }));
    fontIndependent.click();

    document.querySelector('#tlk-css-text').value = '#chat { outline: 2px solid rgb(255, 0, 0); }';
    document.querySelector('#tlk-css-apply').click();
    await waitFor(() => !!document.querySelector('#tlk-custom-css'), 2000, '自定义 CSS 注入');
    assert(
      document.querySelector('#tlk-custom-css').textContent.includes('outline'),
      '自定义 CSS 内容不正确',
    );
    assert(cssEnabled.checked === true, '保存 CSS 后应自动勾选启用');

    cssEnabled.click();
    await waitFor(() => !document.querySelector('#tlk-custom-css'), 2000, '关闭自定义 CSS 后移除 style');

    hideNames.click();
    assert(!document.body.classList.contains('tlk-hide-names'), '隐藏名字 class 未移除');
    fullwidth.click();
    assert(!document.body.classList.contains('tlk-fullwidth-mode'), '全宽 class 未移除');
  });

  await step('世界书按钮竖排', async () => {
    const makeEntry = (title) => {
      const entry = document.createElement('div');
      entry.className = 'world_entry';
      entry.innerHTML = `
        <div class="inline-drawer">
          <div class="inline-drawer-header gap5px">
            <span class="wi-title">${title}</span>
            <i class="menu_button move_entry_button"></i>
            <i class="menu_button duplicate_entry_button"></i>
            <i class="menu_button delete_entry_button"></i>
          </div>
        </div>
      `;
      return entry;
    };

    const host = document.createElement('div');
    host.id = 'WorldInfo';
    host.append(makeEntry('条目 A'));
    document.body.append(host);

    const toggle = document.querySelector('#tlk-wi-button-vertical');
    assert(toggle, '未找到世界书按钮竖排开关');
    assert(
      toggle.closest('[data-tlk-collapsible="beautify-reading"]'),
      '世界书按钮竖排开关应位于阅读布局卡片中',
    );
    assert(
      document.querySelectorAll('.tlk-pane[data-tlk-pane="beautify"] .tlk-card').length === 2,
      '世界书按钮竖排不应再占用独立卡片',
    );
    toggle.click();
    assert(document.body.classList.contains('tlk-wi-button-vertical'), '世界书按钮竖排 class 未加上');
    assert(readSavedSettings()['tavern-lite-kit']?.beautify?.wiButtonVertical === true, '世界书按钮竖排设置未保存');

    let groups = host.querySelectorAll('.tlk-wi-btn-group');
    assert(groups.length === 1, `世界书按钮组数量不正确：${groups.length}`);
    assert(groups[0].parentElement?.classList.contains('inline-drawer-header'), '按钮组应放在条目头部内');
    assert(
      groups[0].children.length === 3
        && groups[0].children[0].classList.contains('move_entry_button')
        && groups[0].children[1].classList.contains('duplicate_entry_button')
        && groups[0].children[2].classList.contains('delete_entry_button'),
      '世界书按钮顺序或数量不正确',
    );
    const groupStyle = getComputedStyle(groups[0]);
    assert(groupStyle.display === 'flex' && groupStyle.flexDirection === 'column', '世界书按钮未竖排');

    const extra = makeEntry('条目 B');
    host.append(extra);
    await waitFor(() => !!extra.querySelector('.tlk-wi-btn-group'), 3000, '新增世界书条目自动竖排');
    assert(host.querySelectorAll('.tlk-wi-btn-group').length === 2, '新增条目未自动包裹');

    toggle.click();
    assert(!document.body.classList.contains('tlk-wi-button-vertical'), '世界书按钮竖排 class 未移除');
    assert(host.querySelectorAll('.tlk-wi-btn-group').length === 0, '关闭后按钮组未解除');
    assert(host.querySelectorAll('.move_entry_button, .duplicate_entry_button, .delete_entry_button').length === 6, '关闭后按钮丢失');
    assert(readSavedSettings()['tavern-lite-kit']?.beautify?.wiButtonVertical === false, '关闭世界书按钮竖排未保存');
    host.remove();
  });

  await step('楼层隐藏面板', async () => {
    document.querySelector('.tlk-tab[data-tlk-tab="chat"]').click();
    document.querySelector('#tlk-open-hide').click();
    await waitFor(() => !!document.querySelector('.tlk-modal'), 2000, '楼层隐藏弹窗出现');
    const segments = [...document.querySelectorAll('.tlk-hide-segment')];
    assert(segments.length === 3, `楼层段数量应为 3，实际 ${segments.length}`);
    assert(segments[1].classList.contains('is-hidden'), '第二段应为隐藏段');
    assert(document.querySelector('.tlk-hide-auto')?.textContent.includes('自动'), '自动隐藏徽标缺失');

    const textarea = document.querySelector('#send_textarea');
    textarea.value = '';
    segments[0].click();
    await sleep(30);
    assert(textarea.value === '/hide 0-1', `点击可见段后应填入 /hide 0-1，实际：${textarea.value}`);
    assert(!document.querySelector('.tlk-modal-overlay'), '点击段落后弹窗应关闭');

    document.querySelector('#tlk-open-hide').click();
    await waitFor(() => !!document.querySelector('.tlk-modal'), 2000, '重新打开楼层隐藏弹窗');
    document.querySelectorAll('.tlk-hide-segment')[1].click();
    await sleep(30);
    assert(textarea.value === '/unhide 2', `点击隐藏段后应填入 /unhide 2，实际：${textarea.value}`);
  });

  await step('删除楼层后工具条计数更新', async () => {
    const eventApi = await import('/script.js');
    const chat = window.__ST_CONTEXT__.chat;
    chat.splice(0, 1);

    const chatEl = document.querySelector('#chat');
    chatEl.querySelector('.mes[mesid="0"]').remove();
    [...chatEl.querySelectorAll('.mes')].forEach((element, index) => {
      element.setAttribute('mesid', String(index));
    });
    eventApi.eventSource.emit(eventApi.event_types.MESSAGE_DELETED, 0);

    await waitFor(
      () => document.querySelector('#tlk-chat-count')?.textContent === '共 7 条',
      3000,
      '删除后消息计数更新',
    );
    assert(!document.querySelector('.tlk-fold-bar, .tlk-fold-open'), '删除楼层后仍不应出现消息折叠元素');
  });

  await step('收尾：回到聊天页', async () => {
    document.querySelector('.tlk-tab[data-tlk-tab="chat"]').click();
    assert(
      document.querySelector('.tlk-pane.tlk-active')?.dataset.tlkPane === 'chat',
      '收尾时聊天页未激活',
    );
  });

  return {
    ok: true,
    steps,
    count: document.querySelector('#tlk-chat-count')?.textContent || '',
  };
}

function renderResult(result) {
  const output = document.getElementById('mock-test-output');
  if (output) {
    output.textContent = result.ok
      ? `PASS\n${result.steps.map((name, index) => `${index + 1}. ${name}`).join('\n')}`
      : `FAIL\n步骤：${steps.join(', ')}\n错误：${result.error}`;
  }
  window.__UI_TEST_RESULT__ = result;
}

let started = false;
async function start() {
  if (started) return;
  started = true;
  try {
    const result = await runTests();
    renderResult(result);
  } catch (error) {
    renderResult({ ok: false, error: String(error?.stack || error), steps: steps.slice() });
  }
}

window.__RUN_UI_TESTS__ = start;

if (!new URLSearchParams(location.search).has('manual')) {
  start();
}
