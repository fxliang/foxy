# Foxy JS 插件能力与 UI 缺口

示例插件：[打字雨](typing-rain/README.md)使用 WebView 绘制下落词语、用 Foxy 原生输入框接收中文，上屏后自动判定并清空输入框；支持内置 1000 个常用字、自定义词表粘贴和八档速度。

插件可以直接定义两类界面。**插件设置页**用于保存配置，**前台应用弹窗**用于输入、查询和展示结果。工具栏、文本处理和语音识别也能接入插件，界面由 Foxy 提供。完整签名和协议见 [JS 插件开发参考](README.md)。

## 按需求选择入口

| 需求 | 插件入口 | 用户看到的效果 |
| --- | --- | --- |
| 保存偏好、选择服务、配置密钥 | `foxy.plugin.register` 的 `configure(ui, locale)` | 插件设置页中的原生表单，可根据语言生成标签；插件及 App 还可用 `names` / `labels` 映射提供多语言名称 |
| 打开查询、翻译或 AI 助手 | `foxy.app.register` | 从键盘按键或工具栏调用 `js.<appId>`，打开跟随键盘主题的弹窗。一个插件可以注册多个应用 |
| 同步剪贴板 | `foxy.clipboardSync.register` | 在剪贴板设置中作为同步提供者运行后台任务，接收本地剪贴板条目并发布远端文本或媒体 |
| 处理连续输入的文本 | `foxy.service.register` 的 `inputModes` | 「文本处理」长按菜单和工具栏动作选择器中的模式。Foxy 负责收集、预览、确认和取消，每个服务最多 32 个模式 |
| 提供语音识别引擎 | `features` 中的 `voice.asr` | 使用宿主语音界面，通过 `foxy.voice` 回传中间结果、最终结果或错误 |
| 向其他插件提供服务 | `foxy.service.register` | 通过服务 ID 和版本发现、调用。单独注册服务通常没有界面，`text.translate` v1 有[兼容规则](README.md#keyboard-text-input-modes) |

## 设置页能定义什么

| 声明 | 用途与限制 |
| --- | --- |
| `ui.text`、`ui.number`、`ui.switch` | 普通文本、数值和开关。回调中的普通设置值均为字符串，开关为 `"true"` 或 `"false"` |
| `ui.secret` | Foxy 加密保存密钥，JS 回调拿不到明文 |
| `ui.select` | 支持字符串或 `{label, value}` 选项。`allowCustom` 允许自填，`labelKey` 可关联文本字段，让用户在预设槽位内添加、改名或删除条目 |
| `ui.serviceSelect` | 从已安装插件中筛选符合服务 ID 和版本的提供方，保存提供方插件 ID |

字段可用 `description` 添加说明，用 `visibleWhen: {key, value}` 控制显示，或用 `{all: [{key, value}, ...]}` 要求多个条件同时满足。前台应用通过 `context.settings` 读取普通设置，用 `await foxy.settings.set(key, value)` 保存已声明的非密钥字段。详见[设置及动态选项](README.md#settings)。

## 剪贴板同步提供者

用 `foxy.clipboardSync.register(...)` 注册一个剪贴板同步提供者。安装后会出现在剪贴板设置的**同步提供者**列表中；选中后由 Foxy 的前台后台任务保持 QuickJS 运行时并派发剪贴板与定时回调。外部 AIDL 提供者仍在同一列表中选择。完整示例和接口签名见[剪贴板同步提供者](README.md#clipboard-sync-providers)。

| 声明或回调 | 说明 |
| --- | --- |
| `id` | 提供者 ID，格式同 App ID；每个插件只能注册一个 |
| `label` / `labels` | 提供者名称及可选的 locale 映射（如 `en`、`zh-CN`、`zh-TW`），宿主按当前应用语言解析 |
| `permissions` | `clipboard.read`、`clipboard.write`（必填）、`network.request`、`network.lan`、`media.read` |
| `endpointSettings` | 用户配置的服务地址字段列表，元素为设置键或 `{key, activeWhen}`；`activeWhen` 支持 `{key, value}`、`{all}`、`{any}`。Foxy 据此找到当前生效的 endpoint 主机，在导入、保存设置或选择提供者时请求明确授权并保存；未授权请求仍会失败，不会静默授权 |
| `onStart(context)` | 提供者启动时调用。`context` 含 `pluginId`、`providerId`、普通设置 `settings` 和已配置密钥字段名 `configuredSecrets`；抛错会终止启动。可用 `foxy.background.every(ms)` 安排定时任务（1 秒至 24 小时） |
| `onLocalEntry(entry)` | 有 `clipboard.read` 时接收新的本地非敏感条目：`{text, uri, name, type, mimeType, timestamp}`，`type` 为 `text`/`image`/`file`；媒体 URI 用 `foxy.clipboard.readMedia(uri)` 读取。远端发布的条目不会作为本地条目回传 |
| `onTick()` | `foxy.background.every()` 的定时回调；前台 App 有 `background.task` 权限时可用 `foxy.background.wake()` 立即唤醒运行中的提供者调用一次 |
| `onRemoteDeleted(text)` | 剪贴板历史中的远端文本被删除时调用 |
| `onStop()` | 提供者停止、切换或更新前调用，应取消定时器并关闭套接字/句柄 |

单个提供者回调超时为 30 秒，回调在同一个 QuickJS 运行时中串行执行。常用宿主 API：

| API | 用途 |
| --- | --- |
| `foxy.clipboard` | `publishText(text)`、`publishMedia(base64, mimeType, name)`、`publishLocalMedia(base64, mimeType, name)`、`readMedia(uri)`、`canRead()`、`canWrite()`；读取和发布受对应权限控制，媒体上限 20 MiB |
| `foxy.storage` | `get(key)` / `set(key, value)` 保存跨重启的插件运行时状态；键匹配 `[a-zA-Z0-9._-]{1,64}`，值上限 16 KiB；插件更新保留，卸载清除 |
| `foxy.background` | 剪贴板同步提供者用 `every(ms)` / `cancel(handle)`；前台 App 用 `background.task` 权限调用 `wake()` |
| `foxy.media` | `watchImages()` 开始监听近期图片（需要 Android 照片权限和 `media.read`），`onEvents(handler)` 接收 `{type:"image", uri, displayName, mimeType, timestamp, size}` 数组，`close()` 停止监听 |
| `foxy.lan` | `identity()`、UDP `udpOpen` / `udpSend`、TCP `listen` / `connect`、`startTls`、`readLine` / `sendLine` / `watchLines`、`readBytes`、`serveBytes`、`close`、`onEvents`；仅接受本机或私有局域网地址，需要 `network.lan` |

## 前台弹窗能定义什么

`foxy.ui.dialog.show(spec)` 返回 `{dialog: spec}`。在 `spec.layout` 中嵌套下列节点，宿主会跳过未知类型。旧版 `fields` 和 `buttons` 仍可使用。

| 节点 | 可配置内容 |
| --- | --- |
| `column`、`row` | 纵向或横向排列 `children`，用 `gap` 设置间距、`align` 设置对齐。给子节点指定 `weight` 可分配剩余空间；`row` 的子节点可加 `fill: true` 拉伸到行高 |
| `scroll` | 垂直滚动区域，支持 `children`、`gap`、`maxHeight`。弹窗默认整体滚动，设置顶层 `scrollable: false` 后可将标题和操作按钮放在滚动区外固定显示 |
| `text` | 纯文本 `text`，可设置字号 `size`、加粗 `bold` 和次要文字颜色 `muted` |
| `input` | `id`、`value`、`placeholder`、`multiline`、`height`、`submitOnCommit`，支持 Rime 组字、选区、复制粘贴、撤销和重做 |
| `select` | `id`、`value`、`options`、`height`，选项可用字符串或 `{label, value}`。初始值按 `value` 匹配，未匹配时选择第一项。按钮回调默认返回显示文字 |
| `button` | `id`、`label`、`style`、`weight`，可选 `height`（dp，默认 36）、`fill`（拉伸到所在 `row` 的行高）、`textSize`（sp，默认 13）和 `colors`（`text`、`background`、`pressed`、`border`） |
| `spacer` | 用 `height` 或 `weight` 留白 |
| `webview` | `id`、`html`、`height`、`weight`。显示插件内嵌 HTML，宽度填充弹窗。带 `id` 且 `html`、`height` 未变时，更新弹窗会复用该 WebView |

`input` 和 `select` 都支持 `label`，默认行内显示，指定 `labelPlacement: "top"` 可将标签放在上方。弹窗可设置 `maxWidth` 和 `maxHeight`，单位为 dp。标题可用普通 `text` 节点实现。拖动滚动区外的非交互区域可移动弹窗。

`input` 设置 `submitOnCommit: true` 后，Foxy 原生输入法每次向该输入框上屏文字，都会以 `context.event === "commit"` 调用前台应用；回调中的 `context.values` 是上屏后的字段值。应用返回新弹窗即可处理内容并清空或更新输入框。

`webview` 的 `height` 单位为 dp，限制在 48–420，默认 240。内嵌 HTML 最多保留
1048576 个 UTF-16 码元，超出会被截断。页面启用 JavaScript，但没有 `foxy`
桥接；外部导航和外部子资源会被拦截。使用弹窗的 `maxWidth` 控制 WebView 宽度。
设置 `id` 后，在后续 `update(spec)` 中保持相同 `id`、`html` 和 `height` 即可复用
原 WebView，保留动画和页面状态；可用 `await foxy.ui.dialog.evalWebView(id, script)`
在该页面内执行插件脚本，而无需重新加载页面。

弹窗顶层设置 `fillHeight: true` 后，窗口高度会自适应为键盘区域（含候选栏和工具栏）
上方剩余的空间，不会遮挡候选栏。该模式下 `column` 中设置 `weight` 的子节点会按权重分配剩余高度；把加权 `row` 里的按钮设为 `fill: true`，即可让按钮按行高比例拉伸（例如九宫格键盘）。通常配合 `scrollable: false` 使用。

点击 WebView 会使其获得键盘焦点；弹窗没有 `input` / `select` 输入框时，第一个
WebView 会自动获得焦点。聚焦期间，Foxy 虚拟键盘的空格、回车、退格、方向键等会
作为 DOM `keydown` / `keyup` 事件发送给页面，不再进入 Rime 组字流程；使用弹窗中的
`input` 或 `select` 时会恢复正常的 Rime 输入。

### 按钮样式

按钮密集时，在弹窗顶层加 `buttonStyle: "key"` 就能把所有未指定样式的按钮换成小圆角键帽。单个按钮的 `style` 优先。`layout` 和旧版 `buttons` 都支持这两种设置。用 `update()` 替换弹窗时，在新描述里再次指定 `buttonStyle`。

| 样式 | 外观和用途 |
| --- | --- |
| `outlined` | Material 描边按钮。默认使用此样式，无法识别的样式也会回退到它 |
| `filled` | Material 实心按钮，适合主要操作 |
| `key` | 使用键盘普通按键配色的紧凑键帽，适合成排的短标签或符号 |
| `keyAccent` | 与 `key` 形状相同，使用键盘操作键的强调色，适合「确定」等操作 |
| `text` | 平时只显示文字，按下时显示底色，适合「取消」等次要操作 |

后三种样式左右各留 6 dp，最小高度为 36 dp，单行放不下的标签以省略号结尾。多排按钮可以用 `row` 配合 `weight: 1` 等分宽度，用 `gap` 控制间距。点击仍由 `onOpen` 按按钮 ID 处理。

密集网格中的按钮可以额外设置 `height`（20–96 dp）、`fill: true`（拉伸到所在 `row` 的行高）、`textSize`（8–22 sp）以及 `colors` 对象，颜色角色为 `text`、`background`、`pressed`、`border`，使用 `#RRGGBB` 或 `#AARRGGBB`。`key`、`keyAccent`、`text` 三种紧凑样式支持全部四个角色；Material 样式支持 `text`、`background`、`border`。

```javascript
const key = (id, label, style) => ({ type: "button", id, label, style, weight: 1 });
return foxy.ui.dialog.show({
  buttonStyle: "key",
  layout: { type: "column", gap: 4, children: [
    { type: "row", gap: 4, children: [key("comma", "，"), key("period", "。"), key("question", "？")] },
    { type: "row", gap: 4, children: [key("cancel", "取消", "text"), key("undo", "撤销"), key("apply", "确定", "keyAccent")] }
  ] }
});
```

### 事件和更新

1. 首次调用 `onOpen(context)` 时，`context.event` 为 `"open"`。必须返回 `foxy.ui.dialog.show(spec)` 或 `{dialog: spec}`。仅调用 `show()` 或直接返回 `spec` 都无法打开弹窗。
2. 点击按钮后，宿主再次调用 `onOpen`，`context.event` 为按钮 ID，`context.values` 包含当前输入框和下拉框的值。修改输入或选择选项本身不会回调 JS。
3. 返回 `{}` 保留当前弹窗，返回新的 `{dialog: spec}` 替换布局，返回 `{close: true}` 关闭。按钮 ID `cancel`、`dismiss` 会在回调后关闭弹窗并清除临时组字，页内返回按钮可用 `back` 等其他 ID。

以下示例在点击「去首尾空白」时读取输入并原地更新，整个过程无需访问外部编辑器。

```javascript
foxy.plugin.register({ id: "trim-demo", name: "文本整理", features: [] });
foxy.app.register({
  id: "trim_demo",
  label: "文本整理",
  async onOpen({ event, values }) {
    if (event === "open") {
      return foxy.ui.dialog.show({
        layout: { type: "column", children: [
          { type: "input", id: "source", multiline: true, placeholder: "输入文本" },
          { type: "button", id: "trim", label: "去首尾空白", style: "filled" },
          { type: "button", id: "cancel", label: "关闭" }
        ] }
      });
    }
    if (event === "trim") {
      await foxy.ui.dialog.setValue("source", values.source.trim());
      return {};
    }
    return { close: true };
  }
});
```

| `foxy.ui.dialog` 方法 | 作用 |
| --- | --- |
| `update(spec)` | 重建整个弹窗布局。同 ID 的下拉框省略 `value` 时会保留仍可用的选中项，显式指定 `value` 时以新值为准。带相同 `id`、`html`、`height` 的 `webview` 会被复用，不重新加载 |
| `evalWebView(id, script)` | 在指定 `webview` 节点内执行 JS 脚本，不重建页面 |
| `setValue(id, value)` | 写入输入框或下拉框。流式结果可累积后写入多行 `input`。下拉框的读写方式见下表 |
| `setEnabled(id, enabled)` | 启用或禁用 `input`、`select`、`button` |
| `setLoading(loading)` | 显示或隐藏加载指示，加载期间禁用操作按钮 |
| `setError(message)` | 显示错误信息，传空字符串清除 |
| `close()` | 主动关闭弹窗 |

这些更新方法都是异步调用，有顺序要求时使用 `await`。前台应用回调超时为 60 秒。弹窗被宿主关闭时，当前应用运行时会被取消。

### 下拉框兼容性

旧插件可以继续使用 `layout` 或 `fields` / `buttons`。以 `id` 为 `lang`、选项为 `{label: "中文", value: "zh"}` 的下拉框为例，两种布局的行为相同。

| 弹窗顶层设置 | 用户选中「中文」后，按钮回调中的 `context.values.lang` | `foxy.ui.dialog.setValue("lang", text)` |
| --- | --- | --- |
| 省略 `selectValueMode`（默认） | `"中文"` | 直接显示传入的文字，支持自定义文本，回调也能读到该文字 |
| `selectValueMode: "value"` | `"zh"` | 传 `"zh"` 选中「中文」。找不到对应值时保持原选择，重名选项按各自的值区分 |

需要按选项值读写时，在每次 `show` 或 `update` 的弹窗描述顶层声明 `selectValueMode: "value"`，见[完整弹窗示例](README.md#dropdown-compatibility)。插件自身的 `version` 不影响这个选择。

### 容易遇到的渲染限制

| 项目 | 当前实现 |
| --- | --- |
| 交互控件 ID | `input`、`select`、`button` 只接受 `[a-zA-Z0-9_-]{1,48}`，无效节点会被跳过。同一弹窗内应使用不同 ID，避免后一个控件覆盖前一个控件的引用 |
| 数量 | 每个布局容器最多处理前 32 个子节点，弹窗下拉框最多读取前 100 个选项。旧版扁平布局最多 12 个字段和 8 个按钮 |
| 文字长度 | 单个 `text` 最多 8192，单个 `input` 最多 65536，`webview` 的 `html` 最多 1048576，错误信息最多 500，按 UTF-16 代码单元计，超出部分截断 |
| 尺寸 | 弹窗 `maxWidth` 默认 320 dp，限制在 200–480 dp，实际宽度受屏幕可用空间限制。`maxHeight` 默认 216 dp，限制在 72–420 dp。`scroll` 默认高度上限 420 dp，限制在 30–420 dp |

## 编辑器和其他宿主能力

前台应用隐含 `ui.dialog` 权限。弹窗内部的字段通过 `context.values` 读取。与当前应用的编辑器交互需要另行声明[对应权限](README.md#host-permissions)。

| 需求 | API | 前台应用权限 |
| --- | --- | --- |
| 读取选区或正文 | `foxy.editor.getSelection()`、`getText()` | 分别为 `editor.read_selection`、`editor.read_text` |
| 预览、清除临时组字或上屏 | `foxy.editor.setComposition()`、`clearComposition()`、`commit()` | 前两项为 `editor.composition`，上屏为 `editor.commit` |
| HTTP、SSE、WebSocket | `foxy.http`、`foxy.websocket` | `network.request`，目标主机还需在 `hosts` 中声明并获准；剪贴板同步提供者可用 `endpointSettings` 识别用户配置的 endpoint 主机并请求授权 |
| 列出已配置的密钥名称 | `foxy.credentials.list()` | `credentials.list` |
| 发现和调用其他插件服务 | `foxy.services.list()`、`call()` | `services.invoke`，调用服务还需用户授权 |
| 读写剪贴板 | `foxy.clipboard.*` | `clipboard.read` / `clipboard.write`；前台 App 可用 `onLocalChange(handler)` 监听打开期间的本地变化 |
| 唤醒后台剪贴板同步 | `foxy.background.wake()` | `background.task`，目标为当前选中的剪贴板同步提供者 |

## UI 缺口与现有做法

| 需求 | 当前缺口 | 现有做法 |
| --- | --- | --- |
| 即时搜索、选择后联动 | 没有输入、选择变化、焦点、滚动、长按或触摸回调 | 提供「查询」或「应用」按钮，点击后读取 `context.values`。设置页的条件显示可用 `visibleWhen` |
| 修改静态文字、隐藏节点、替换选项 | `text` 无法用 `setValue` 更新，缺少单节点显隐和选项更新接口 | 重新生成布局并调用 `update`。需要保留的输入可从按钮事件取回 |
| 开关、多选、滑块、进度百分比 | 弹窗没有开关、复选框、单选按钮组、滑块或可指定进度的进度条 | 单选可用 `select`，加载状态可用 `setLoading`，持久化开关可放在设置页 |
| 列表、网格、标签页和多页导航 | 没有虚拟列表、网格、标签页或导航栈 | 小规模内容可组合 `scroll`、`row` 和 `column`。分页和返回由 JS 保存状态并更新布局 |
| 图片、图标、富文本和自定义外观 | 没有独立图片节点和 Markdown；`webview` 只接受插件内嵌 HTML，禁止外部导航和子资源，且没有 `foxy` JS 桥接 | 文字层级可用 `size`、`bold`、`muted`，复杂界面可使用受限 `webview` |
| 自定义键盘区域或系统提示 | 未开放候选栏内容、内嵌面板、独立全屏页面、Toast 或 Snackbar 接口 | 工具栏可启动前台弹窗或文本处理模式。弹窗内可用 `text` 展示状态、`setError` 展示错误 |

## 示例与实现依据

- [剪贴板同步](clipboard-sync/clipboard-sync.js) 展示后台同步提供者、多档案设置、`endpointSettings`、本地网络 TLS、媒体读写和 `names` / `labels` 多语言名称映射。[哔哩哔哩翻译](bilibili-translate/bilibili-translate.js) 展示语言选择、弹窗和文本处理模式。[LLM 助手](llm-assistant/llm-assistant.js) 展示自定义服务商配置。[百度实时语音识别](baidu-realtime-asr/baidu-realtime-asr.js) 用 `ui.serviceSelect` 选择翻译服务。
- [QuickJsPluginRuntime.kt](../app/src/main/java/com/fxliang/foxy/plugin/runtime/QuickJsPluginRuntime.kt) 定义 JS 接口，[PluginDefinition.kt](../app/src/main/java/com/fxliang/foxy/plugin/definition/PluginDefinition.kt) 校验字段和权限。
- [PluginAppDialogView.kt](../app/src/main/java/com/fxliang/foxy/input/PluginAppDialogView.kt) 决定可渲染的节点、事件和尺寸限制，[PluginAppRunner.kt](../app/src/main/java/com/fxliang/foxy/plugin/feature/app/PluginAppRunner.kt) 处理回调、授权和关闭行为。
