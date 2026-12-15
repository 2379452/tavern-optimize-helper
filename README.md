# 酒馆轻简工坊（tavern-lite-kit）

一个面向 SillyTavern / TauriTavern 的轻量扩展，提供聊天工具、美化开关、字体管理与自定义 CSS。

GitHub 仓库：<https://github.com/2379452/tavern-lite-kit>

- 聊天工具：消息折叠、聊天搜索与楼层跳转、楼层隐藏状态面板
- 美化：字体管理（粘贴 `@import` / `@font-face` CSS 或字体直链）、全宽文字、隐藏名字/复制按钮/内部滚动条、移除界面右侧滚动条、聊天字体独立缩放、世界书按钮竖排、自定义 CSS

![桌面界面](tests/shots/ui-desktop.png)

## 安装

通过 SillyTavern 扩展管理器安装：在「扩展 → 安装扩展」里填：

```text
https://github.com/2379452/tavern-lite-kit
```

也可以手动安装。把整个 `tavern-lite-kit` 文件夹放到：

- TauriTavern：`TauriTavern/data/default-user/extensions/tavern-lite-kit/`
- 标准 SillyTavern：`data/<用户名>/extensions/third-party/tavern-lite-kit/`

刷新页面，在扩展设置里找到「酒馆轻简工坊」。

发布包（包含运行时文件和 tests 测试目录）放在 `dist/tavern-lite-kit-1.0.0.zip`（本地打包，不随 Git 提交）。

> 如果同时启用其他与本扩展功能重叠的扩展（例如同样会注入消息按钮、字体或全局样式的扩展），可能出现重复按钮或样式覆盖，建议只保留一套。

## 功能说明

### 聊天

| 功能 | 说明 |
| --- | --- |
| 消息折叠 | 消息操作菜单（⋯）里多一个文件夹按钮。折叠后原消息隐藏，上方出现折叠栏；可以改标题、展开/收起、删除还原。可分别限制用户消息/AI 消息。 |
| 搜索与跳转 | 输入框上方出现工具条，搜索当前聊天内容，点击结果跳转；也可以输入楼层号（从 0 开始）跳转。 |
| 楼层隐藏 | 工具条上的「楼层」按钮打开状态面板，按 `is_system` 把聊天分成连续段；点击某段会把 `/hide x-x` 或 `/unhide x-x` 填进输入框，**不会自动发送**。 |

细节：

- 折叠记录按 `角色 avatar（群聊为 group:群组号）→ chatId → 楼层号` 保存在 `extension_settings['tavern-lite-kit'].chat.folds`。
- 每条折叠记录带消息指纹（发送时间 + 身份 + 正文哈希）。删除前面的楼层后会自动重排楼层号；被折叠的消息本身被删除时，对应记录丢弃。
- 搜索走 `context.chat` 而不是屏幕上的 DOM，所以折叠住的消息、未滚动到的消息也能搜到；结果较多时最多显示 60 条，但会显示总匹配数。
- 隐藏面板会给小白X「剧情总结」自动隐藏的楼层加「自动 N」徽标（`message.xb_summary_hidden`）。这些楼层手动 `/unhide` 后，小白X仍可能按它的范围再次隐藏。

### 字体（在「美化」页）

- 支持整段 CSS 里的多个 `@font-face` 块（如 regular + bold）。
- 只有 `@import`、没有 `font-family` 时，需要在「字体名称」里填写 CSS family。
- 直接粘贴 http(s) 字体链接时，也必须在「字体名称」里填写 CSS family。
- 应用后写入独立 `<style id="tlk-font-style">`，并排除 Font Awesome / Material Symbols 图标字体。
- 字体库支持添加、应用/停用、删除、清空；不提供标签、搜索、分页、导入导出。

### 美化

- 字体管理已合并在「美化」页顶部，不再单独占用标签页。
- 全宽文字模式：宽度滑块（可手动输入 0–100）、隐藏头像、隐藏名字栏、显示不可见消息提示。
- 其他：隐藏消息名字文本、隐藏代码块复制按钮、隐藏内部滚动条、移除界面右侧滚动条、聊天字体独立缩放（比例可手动输入 0.50–2.50）。
- 宽度和聊天字体比例都是滑块 + 数字框双向同步：数字框输入后失焦或按回车生效；超界自动夹到边界，空值恢复当前值。
- 「隐藏滚动条」作用于消息区、抽屉等内部滚动条；「移除界面右侧滚动条」去掉页面最右侧的主滚动条（`html` / `body` / `#sheld` / `#chat`）。
- 世界书按钮竖排：把世界书条目右侧的移动 / 复制 / 删除按钮收成竖排按钮组，给条目标题和字段留出更多横向空间；条目重新渲染后会自动重新包裹。和毛球点心铺的同名开关建议二选一。
- 自定义 CSS：保存后注入独立 `<style id="tlk-custom-css">`，可随时关闭或清空。
- 全宽模式会调整消息布局；和小白X的「沉浸布局」同时开可能出现重复/冲突，UI 里已加提示。
- 快捷回复栏的悬停显示已经放到「按钮排版台」（`button-layout`）扩展中，本扩展不再提供。

## 数据与备份

- 全部设置都在 `extension_settings['tavern-lite-kit']`，跟随酒馆自己的设置备份。
- 字体列表、折叠记录、美化开关都在这个对象里；没有服务端文件。
- 折叠记录里只存标题、展开状态和消息指纹，不复制聊天正文。

## 测试

```bash
node --test --test-isolation=none tests/pure.test.mjs
node tests/ui-smoke.mjs
```

- `tests/pure.test.mjs`：21 个纯逻辑测试，覆盖字体解析、搜索、楼层分段、折叠指纹重排等。
- `tests/mock/`：一个不读写真实酒馆数据的模拟酒馆页面。
- `tests/ui-smoke.mjs`：用本机 Chrome/Edge 无头模式跑 UI 冒烟测试并截图到 `tests/shots/`，覆盖面板、搜索跳转、折叠、字体、美化（含宽度/比例手动输入、移除右侧滚动条）、世界书按钮竖排、隐藏面板、删除前方楼层后的重排、刷新后持久化、手机宽度溢出。

如果当前 Windows 会话启用了 DSH 沙箱，启动无头 Chrome 需要切到完全访问权限；或者在普通浏览器里打开 `tests/mock/index.html`（需要静态服务器把 `/scripts/extensions/third-party/tavern-lite-kit/` 映射到本目录）。

## 文件

```text
tavern-lite-kit/
├── manifest.json       酒馆扩展清单
├── index.js            入口：初始化模块、挂载设置面板
├── host.js             酒馆 API 路径集中在这里
├── style.css           面板样式 + tlk- 全局效果
├── src/
│   ├── pure.js         无依赖纯逻辑（字体解析、搜索、折叠指纹）
│   ├── state.js        扩展设置读写
│   ├── panel.js        内联设置面板 HTML
│   ├── chat-tools.js   折叠 / 搜索跳转 / 楼层隐藏
│   ├── fonts.js        字体管理（显示在“美化”页）
│   └── beautify.js     美化开关与自定义 CSS
├── tests/              纯逻辑测试 + 模拟页面 + UI 冒烟测试
└── package.json        测试脚本
```
