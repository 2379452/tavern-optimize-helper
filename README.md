# 优化助手（tavern-optimize-helper）

一个面向 SillyTavern / TauriTavern 的轻量扩展，提供聊天自动跳转、搜索与楼层管理、美化开关、字体管理与自定义 CSS。

GitHub 仓库：<https://github.com/2379452/tavern-optimize-helper>

- 聊天工具：自动跳转（初次加载停在最后一条消息顶部，切换聊天或发送消息后跳到最新，快捷回复栏含「最新」按钮）、聊天搜索与楼层跳转、楼层隐藏状态面板
- 字体：独立的「字体」页，左侧添加字体（粘贴 `@import` / `@font-face` CSS 或字体直链）、右侧字体库，两个面板左右并排
- 美化：全宽文字、隐藏名字/复制按钮/滚动条（含界面右侧主滚动条）、聊天字体独立缩放、阅读布局内的世界书按钮竖排、自定义 CSS

![桌面界面](tests/shots/ui-desktop.png)

![美化界面](tests/shots/ui-beautify.png)

## 安装

通过 SillyTavern 扩展管理器安装：在「扩展 → 安装扩展」里填：

```text
https://github.com/2379452/tavern-optimize-helper
```

也可以手动安装。把整个扩展文件夹（仓库名 `tavern-optimize-helper`）放到：

- TauriTavern：`TauriTavern/data/default-user/extensions/tavern-optimize-helper/`
- 标准 SillyTavern：`data/<用户名>/extensions/third-party/tavern-optimize-helper/`

刷新页面，在扩展设置里找到「优化助手」。

发布包（包含运行时文件和 tests 测试目录）放在 `dist/tavern-optimize-helper-1.3.3.zip`（本地打包，不随 Git 提交）。

> 如果同时启用其他与本扩展功能重叠的扩展（例如同样会注入消息按钮、字体或全局样式的扩展），可能出现重复按钮或样式覆盖，建议只保留一套。

## 功能说明

### 聊天

| 功能 | 说明 |
| --- | --- |
| 自动跳转 | 页面初次加载时停在最后一条消息顶部；切换聊天、发送用户消息后自动滚动到最新楼层；快捷回复栏的「最新」按钮可随时回到底部。可在设置里关闭。 |
| 搜索与跳转 | 输入框上方出现工具条，搜索当前聊天内容，点击结果跳转；也可以输入楼层号（从 0 开始）跳转。 |
| 楼层隐藏 | 工具条上的「楼层」按钮打开状态面板，按 `is_system` 把聊天分成连续段；点击某段会把 `/hide x-x` 或 `/unhide x-x` 填进输入框，**不会自动发送**。 |

细节：

- 搜索走 `context.chat` 而不是屏幕上的 DOM，所以未滚动到的消息也能搜到；结果较多时最多显示 60 条，但会显示总匹配数。
- 自动跳转由酒馆助手全局脚本「自动跳转」整合而来，并把初次加载位置改为最后一条消息顶部；如果酒馆助手里仍保留着原脚本，建议停用，避免出现重复的「滚动至最新」按钮。自动跳转开关和状态保存在 `chat.autoJump`。
- 隐藏面板会给小白X「剧情总结」自动隐藏的楼层加「自动 N」徽标（`message.xb_summary_hidden`）。这些楼层手动 `/unhide` 后，小白X仍可能按它的范围再次隐藏。

> v1.1.0 起已移除「消息折叠」功能；升级时会自动清理旧版留下的 `chat.fold` / `chat.folds` 设置与折叠记录。

### 字体（独立「字体」页）

- 字体已从「美化」页分离为独立的「字体」标签页，页内「添加字体」和「字体库」左右并列（手机宽度下自动上下排列）。
- 支持整段 CSS 里的多个 `@font-face` 块（如 regular + bold）。
- 只有 `@import`、没有 `font-family` 时，需要在「字体名称」里填写 CSS family。
- 直接粘贴 http(s) 字体链接时，也必须在「字体名称」里填写 CSS family。
- 应用后写入独立 `<style id="tlk-font-style">`，并排除 Font Awesome / Material Symbols 图标字体。
- 字体库支持添加、应用/停用、删除、清空；不提供标签、搜索、分页、导入导出。
- 添加字体，或点击字体条目的「应用」按钮，会自动打开字体功能的「启用」开关并立即生效。
- 字体启用状态与当前字体会跟随设置保存，刷新或重新启动后自动恢复。

### 美化

- 美化页的「阅读布局」「自定义 CSS」直接展开显示，不再提供分区折叠。
- 「阅读布局」包含三组设置：全宽阅读、显示细节、聊天字体；世界书按钮竖排放在「显示细节」中。
- 全宽文字模式：宽度滑块（可手动输入 0–100）、隐藏头像、隐藏名字栏、显示不可见消息提示。
- 显示细节：隐藏消息名字文本、隐藏代码块复制按钮、隐藏滚动条。
- 「隐藏滚动条」同时隐藏消息区、抽屉等内部滚动条和界面最右侧的主滚动条（`html` / `body` / `#sheld` / `#chat`），页面仍可正常滚动。旧版的「移除界面右侧滚动条」开关已并入这里，升级时自动迁移。
- 世界书按钮竖排：位于「阅读布局 → 显示细节」中，把世界书条目右侧的移动 / 复制 / 删除按钮收成竖排按钮组，给条目标题和字段留出更多横向空间；条目重新渲染后会自动重新包裹。
- 聊天字体独立缩放：比例可手动输入 0.50–2.50。
- 宽度和聊天字体比例都是滑块 + 数字框双向同步：数字框输入后失焦或按回车生效；超界自动夹到边界，空值恢复当前值。
- 自定义 CSS：保存后注入独立 `<style id="tlk-custom-css">`，可随时关闭或清空。
- 快捷回复栏的悬停显示已经放到「按钮排版台」（`button-layout`）扩展中，本扩展不再提供。

## 数据与备份

- 全部设置都在 `extension_settings['tavern-lite-kit']`，跟随酒馆自己的设置备份。
- 字体列表、自动跳转、美化开关都在这个对象里；没有服务端文件。
- 从旧版升级时会自动把 `hideMainScrollbar` 合并到 `hideScrollbar`，并清理已移除的消息折叠设置。

## 测试

```bash
node --test --test-isolation=none tests/pure.test.mjs
node tests/ui-smoke.mjs
```

- `tests/pure.test.mjs`：17 个纯逻辑测试，覆盖字体解析、搜索、楼层分段、设置合并与旧设置迁移等。
- `tests/mock/`：一个不读写真实酒馆数据的模拟酒馆页面。
- `tests/ui-smoke.mjs`：用本机 Chrome/Edge 无头模式跑 UI 冒烟测试并截图到 `tests/shots/`，覆盖面板、自动跳转与初次加载位置、快捷回复栏最新按钮、搜索跳转、字体自动启用与字体管理、美化（含宽度/比例手动输入、合并后的隐藏滚动条）、阅读布局中的世界书按钮竖排、楼层隐藏面板、刷新后持久化、旧设置迁移、手机宽度溢出。

如果当前 Windows 会话启用了 DSH 沙箱，启动无头 Chrome 需要切到完全访问权限；或者在普通浏览器里打开 `tests/mock/index.html`（需要静态服务器把 `/scripts/extensions/third-party/tavern-optimize-helper/` 映射到本目录）。

## 文件

```text
tavern-optimize-helper/
├── manifest.json       酒馆扩展清单
├── index.js            入口：初始化模块、挂载设置面板
├── host.js             酒馆 API 路径集中在这里
├── style.css           面板样式 + tlk- 全局效果
├── src/
│   ├── pure.js         无依赖纯逻辑（字体解析、搜索、楼层分段、设置迁移）
│   ├── state.js        扩展设置读写
│   ├── panel.js        内联设置面板 HTML
│   ├── chat-tools.js   自动跳转 / 搜索跳转 / 楼层隐藏
│   ├── fonts.js        字体管理（独立“字体”页）
│   └── beautify.js     美化开关与自定义 CSS
├── tests/              纯逻辑测试 + 模拟页面 + UI 冒烟测试
└── package.json        测试脚本
```
