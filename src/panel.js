/** 设置面板 HTML。直接内联，避免 fetch 路径在 TauriTavern / SillyTavern 之间不一致。 */
export const PANEL_HTML = `
<div id="tlk-settings" class="tlk-root">
  <div class="inline-drawer">
    <div class="inline-drawer-toggle inline-drawer-header">
      <b>酒馆轻简工坊</b>
      <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
    </div>
    <div class="inline-drawer-content">
      <div class="tlk-tabs" role="tablist" aria-label="酒馆轻简工坊设置">
        <button type="button" class="tlk-tab tlk-active" data-tlk-tab="chat" role="tab" aria-selected="true">
          <i class="fa-solid fa-comments"></i><span>聊天</span>
        </button>
        <button type="button" class="tlk-tab" data-tlk-tab="beautify" role="tab" aria-selected="false">
          <i class="fa-solid fa-palette"></i><span>美化</span>
        </button>
      </div>

      <!-- 聊天 -->
      <section class="tlk-pane tlk-active" data-tlk-pane="chat" role="tabpanel">
        <div class="tlk-card">
          <div class="tlk-card-head">
            <h4><i class="fa-solid fa-magnifying-glass"></i>搜索与跳转</h4>
            <label class="tlk-switch">
              <input type="checkbox" id="tlk-nav-enabled">
              <span>启用</span>
            </label>
          </div>
          <p class="tlk-hint">输入框上方会出现一条聊天工具条：可以搜索当前聊天、输入楼层号跳转。</p>
          <div class="tlk-row">
            <label class="checkbox_label"><input type="checkbox" id="tlk-nav-user"><span>搜索用户消息</span></label>
            <label class="checkbox_label"><input type="checkbox" id="tlk-nav-ai"><span>搜索 AI 消息</span></label>
          </div>
        </div>

        <div class="tlk-card">
          <div class="tlk-card-head">
            <h4><i class="fa-solid fa-arrow-down"></i>自动跳转</h4>
            <label class="tlk-switch">
              <input type="checkbox" id="tlk-auto-jump-enabled">
              <span>启用</span>
            </label>
          </div>
          <p class="tlk-hint">页面初次加载时停在倒数第二条消息底部；切换聊天或发送用户消息后滚动到最新楼层。聊天工具条上会显示「最新」按钮，可随时回到底部。</p>
        </div>

        <div class="tlk-card">
          <div class="tlk-card-head">
            <h4><i class="fa-solid fa-eye-slash"></i>楼层隐藏</h4>
            <label class="tlk-switch">
              <input type="checkbox" id="tlk-hide-enabled">
              <span>启用</span>
            </label>
          </div>
          <p class="tlk-hint">工具条上的“楼层”按钮会打开隐藏状态面板；点击某段范围，会把 /hide 或 /unhide 指令填进输入框（不会自动发送）。</p>
          <div class="tlk-actions">
            <button type="button" class="menu_button tlk-btn" id="tlk-open-hide-panel">
              <i class="fa-solid fa-layer-group"></i><span>打开楼层隐藏面板</span>
            </button>
          </div>
        </div>
      </section>

      <!-- 美化 -->
      <section class="tlk-pane" data-tlk-pane="beautify" role="tabpanel">
        <!-- 字体管理 -->
        <section class="tlk-card tlk-card-collapsible is-collapsed" data-tlk-collapsible="beautify-fonts">
          <div class="tlk-card-head">
            <button type="button" class="tlk-card-toggle" aria-expanded="false"
              aria-controls="tlk-card-body-fonts">
              <span class="tlk-card-chevron" aria-hidden="true"></span>
              <span class="tlk-card-title"><i class="fa-solid fa-font" aria-hidden="true"></i>字体管理</span>
            </button>
            <label class="tlk-switch">
              <input type="checkbox" id="tlk-font-enabled">
              <span>启用</span>
            </label>
          </div>
          <div class="tlk-card-body" id="tlk-card-body-fonts" hidden>
            <p class="tlk-hint">粘贴 @import 或 @font-face CSS 后添加。也可以只填一个 http(s) 字体链接，并在“字体名称”里写 CSS 的 font-family。字体只保存在本机酒馆设置里。</p>
            <div class="tlk-font-current">当前字体：<b id="tlk-font-current-name">未选择</b></div>
            <div class="tlk-form">
              <label class="tlk-label" for="tlk-font-name">字体名称</label>
              <input type="text" class="text_pole tlk-input" id="tlk-font-name"
                placeholder="可留空，自动从 CSS 的 font-family 读取">
              <label class="tlk-label" for="tlk-font-css">字体 CSS</label>
              <textarea class="text_pole tlk-textarea" id="tlk-font-css" rows="6"
                placeholder='@import url("https://fontsapi.zeoseven.com/256/main/result.css");&#10;body { font-family: "Huiwen-mincho"; }&#10;&#10;或者：&#10;@font-face { font-family: "MyFont"; src: url("https://example.com/font.woff2") format("woff2"); }&#10;&#10;或者直接填：https://example.com/font.woff2'></textarea>
              <div class="tlk-actions">
                <button type="button" class="menu_button tlk-btn" id="tlk-font-add">
                  <i class="fa-solid fa-plus"></i><span>添加字体</span>
                </button>
                <button type="button" class="menu_button tlk-btn" id="tlk-font-clear-all">
                  <i class="fa-solid fa-trash"></i><span>清空字体库</span>
                </button>
              </div>
            </div>
            <div id="tlk-font-list" class="tlk-list"></div>
          </div>
        </section>

        <!-- 阅读布局 -->
        <section class="tlk-card tlk-card-collapsible" data-tlk-collapsible="beautify-reading">
          <div class="tlk-card-head">
            <button type="button" class="tlk-card-toggle" aria-expanded="true"
              aria-controls="tlk-card-body-reading">
              <span class="tlk-card-chevron" aria-hidden="true"></span>
              <span class="tlk-card-title"><i class="fa-solid fa-window-maximize" aria-hidden="true"></i>阅读布局</span>
            </button>
          </div>
          <div class="tlk-card-body" id="tlk-card-body-reading">
            <div class="tlk-subsection">
              <div class="tlk-subhead">全宽阅读</div>
              <div class="tlk-check-grid">
                <label class="checkbox_label"><input type="checkbox" id="tlk-fullwidth"><span>全宽文字模式</span></label>
                <label class="checkbox_label"><input type="checkbox" id="tlk-fullwidth-hide-avatar"><span>全宽时隐藏消息头像</span></label>
                <label class="checkbox_label"><input type="checkbox" id="tlk-fullwidth-hide-name"><span>全宽时隐藏名字栏</span></label>
                <label class="checkbox_label"><input type="checkbox" id="tlk-fullwidth-show-ghost"><span>全宽时显示不可见消息提示</span></label>
              </div>
              <div class="tlk-slider-row tlk-sub-setting" id="tlk-fullwidth-width-row">
                <label for="tlk-fullwidth-width">文字宽度</label>
                <input type="range" id="tlk-fullwidth-width" min="0" max="100" step="1" value="0">
                <span class="tlk-number-wrap">
                  <input type="number" class="text_pole tlk-number" id="tlk-fullwidth-width-value"
                    min="0" max="100" step="1" value="0" inputmode="numeric" aria-label="文字宽度百分比">
                  <span class="tlk-number-suffix" aria-hidden="true">%</span>
                </span>
              </div>
              <p class="tlk-hint">全宽模式下 0% 最宽；100% 左右各留约 25% 空白。</p>
            </div>

            <div class="tlk-subsection">
              <div class="tlk-subhead">显示细节</div>
              <div class="tlk-check-grid">
                <label class="checkbox_label"><input type="checkbox" id="tlk-hide-names"><span>隐藏消息名字文本</span></label>
                <label class="checkbox_label"><input type="checkbox" id="tlk-hide-copy"><span>隐藏代码块复制按钮</span></label>
                <label class="checkbox_label"><input type="checkbox" id="tlk-hide-scrollbar"><span>隐藏滚动条</span></label>
              </div>
              <p class="tlk-hint">“隐藏滚动条”同时隐藏消息区、抽屉等内部滚动条和界面最右侧的主滚动条，页面仍可正常滚动。</p>
            </div>

            <div class="tlk-subsection">
              <div class="tlk-subhead">聊天字体</div>
              <label class="checkbox_label"><input type="checkbox" id="tlk-chat-font-enabled"><span>聊天字体独立缩放</span></label>
              <div class="tlk-slider-row tlk-sub-setting" id="tlk-chat-font-row">
                <label for="tlk-chat-font-scale">聊天字体比例</label>
                <input type="range" id="tlk-chat-font-scale" min="0.5" max="2.5" step="0.01" value="1">
                <span class="tlk-number-wrap">
                  <input type="number" class="text_pole tlk-number" id="tlk-chat-font-scale-value"
                    min="0.5" max="2.5" step="0.01" value="1.00" inputmode="decimal" aria-label="聊天字体比例">
                  <span class="tlk-number-suffix" aria-hidden="true">×</span>
                </span>
              </div>
            </div>

            <div class="tlk-subsection">
              <div class="tlk-subhead"><i class="fa-solid fa-book-atlas" aria-hidden="true"></i>世界书</div>
              <label class="checkbox_label"><input type="checkbox" id="tlk-wi-button-vertical"><span>世界书按钮竖排</span></label>
              <p class="tlk-hint">把世界书条目右侧的移动 / 复制 / 删除按钮改为竖排，给条目标题和字段留出更多横向空间。若同时启用毛球点心铺的「世界书按钮竖排」，建议只保留一个。</p>
            </div>

            <p class="tlk-hint tlk-note">如果已开启小白X的“沉浸布局”，建议不要同时启用这里的全宽模式；两者都会调整消息布局，同时开启可能产生 UI 冲突。</p>
          </div>
        </section>

        <!-- 自定义 CSS -->
        <section class="tlk-card tlk-card-collapsible is-collapsed" data-tlk-collapsible="beautify-custom-css">
          <div class="tlk-card-head">
            <button type="button" class="tlk-card-toggle" aria-expanded="false"
              aria-controls="tlk-card-body-custom-css">
              <span class="tlk-card-chevron" aria-hidden="true"></span>
              <span class="tlk-card-title"><i class="fa-solid fa-code" aria-hidden="true"></i>自定义 CSS</span>
            </button>
            <label class="tlk-switch">
              <input type="checkbox" id="tlk-css-enabled">
              <span>启用</span>
            </label>
          </div>
          <div class="tlk-card-body" id="tlk-card-body-custom-css" hidden>
            <p class="tlk-hint">保存后会以独立的 style 标签注入页面，可随时关闭或清空。它和酒馆原生 user.css 或其他扩展的 CSS 可能叠加；样式规则会不会生效，取决于选择器优先级和加载顺序。</p>
            <textarea class="text_pole tlk-textarea tlk-code" id="tlk-css-text" rows="8"
              placeholder="例如：&#10;body { background: #111; }&#10;.mes_text { line-height: 1.8; }"></textarea>
            <div class="tlk-actions">
              <button type="button" class="menu_button tlk-btn" id="tlk-css-apply">
                <i class="fa-solid fa-check"></i><span>保存并应用</span>
              </button>
              <button type="button" class="menu_button tlk-btn" id="tlk-css-clear">
                <i class="fa-solid fa-xmark"></i><span>清空</span>
              </button>
            </div>
          </div>
        </section>
      </section>

    </div>
  </div>
</div>
`;
