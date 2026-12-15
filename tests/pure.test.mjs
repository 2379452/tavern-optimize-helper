import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildFontApplicationCss,
  buildHideSegments,
  buildSearchResults,
  formatHideSegment,
  hashString,
  mergeDefaults,
  messageFingerprint,
  messageToPlainText,
  parseFontInput,
  reconcileFoldsWithChat,
  createDefaultSettings,
} from '../src/pure.js';

test('mergeDefaults 补全嵌套字段并保留已有值', () => {
  const defaults = createDefaultSettings();
  const saved = {
    chat: {
      fold: { enabled: false },
      extraField: 123,
    },
    fonts: { list: [{ id: 'x' }] },
  };
  const merged = mergeDefaults(saved, defaults);

  assert.equal(merged.chat.fold.enabled, false);
  assert.equal(merged.chat.fold.allowUser, true);
  assert.equal(merged.chat.extraField, 123);
  assert.deepEqual(merged.fonts.list, [{ id: 'x' }]);
  assert.equal(merged.fonts.enabled, true);
  assert.equal(merged.beautify.chatFontScale, 1);
  assert.equal(merged.beautify.hideMainScrollbar, false);
  assert.equal(merged.beautify.wiButtonVertical, false);
});

test('mergeDefaults 会修复错误的字段类型', () => {
  const defaults = createDefaultSettings();
  const merged = mergeDefaults({ chat: { fold: { enabled: 'yes' } } }, defaults);
  assert.equal(merged.chat.fold.enabled, true);
  assert.equal(merged.chat.fold.allowUser, true);
});

test('parseFontInput 支持带 font-family 的 @import', () => {
  const result = parseFontInput(
    '@import url("https://fontsapi.zeoseven.com/256/main/result.css");\nbody { font-family: "Huiwen-mincho"; }',
  );
  assert.equal(result.ok, true);
  assert.equal(result.font.type, 'import');
  assert.equal(result.font.family, 'Huiwen-mincho');
  assert.equal(result.font.name, 'Huiwen-mincho');
  assert.match(result.font.css, /@import url/);
});

test('parseFontInput 支持只有 @import、由名称补 font-family', () => {
  const result = parseFontInput(
    '@import url("https://fontsapi.zeoseven.com/256/main/result.css");',
    '我的字体',
  );
  assert.equal(result.ok, true);
  assert.equal(result.font.family, '我的字体');
});

test('parseFontInput 支持 @font-face，多个字重会合并保留', () => {
  const css = `
    @font-face { font-family: "MyFont"; src: url("a.woff2") format("woff2"); }
    @font-face { font-family: "MyFont"; font-weight: 700; src: url("b.woff2") format("woff2"); }
  `;
  const result = parseFontInput(css, '自定义名');
  assert.equal(result.ok, true);
  assert.equal(result.font.type, 'fontface');
  assert.equal(result.font.family, 'MyFont');
  assert.equal(result.font.name, '自定义名');
  assert.equal(result.font.css, css.trim());
});

test('parseFontInput 会为缺少 font-family 的 @font-face 注入用户填写的 family', () => {
  const css = '@font-face { src: url("a.woff2") format("woff2"); }';
  const result = parseFontInput(css, 'MyFont');
  assert.equal(result.ok, true);
  assert.equal(result.font.family, 'MyFont');
  assert.match(result.font.css, /font-family: "MyFont"/);
});

test('parseFontInput 支持字体直链但必须提供名称', () => {
  assert.equal(parseFontInput('https://example.com/font.woff2').ok, false);
  const result = parseFontInput('https://example.com/font.woff2', 'MyFont');
  assert.equal(result.ok, true);
  assert.equal(result.font.css, '@import url("https://example.com/font.woff2");');
});

test('parseFontInput 拒绝无法识别的 CSS', () => {
  const result = parseFontInput('body { color: red; }');
  assert.equal(result.ok, false);
  assert.match(result.error, /@import|@font-face/);
});

test('buildFontApplicationCss 会带上原文 CSS 与全局选择器', () => {
  const css = buildFontApplicationCss({
    family: 'My "Font"',
    css: '@font-face { font-family: "My \\"Font\\""; src: url(a.woff2); }',
  });
  assert.match(css, /@font-face/);
  assert.match(css, /font-family: "My \\"Font\\"", sans-serif !important;/);
  assert.match(css, /\*:not\(i\):not\(\[class\*="fa-"\]\)/);
});

test('messageToPlainText 去掉 HTML 标签并归并空白', () => {
  const text = messageToPlainText('<p>你好<br>世界</p><div>  &amp; 再见 </div>');
  assert.equal(text, '你好 世界 & 再见');
});

test('buildSearchResults 搜索纯文本、过滤角色并保留匹配位置', () => {
  const chat = [
    { mes: '<p>Hello <b>WORLD</b></p>', is_user: true },
    { mes: '你好，世界。今天天气不错。', is_user: false },
    { mes: 'world again', is_user: false },
    { mes: 'hidden world', is_user: false, is_system: true },
  ];

  const userOnly = buildSearchResults(chat, 'world', { searchUser: true, searchAI: false });
  assert.equal(userOnly.total, 1);
  assert.equal(userOnly.results[0].index, 0);
  assert.equal(userOnly.results[0].isUser, true);

  const all = buildSearchResults(chat, 'WORLD', { searchUser: true, searchAI: true });
  assert.equal(all.total, 3);
  assert.equal(all.results.length, 3);
  assert.equal(all.results[1].index, 2);
  assert.equal(all.results[1].isUser, false);
  assert.equal(all.results[2].isSystem, true);

  const snippet = all.results[2].snippet;
  assert.equal(
    snippet.slice(all.results[2].matchStart, all.results[2].matchStart + all.results[2].matchLength),
    'world',
  );
});

test('buildSearchResults 限制显示数量但保留总数', () => {
  const chat = Array.from({ length: 10 }, (_, index) => ({ mes: `match ${index}`, is_user: false }));
  const result = buildSearchResults(chat, 'match', { limit: 3 });
  assert.equal(result.total, 10);
  assert.equal(result.results.length, 3);
  assert.deepEqual(result.results.map((item) => item.index), [0, 1, 2]);
});

test('buildSearchResults 对空 query 返回空结果', () => {
  assert.deepEqual(buildSearchResults([{ mes: 'x' }], '   '), {
    query: '',
    total: 0,
    results: [],
  });
});

test('buildHideSegments 按 is_system 分段', () => {
  const chat = [
    { is_system: false },
    { is_system: false },
    { is_system: true },
    { is_system: true },
    { is_system: false },
  ];
  assert.deepEqual(buildHideSegments(chat), [
    { start: 0, end: 1, hidden: false, autoHiddenCount: 0 },
    { start: 2, end: 3, hidden: true, autoHiddenCount: 0 },
    { start: 4, end: 4, hidden: false, autoHiddenCount: 0 },
  ]);
  assert.deepEqual(buildHideSegments([]), []);
});

test('buildHideSegments 统计小白X 剧情总结自动隐藏的楼层', () => {
  const segments = buildHideSegments([
    { is_system: true, xb_summary_hidden: true },
    { is_system: true },
    { is_system: false },
  ]);
  assert.deepEqual(segments, [
    { start: 0, end: 1, hidden: true, autoHiddenCount: 1 },
    { start: 2, end: 2, hidden: false, autoHiddenCount: 0 },
  ]);
});

test('formatHideSegment 生成 /hide 与 /unhide 指令', () => {
  assert.equal(formatHideSegment({ start: 2, end: 5, hidden: false }).command, '/hide 2-5');
  assert.equal(formatHideSegment({ start: 3, end: 3, hidden: true }).command, '/unhide 3');
});

test('messageFingerprint 对相同消息稳定，内容或身份变化会改变', () => {
  const a = { mes: 'hello', is_user: false, send_date: '2026-01-01 10:00' };
  const b = { ...a };
  assert.equal(messageFingerprint(a), messageFingerprint(b));
  assert.notEqual(messageFingerprint(a), messageFingerprint({ ...a, mes: 'hello!' }));
  assert.notEqual(messageFingerprint(a), messageFingerprint({ ...a, is_user: true }));
  assert.notEqual(messageFingerprint(a), messageFingerprint({ ...a, send_date: '2026-01-01 10:01' }));
});

test('reconcileFoldsWithChat 在前面的消息被删除后把折叠记录移到新楼层号', () => {
  const a = { mes: 'A', is_user: false, send_date: 't1' };
  const b = { mes: 'B', is_user: true, send_date: 't2' };
  const c = { mes: 'C', is_user: false, send_date: 't3' };
  const folds = {
    1: { title: 'B', collapsed: true, fingerprint: messageFingerprint(b) },
    2: { title: 'C', collapsed: false, fingerprint: messageFingerprint(c) },
  };

  const result = reconcileFoldsWithChat(folds, [b, c]);
  assert.equal(result.changed, true);
  assert.equal(result.folds[0].title, 'B');
  assert.equal(result.folds[1].title, 'C');
  assert.equal(result.folds[0].collapsed, true);
  assert.equal(result.folds[1].collapsed, false);
});

test('reconcileFoldsWithChat 丢弃消息已被删除的折叠记录', () => {
  const a = { mes: 'A', is_user: false, send_date: 't1' };
  const b = { mes: 'B', is_user: true, send_date: 't2' };
  const folds = {
    0: { title: 'A', collapsed: true, fingerprint: messageFingerprint(a) },
    1: { title: 'B', collapsed: true, fingerprint: messageFingerprint(b) },
  };

  const result = reconcileFoldsWithChat(folds, [b]);
  assert.equal(result.changed, true);
  assert.deepEqual(Object.keys(result.folds), ['0']);
  assert.equal(result.folds[0].title, 'B');
});

test('reconcileFoldsWithChat 兼容没有指纹的旧记录', () => {
  const chat = [{ mes: 'A' }, { mes: 'B' }];
  const same = reconcileFoldsWithChat(
    { 1: { title: 'B', collapsed: true } },
    chat,
  );
  assert.equal(same.changed, false);
  assert.equal(same.folds[1].title, 'B');

  const dropped = reconcileFoldsWithChat(
    { 5: { title: 'old', collapsed: true } },
    chat,
  );
  assert.equal(dropped.changed, true);
  assert.deepEqual(dropped.folds, {});
});

test('hashString 返回稳定结果', () => {
  assert.equal(hashString('abc'), hashString('abc'));
  assert.notEqual(hashString('abc'), hashString('abd'));
  assert.equal(hashString(''), '45h');
});
