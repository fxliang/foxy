# Foxy JavaScript Plugin Reference

[中文速查 · JS 插件能力与 UI 缺口](CAPABILITIES.zh-CN.md)

Foxy imports one self-contained JavaScript source file from **Settings > JavaScript plugins**. Files under `plugins/` are source examples and are not bundled into the APK. Sharing a JavaScript file to Foxy also installs it. A plugin that declares network hosts asks the user to approve them during import.

The runtime has four executable integrations:

- `voice.asr`: a streaming or single-request voice recognition engine.
- `foxy.app.register(...)`: a foreground app capability invoked from a keyboard layout or toolbar.
- `foxy.service.register(...)`: a versioned API endpoint callable by other plugins through Foxy.
- `foxy.clipboardSync.register(...)`: a managed clipboard sync provider that runs in Foxy's foreground background-task service.

Services can also declare `inputModes` to register toolbar text processing commands.

Other feature metadata is preserved but ignored unless Foxy provides a consumer. A settings-only plugin is valid.

Plugins can also expose versioned services with `foxy.service.register(...)`.
Foxy discovers them from installed plugin definitions and runs each provider in
its own plugin runtime, settings, credentials, and host grants. A caller must
have the `services.invoke` App capability or obtain the per-service user grant
when called from a voice plugin. Service inputs and outputs are JSON objects;
versioned IDs such as `text.translate` let different providers implement the
same contract.

## Plugin Definition

The [`typing-rain`](typing-rain/README.md) example is a Chinese typing game with an embedded 1,000-character high-frequency list, pasteable custom vocabulary, eight speed levels, native Rime input, and automatic checking on committed text.

Register a plugin once with `foxy.plugin.register()`:

```javascript
foxy.plugin.register({
  id: "example-plugin",
  name: "Example Plugin",
  version: "1.0.0",
  hosts: ["api.example.com"],
  features: [],
  configure(ui, locale) {
    ui.secret("apiKey", "API key");
  }
});
```

`id` must match `[a-z0-9][a-z0-9._-]{0,63}`. Keep it stable between updates so Foxy can retain settings and credentials with unchanged field IDs. `name` and `version` are display metadata. Feature IDs use the same identifier form; feature types use lowercase letters, digits, dots, and hyphens.

`name` may be accompanied by `names`, a locale-to-text map such as `{"en": "Example Plugin", "zh-CN": "示例插件", "zh-TW": "範例外掛"}`. App and clipboard sync registrations accept the same optional `labels` map next to `label`. Foxy stores these maps in the plugin manifest and resolves the current application language when showing plugin names, app actions, and sync providers. Keep `name` and `label` as fallbacks for older Foxy versions and unsupported locales. `configure(ui, locale)` and `foxy.locale` expose the current BCP-47 tag for dynamic strings.

`hosts` contains exact hostnames only, without scheme, path, port, wildcards, or subdomain patterns. Use an empty list for plugins that do not need network access.

A host must be declared in `hosts`; declaration alone does not grant access. On first HTTP or SSE request to a declared-but-unapproved host, Foxy shows a confirmation prompt and persists the approval if the user allows it. For ordinary Apps, services, and voice plugins, a host that was never declared cannot be approved at runtime. Clipboard sync providers may additionally identify user-configured endpoint fields with `endpointSettings`; Foxy then asks for explicit approval of those exact endpoint hosts during import, settings save, or provider selection and never grants them silently. For WebSocket, whose `connect` is synchronous, call `await foxy.websocket.authorize("wss://api.example.com/...")` or `await foxy.websocket.authorize("api.example.com")` before connecting to the first unapproved host; it shows the same prompt.

## Settings

`configure(ui, locale)` declares native settings controls. `locale` is the current BCP-47 language tag, and `configure` runs again when the plugin settings are opened. `foxy.locale` exposes the same tag to callbacks and dialog builders.

```javascript
configure(ui) {
  ui.text("endpoint", "Endpoint", "https://api.example.com/v1");
  ui.secret("apiKey", "API key", {
    description: "Stored by Foxy; the secret value is not passed to JavaScript."
  });
  ui.select("model", "Model", [
    {label: "Fast", value: "fast-model"},
    {label: "Accurate", value: "accurate-model"}
  ], "fast-model");
  ui.switch("partials", "Partial results", true);
  ui.number("timeout", "Timeout", "30");
}
```

Available declarations:

- `ui.text(key, label, defaultValue = "", settings = {})`
- `ui.secret(key, label, settings = {})`
- `ui.select(key, label, options, defaultValue = "", settings = {})`
- `ui.serviceSelect(key, label, serviceId, version, defaultValue = "", settings = {})`
- `ui.switch(key, label, defaultValue = false, settings = {})`
- `ui.number(key, label, defaultValue = "", settings = {})`

Select options may be strings or `{label, value}` objects. `allowCustom: true` permits a custom value. `serviceSelect` builds options from installed plugins that provide the requested service ID and version; selected values are provider plugin IDs. `settings.description` adds supporting text. `settings.visibleWhen` supports `{key, value}` or `{all: [{key, value}, ...]}`. Ordinary values are passed as strings; switches are `"true"` or `"false"`. Secret values are encrypted by Foxy and never included in plugin callback context.

A select option may also declare `labelKey`, referencing a `ui.text` field whose
`visibleWhen` is exactly `{key: selectKey, value: optionValue}`. These are managed
options: unnamed slots are hidden, **Add…** names and selects an unused slot,
and **Delete selected entry** resets fields with that same visibility condition,
including their encrypted secrets, when the user saves. The referenced text field
provides the displayed name and lets the user rename the entry. Predeclare stable
slot IDs and fields so settings and credentials survive plugin updates. Cancelling
the settings dialog discards pending changes. Older Foxy versions ignore `labelKey`
and display the option's ordinary `label`, so include a useful fallback label.

## App Capabilities

Foreground apps can persist declared ordinary settings at runtime:

```javascript
await foxy.settings.set("defaultTarget", "Japanese");
```

`set(key, value)` saves a string in the owning plugin's settings. Unknown fields and
secret fields are rejected. Values use the existing 4096-character settings limit.
Read the saved values from `context.settings` on subsequent callbacks, including
the next app open. Saves survive runtime destruction and app restarts, follow
the usual setting retention rules on plugin updates, and are removed on uninstall.
This API is available to foreground apps; older Foxy versions can be detected with
`if (foxy.settings)`. Save dialog selections on button events; changing a dropdown
alone does not invoke the plugin. Foreground apps can also use `foxy.storage.get(key)` /
`set(key, value)` for namespaced runtime state that survives app restarts and is
removed on uninstall, under the same 64-character key and 16 KiB value limits as
clipboard sync providers.

Each plugin can register one or more foreground apps. The App ID becomes its command: ID `llm_assistant` registers `js.llm_assistant`. IDs are global across installed plugins, so choose distinct IDs.

```javascript
foxy.app.register({
  id: "rewrite",
  label: "Rewrite",
  permissions: ["editor.read_selection", "editor.composition", "editor.commit"],
  async onOpen(context) {
    if (context.event === "open") {
      const selection = await foxy.editor.getSelection();
      return foxy.ui.dialog.show({
        maxWidth: 320,
        layout: {
          type: "column",
          gap: 6,
          children: [
            {type: "text", text: "Rewrite", size: 14, bold: true},
            {type: "input", id: "input", label: "Text", multiline: true, value: selection, height: 72},
            {type: "row", align: "end", children: [
              {type: "button", id: "close", label: "Close"},
              {type: "button", id: "send", label: "Send", style: "filled"}
            ]}
          ]
        }
      });
    }
    if (context.event === "close") return {close: true};
    return {close: true};
  }
});
```

Invoke it from a layout:

```json
{"type":"app","command":"js.rewrite"}
```

The same command can be selected in the toolbar action editor. Every App receives:

- `context.event`: `"open"` or a button ID from the last dialog.
- `context.values`: current input text and dropdown selections for button events. Dropdowns return their displayed text by default. See [Dropdown compatibility](#dropdown-compatibility).
- `context.appId` and `context.command`.
- `context.settings`: ordinary saved plugin settings.
- Top-level aliases for ordinary settings, for compatibility.
- `context.configuredSecrets`: configured secret field IDs only when `credentials.list` is granted. It never contains secret values.

On `open`, return `foxy.ui.dialog.show(spec)` or its equivalent `{dialog: spec}`. A bare layout object will fail to open. Button clicks invoke `onOpen` again with the button ID and current values. Return a new dialog to replace the layout, `{}` to keep it, or `{close: true}` to close it. The button IDs `cancel` and `dismiss` always close the dialog after the callback and clear temporary editor composition. A host dismissal cancels the runtime and clears any temporary editor composition.

### Declarative Layout Nodes

The plugin owns the layout tree. Foxy renders these nodes with native controls styled to the current keyboard theme:

| Node | Fields |
| --- | --- |
| `column`, `row` | `children`, `gap`, `align` (`start`, `center`, `end`); each child may have `weight`, and a `row` child may set `fill: true` to stretch to the row height |
| `scroll` | `children`, `gap`, `maxHeight` (dp, default 420); a vertically scrolling column |
| `text` | `text`, `size`, `muted`, `bold` |
| `input` | `id`, `label`, `labelPlacement`, `placeholder`, `multiline`, `height`, `value`, `weight`, `submitOnCommit` |
| `select` | `id`, `label`, `labelPlacement`, `options`, `value`, `height`, `weight` |
| `button` | `id`, `label`, `style`, `weight`; optional `height` (dp, default 36), `fill` (stretch to a `row`'s height), `textSize` (sp, default 13), and `colors` (`text`, `background`, `pressed`, `border`) |
| `spacer` | `height`, `weight` |
| `webview` | `id`, `html`, `height`, `weight` |

Select `options` may be strings or `{label, value}` objects. Labels are inline by default; set `labelPlacement: "top"` for stacked labels. Children do not stretch unless `weight` is provided. Dialog-level `maxWidth` and `maxHeight` are dp bounds. The old flat `fields` / `buttons` format remains supported for compatibility.

`webview` renders plugin-owned inline HTML with JavaScript enabled. It fills the
available dialog width; `height` is in dp and is clamped to 48–420 dp, defaulting
to 240 dp. Inline HTML is limited to 1 MiB (1,048,576 UTF-16 code units); longer
content is truncated. The page has no `foxy` JavaScript bridge, and external
navigation and subresources are blocked. Use the dialog's `maxWidth` to control
its width.
Tapping the WebView focuses it for Foxy's virtual keyboard; when the dialog has no
`input` or `select` fields, the first WebView is focused automatically. While a
WebView is focused, virtual-keyboard presses such as Space, Enter, Backspace, and
arrow keys are dispatched to the page as DOM `keydown`/`keyup` events instead of
going through Rime composition. Focus returns to normal Rime input when a plugin
`input` or `select` field is used.

Set `submitOnCommit: true` on an `input` node to invoke the App with event
`"commit"` whenever Foxy's native input method commits text into that field.
`context.values` contains the updated field value. The App can return a new
dialog to process the committed text and clear or replace the field.

Give a `webview` node an `id` to keep that WebView alive when the dialog is
updated with the same `html` and `height`; animations and page state survive the
layout change. Use `await foxy.ui.dialog.evalWebView(id, script)` to run a script
inside that persistent page without reloading it. Scripts are plugin-owned and
run only in that WebView, which still has no `foxy` bridge.

Set top-level `fillHeight: true` to size the dialog to the available space above
the keyboard region, leaving the candidate bar and toolbar visible. In that mode
a `column` child with `weight` (for example a `webview`) expands proportionally
to the remaining height; combine weighted `row` children with `fill: true` on
their buttons to divide that height by row weight (for example a 3×3 key grid).
Use `scrollable: false` for full-height layouts.

Dialogs scroll as a whole by default. Set `scrollable: false` and place a `scroll` node inside the layout to keep other nodes fixed. For example, the plugin can declare a title above a scrolling result:

```javascript
foxy.ui.dialog.show({
  maxHeight: 420,
  scrollable: false,
  layout: {type: "column", gap: 8, children: [
    {type: "text", text: "Results · drag here to move", bold: true, size: 16},
    {type: "scroll", gap: 8, children: [
      {type: "text", text: result}
    ]}
  ]}
});
```

Non-interactive areas outside scroll containers, including ordinary title text, can move the dialog. Scroll containers and controls retain their own gestures. Foxy does not add a title bar; its contents and position belong to the plugin layout. Each text node displays up to 8192 characters.

### Button styles

Set `buttonStyle: "key"` at the top level of a dialog to give a dense panel a keyboard-like appearance. An individual button's `style` takes precedence. Both settings work in `layout` and the legacy `buttons` array. Include `buttonStyle` again in any replacement spec passed to `update()`.

| Style | Appearance |
| --- | --- |
| `outlined` | Outlined Material button. The default and the fallback for unknown styles. |
| `filled` | Filled Material button for primary actions. |
| `key` | Compact, slightly rounded key using the keyboard's regular key colors. |
| `keyAccent` | Same shape as `key`, using the keyboard's action key colors. |
| `text` | Text on a transparent background with press feedback, suitable for secondary actions. |

The three compact styles have 6 dp of padding on each side and a minimum height of 36 dp. Long labels end in an ellipsis on a single line. For equal-width columns, give each button `weight: 1` in a `row` and adjust `gap` for spacing. Clicks still reach `onOpen` with the button ID.

For dense grids, a button may set `height` (20–96 dp), `fill: true` (stretch to its `row`'s height), `textSize` (8–22 sp), and a `colors` object with `text`, `background`, `pressed`, and `border` values in `#RRGGBB` or `#AARRGGBB` form. The compact `key`, `keyAccent`, and `text` styles apply all four color roles; Material styles apply `text`, `background`, and `border`.

```javascript
const key = (id, label, style) => ({type: "button", id, label, style, weight: 1});
return foxy.ui.dialog.show({
  buttonStyle: "key",
  layout: {type: "column", gap: 4, children: [
    {type: "row", gap: 4, children: [key("comma", ","), key("period", "."), key("question", "?")]},
    {type: "row", gap: 4, children: [key("cancel", "Cancel", "text"), key("undo", "Undo"), key("apply", "Apply", "keyAccent")]}
  ]}
});
```

### Incremental Dialog Updates

For streaming output or progressive results, mutate controls without rebuilding the layout:

```javascript
await foxy.ui.dialog.setLoading(true);
await foxy.ui.dialog.setValue("result", "partial text");
await foxy.ui.dialog.setEnabled("send", false);
await foxy.ui.dialog.setError("temporary error");
await foxy.ui.dialog.update(nextDialogSpec);
await foxy.ui.dialog.close();
```

`setValue` accepts input and select IDs. `setError` displays a bounded error line in the current dialog. These methods are asynchronous host calls. Await them when ordering matters.

### Dropdown compatibility

Existing dialogs using either `layout` or `fields` / `buttons` keep their text-based behavior. For an option `{label: "中文", value: "zh"}`, selecting it sends `"中文"` to `context.values.lang`. `setValue("lang", text)` displays and returns the supplied text, including custom text.

To work with stable option values, set `selectValueMode: "value"` at the top level of each dialog spec, including replacements passed to `update`.

```javascript
return foxy.ui.dialog.show({
  selectValueMode: "value",
  layout: {type: "column", children: [
    {type: "select", id: "lang", options: [{label: "中文", value: "zh"}, {label: "English", value: "en"}]},
    {type: "button", id: "apply", label: "Apply"}
  ]}
});
```

In this mode, `setValue("lang", "zh")` selects the option labelled `中文` and the button callback receives `"zh"`. Distinct values disambiguate repeated labels. An unknown value leaves the selection unchanged. In both modes, a select node's initial `value` identifies the option. When rebuilding the layout, keep the same ID and omit `value` to preserve a selection that is still available. An explicit `value` takes precedence.

## Clipboard Sync Providers

A plugin can register one clipboard sync provider with `foxy.clipboardSync.register(...)`, which defines its `clipboard.sync` feature. After the plugin is installed, the provider appears in **Clipboard → Sync provider**. Selecting it starts Foxy's managed foreground background task, which keeps the QuickJS runtime alive and dispatches clipboard and timer callbacks. The existing external AIDL provider is a separate option in the same selector.

```javascript
foxy.clipboardSync.register({
  id: "default",
  label: "Clipboard Sync (JS)",
  labels: {en: "Clipboard Sync (JS)", "zh-CN": "剪贴板同步（JS）", "zh-TW": "剪貼簿同步（JS）"},
  permissions: ["clipboard.read", "clipboard.write", "network.request"],
  endpointSettings: [
    {key: "endpoint", activeWhen: {key: "enabled", value: "true"}}
  ],
  async onStart(context) {
    // context: {pluginId, providerId, settings, configuredSecrets}
    // Schedule periodic polling; each interval invokes onTick().
    // this.timer = foxy.background.every(10_000);
  },
  async onLocalEntry(entry) {
    // entry: {text, uri, name, type, mimeType, timestamp}
  },
  async onTick() {
    // Poll remote changes.
  },
  async onRemoteDeleted(text) {
    // Propagate deletion of a remote text entry when needed.
  },
  async onStop() {
    // Cancel timers and close sockets/handles.
  }
});
```

`id` follows the same identifier rules as App IDs. A plugin may register only one clipboard sync provider. `permissions` accepts this subset:

| Permission | Effect |
| --- | --- |
| `clipboard.read` | Receive `onLocalEntry(entry)` for new non-sensitive local clipboard entries, and use `foxy.clipboard.readMedia()` / `canRead()` |
| `clipboard.write` | Required. Allows `foxy.clipboard.publishText()`, `publishMedia()`, and `publishLocalMedia()` |
| `network.request` | Use bounded `foxy.http` and `foxy.websocket` |
| `network.lan` | Use `foxy.lan` local-network sockets, UDP discovery, and TLS helpers |
| `media.read` | Use `foxy.media.watchImages()` and receive recent image events |

Provider callbacks run serially in one QuickJS runtime with a 30-second callback limit:

- `onStart(context)` runs when the selected provider starts. `context.settings` contains ordinary declared settings, and `context.configuredSecrets` contains only configured secret field IDs. Throw an error to fail startup. Use `foxy.background.every(intervalMs)` (1,000–86,400,000 ms) to schedule `onTick()` and keep the returned handle for `onStop()`.
- `onLocalEntry(entry)` runs for each new local non-sensitive clipboard entry when `clipboard.read` is granted. `entry.type` is `"text"`, `"image"`, or `"file"`; media entries provide a content `uri` and `name`, and `foxy.clipboard.readMedia(uri)` returns its Base64 bytes. Remote entries published by the provider are not echoed back as local entries.
- `onTick()` runs on each interval created with `foxy.background.every()`. A foreground app with the `background.task` permission can also call `foxy.background.wake()` to request an immediate tick of the running provider.
- `onRemoteDeleted(text)` runs when a remote text entry is removed from Foxy's clipboard history.
- `onStop()` runs before the provider is stopped, replaced, or updated. Cancel timers and close sockets/handles; the host closes remaining runtime resources after the callback.

`endpointSettings` lists text settings that contain user-configured service URLs. Each entry is either a setting key or `{key, activeWhen}`; `activeWhen` uses the same `{key, value}`, `{all: [...]}`, and `{any: [...]}` conditions as `visibleWhen`. Foxy extracts active endpoint hosts and asks the user to approve each host during plugin import, settings save, or provider selection, then persists that explicit approval. Requests to unapproved hosts still fail, and `endpointSettings` never silently grants access. Providers whose endpoints are not user-configured fields should declare exact hostnames in `hosts` as usual.

Useful provider primitives:

- `foxy.clipboard`: `publishText(text)`, `publishMedia(bytesBase64, mimeType, name)`, `publishLocalMedia(bytesBase64, mimeType, name)`, `readMedia(uri)`, `canRead()`, and `canWrite()`. Remote media and text are stored in clipboard history and published to the system clipboard when the corresponding permission is granted. Media is limited to 20 MiB.
- `foxy.storage`: `get(key)` / `set(key, value)` store namespaced runtime state for the plugin across provider restarts. Keys match `[a-zA-Z0-9._-]{1,64}` and values are limited to 16 KiB. Runtime state survives plugin updates and is removed on uninstall.
- `foxy.background`: `every(intervalMs)`, `cancel(handle)` for clipboard sync providers; `wake()` for foreground apps with `background.task`.
- `foxy.media`: `await watchImages()` starts MediaStore image-change observation (requires Android photo access and `media.read`), `onEvents(handler)` receives bounded arrays of `{type: "image", uri, displayName, mimeType, timestamp, size}` events, and `close()` stops watching. Use `foxy.clipboard.readMedia(uri)` to read a matched image.
- `foxy.lan` (requires `network.lan`): `await identity()` returns the plugin's stable `{id, certificate, publicKey, subject, fingerprint}`; `udpOpen(port)` / `udpSend(id, host, port, text)` provide local-network discovery (UDP payload up to 8 KiB; `host` may be `"broadcast"`); `listen(firstPort, lastPort)` and `connect(host, port)` open TCP handles; `startTls(id, client, expectedFingerprint)` upgrades a handle and returns the peer certificate info; `readLine` / `sendLine` (64 KiB lines), `watchLines(id)`, `readBytes(id, length)` (up to 20 MiB), `serveBytes(firstPort, lastPort, bytesBase64, peerFingerprint)` (up to 129 ports), and `close(id)` complete the API. `onEvents(handler)` receives `datagram`, `accept`, `line`, and `closed`/`error` events. LAN APIs only accept local/private addresses.

A foreground App can also use `foxy.clipboard.onLocalChange(handler)` while it is open and `clipboard.read` is granted; the handler receives `{text, type, mimeType, timestamp}` for local clipboard changes.

## Host Permissions

On first App use, Foxy asks the user to grant the App's declared permissions. Grants can be revoked in the plugin settings menu. `ui.dialog` is implicitly included for every registered App.

| Permission | APIs |
| --- | --- |
| `editor.read_selection` | `foxy.editor.getSelection()` |
| `editor.read_text` | `foxy.editor.getText()` |
| `editor.composition` | `foxy.editor.setComposition(text)`, `foxy.editor.clearComposition()` |
| `editor.commit` | `foxy.editor.commit(text)` |
| `network.request` | HTTP, SSE, and WebSocket APIs |
| `network.lan` | `foxy.lan` local-network sockets, UDP discovery, and TLS helpers |
| `credentials.list` | `foxy.credentials.list()` |
| `services.invoke` | `foxy.services.list()`, `foxy.services.call(...)` |
| `clipboard.read` | `foxy.clipboard.onLocalChange()`, `readMedia()`, `canRead()` |
| `clipboard.write` | `foxy.clipboard.publishText()`, `publishMedia()`, `publishLocalMedia()`, `canWrite()` |
| `background.task` | `foxy.background.wake()` wakes the selected background clipboard sync provider |

Clipboard sync providers declare their own permission subset (`clipboard.read`,
`clipboard.write`, `network.request`, `network.lan`, `media.read`) in
`foxy.clipboardSync.register`; `clipboard.write` is mandatory there. `media.read`
and `foxy.media` are available in the clipboard sync provider runtime.

The editor APIs operate on the active application editor. `getText()` returns at most 64 KiB. `setComposition()` shows temporary composing text in the host app; `commit()` clears that composition and commits the supplied text; `clearComposition()` removes the temporary composition.

## Credentials

Declare each secret with `ui.secret`. Use its field ID as the network `credential` alias. Foxy injects the saved value into the request and never returns the secret to JavaScript.

```javascript
const aliases = foxy.credentials.list();
// Example: ["deepseekKey", "weatherApiKey"]
```

`credentials.list()` requires `credentials.list` permission and returns only configured secret IDs, not values. Without the permission, `context.configuredSecrets` is empty.

## Plugin Services

Register a service at source load time. `id` and `version` form the public
contract; the optional object schemas are checked by Foxy before and after the
call, and undeclared fields are rejected when a schema is supplied. The handler context contains the caller's JSON `input`, the provider's
ordinary `settings`, and provider/service identifiers. Secret values are never
included in that context.

```javascript
foxy.service.register({
  id: "text.translate",
  version: 1,
  label: "Text translation",
  description: "Translate a text string.",
  permissions: ["network.request"],
  input: {
    type: "object",
    properties: {text: {type: "string", maxLength: 8192}, targetLanguage: {type: "string"}},
    required: ["text", "targetLanguage"]
  },
  output: {
    type: "object",
    properties: {translatedText: {type: "string"}},
    required: ["translatedText"]
  },
  async handle(context) {
    // Use context.settings and the provider's own capabilities.
    return {translatedText: await performTranslation(context.input.text, context.input.targetLanguage)};
  }
});
```

Callers discover providers with `foxy.services.list("text.translate")` and
invoke an exact provider/version with
`await foxy.services.call(pluginId, serviceId, version, inputObject)`. Discovery
returns provider IDs, versions, labels, descriptions, and schemas—never settings
or credentials. Foxy asks before granting a caller access to a service; the
provider separately uses its own declared/approved hosts and credentials.
Declare `services.invoke` in an App's `permissions` before calling services from
that App. Voice ASR plugins can use the API during callbacks; the same per-service
approval is requested on first use.

### Keyboard Text Input Modes

A service can opt into the keyboard's capture workflow by declaring `inputModes`.
Each mode becomes a pill in the **Text processing** toolbar button's long-press
menu and an entry in the toolbar action picker. Foxy
remembers the last selected mode. Add **Text processing** in the toolbar editor
if an existing custom toolbar does not include it.

```javascript
foxy.service.register({
  id: "text.tone",
  version: 1,
  label: "Adjust tone",
  inputModes: [{
    id: "formal",
    label: "Formal",
    input: {tone: "formal"},
    inputField: "text",
    outputField: "rewrittenText"
  }],
  input: {
    type: "object",
    properties: {text: {type: "string", maxLength: 8192}, tone: {type: "string"}},
    required: ["text", "tone"]
  },
  output: {
    type: "object",
    properties: {rewrittenText: {type: "string", maxLength: 8192}},
    required: ["rewrittenText"]
  },
  async handle(context) {
    return {rewrittenText: await rewrite(context.input.text, context.input.tone)};
  }
});
```

`id` is unique within the service. `input` contains fixed request parameters;
Foxy inserts the captured text into `inputField` (default `"text"`) and extracts
the result from `outputField` (default `"text"`). Mapped fields must be strings
when schemas are supplied, and all required parameters must be provided.
Providers can register up to 32 modes per service. Input is limited to the
service field's `maxLength` or 8192 UTF-16 code units, whichever is smaller;
results are limited to 8192 code units. An empty result is treated as a failure.
An explicit `inputModes: []` disables keyboard exposure. For compatibility,
`text.translate` v1 without this metadata uses the provider's `defaultTarget`
select options when available, falling back to an English mode using
`{text, targetLanguage: "English"}` and `{translatedText}`.

Tap a mode to begin capturing confirmed text. Candidate commits, punctuation,
literal text, clipboard pastes, and final voice results append to the capture;
the host editor keeps the source underlined as composing text. Backspace edits
the capture when Rime has no pending composition. Confirm any pending Rime
candidate before starting or ending capture. Enter inserts a newline during
capture instead of performing the host editor's send action.

Tap the active control again to stop capture and call the provider once. The
returned text replaces the source in the composing region. Tap **Insert result**,
Space, or Enter to confirm; typing the next ordinary character also confirms
the preview before continuing. Backspace can edit the preview. Long-press offers
**Keep original**; tapping during processing cancels the request and resumes
editing. Failures preserve the editable source. An overflowing commit ends
capture and inserts the entire original text without truncation. Hiding the
keyboard preserves the current text and cancels pending work. Changing editors
or moving the cursor outside the composing region invalidates late responses.

To pin a mode to a toolbar button, set its `action` to
`service.<pluginId>/<serviceId>/<modeId>`. For example, the Bilibili plugin provides
this English translation action.

```json
{"type":"app","action":"service.bilibili-translate/text.translate/english"}
```

The toolbar editor offers separate icons for idle, capturing input, processing,
and confirming the result. In toolbar JSON these are `icon`, `activeIcon`,
`processingIcon`, and `resultIcon`, respectively. Each unconfigured state uses
its own built-in icon; an idle or capture icon does not replace later states.
This applies to the **Text processing** button and buttons pinned to a mode.

Generic toolbar actions are `toggle_text_service` (last selected mode),
`confirm_text_service`, and `cancel_text_service` (insert the source unchanged). The user's explicit
selection invokes the provider directly; network access still uses that
provider's declared permissions, credentials, and host approvals. No plugin
editor permissions are needed for a service input mode.

## HTTP Requests

```javascript
const responseText = await foxy.http.request({
  url: "https://api.example.com/v1/action",
  method: "POST",
  credential: "apiKey",
  authHeader: "Authorization",
  authPrefix: "Bearer ",
  headers: {"Content-Type": "application/json"},
  body: JSON.stringify({query: "hello"})
});

const response = JSON.parse(responseText);
// {status: 200, ok: true, headers: {...}, body: "..."}
```

Supported methods are `GET`, `POST`, `PUT`, `PATCH`, and `DELETE`. `credential` is optional; when set, the secret must be a declared and configured secret field. `authUsername`, when present, sends HTTP Basic auth using that username and the stored `credential` secret instead of `authPrefix + secret`. `bodyBase64` sends a raw binary request body, and `responseBase64: true` returns the response body as Base64 (useful for media transfers). `Content-Type` is interpreted as the request body media type; other transport-controlled or sensitive headers are rejected. Non-2xx responses return `ok: false` and the response body. Redirects are disabled. HTTP and WebSocket calls in one plugin runtime share an in-memory cookie jar.

The legacy `foxy.http.post(url, secretField, body, headersJson = "{}")` remains available to existing voice plugins. It always sends a JSON POST with Bearer authentication and rejects non-2xx responses.

## Streaming HTTP / SSE

For a buffered OpenAI-compatible reply, pass `aiEventStream: true` to `foxy.http.request`. On a successful `text/event-stream` response, Foxy returns the collected body through the terminal event, including `[DONE]` or `response.completed`, even when the connection stays open. The option defaults to `false`.

`foxy.http.stream(options)` returns a stream ID immediately. Each SSE event is delivered as `(streamId, event, data)`; non-SSE responses are delivered one line at a time with event `"line"`.

```javascript
let streamId = null;
let output = "";

foxy.http.onChunk(async (id, event, data) => {
  if (id !== streamId) return;
  output += data;
  await foxy.ui.dialog.setValue("result", output);
});
foxy.http.onEnd(id => {
  if (id === streamId) foxy.ui.dialog.setLoading(false);
});
foxy.http.onError((id, message) => {
  if (id === streamId) foxy.ui.dialog.setError(message);
});

streamId = foxy.http.stream({
  url: "https://api.example.com/v1/stream",
  method: "POST",
  credential: "apiKey",
  headers: {"Accept": "text/event-stream", "Content-Type": "application/json"},
  body: JSON.stringify({prompt: "hello"})
});

// Cancel from a button or app close handler.
foxy.http.cancelStream(streamId);
```

SSE `event:` and `data:` fields are parsed; multiple `data:` lines are joined with newline. The stream is HTTPS-only, uses the same host approval and `network.request` permission as ordinary HTTP, and is cancelled when the plugin App closes. Chunk callbacks are awaited sequentially to provide backpressure.

## WebSocket

Ordinary Apps and voice plugins can use the same host WebSocket transport:

```javascript
foxy.websocket.onMessage((socketId, text) => {});
foxy.websocket.onBinary((socketId, base64) => {});
foxy.websocket.onError((socketId, message) => {});
foxy.websocket.onClose((socketId, expected) => {});

const socketId = foxy.websocket.connect(
  "wss://api.example.com/socket",
  "apiKey",
  "Authorization",
  "Bearer ",
  "{}"
);
await foxy.websocket.waitOpen(socketId);
foxy.websocket.send(socketId, JSON.stringify({subscribe: true}));
foxy.websocket.sendBinary(socketId, base64Payload);
// Insert a stored secret into one JSON string value without revealing it to JS.
foxy.websocket.sendWithSecret(socketId, "apiKey", "__API_KEY__", JSON.stringify({key: "__API_KEY__"}));
foxy.websocket.close(socketId);
```

`connect(url, secretField, authHeader = "Authorization", authPrefix = "Bearer ", headersJson = "{}", authUsername = null)` returns an opaque socket ID. Pass an empty secret field for an unauthenticated or pre-signed URL; when `authUsername` is provided, the connection sends HTTP Basic auth using that username and the stored secret. `sendGzipFrame(socketId, prefixBase64, payloadBase64)` sends `prefix + 4-byte big-endian compressed length + gzip(payload)` as a binary frame. Binary frame size is bounded. The connection uses WSS, no redirects, the plugin's declared/approved host list, and `network.request` permission.

`sendWithSecret(socketId, secretField, marker, jsonText)` sends a JSON text frame after replacing the one quoted JSON string value equal to `marker` with the stored secret. The secret is loaded and substituted natively and is never returned to JavaScript. The marker must occur exactly once in the text and must be encoded as a JSON string value.

WebSocket handlers are registered once per JS runtime. `onClose` receives `expected = true` for a plugin-requested close.

## Editor APIs

```javascript
const selection = await foxy.editor.getSelection();
const documentText = await foxy.editor.getText();
await foxy.editor.setComposition("temporary result");
await foxy.editor.commit("inserted result");
await foxy.editor.clearComposition();
```

`getSelection()` and `getText()` require their respective read permissions. `setComposition` / `clearComposition` require `editor.composition`; `commit` requires `editor.commit`. Text inputs are bounded by the host.

## Voice ASR Feature

`voice.asr` is a separate feature from `js.*` Apps. Declare it in `features`; `sampleRate` is clamped to 8,000-48,000 Hz. Foxy supplies mono signed 16-bit little-endian PCM at that rate. Keep plugin files self-contained: imports, `require`, browser APIs, and arbitrary network APIs are not available.

```javascript
foxy.plugin.register({
  id: "example-asr",
  name: "Example ASR",
  version: "1.0.0",
  hosts: ["speech.example.com"],
  features: [{type: "voice.asr", id: "recognizer", label: "Example ASR", sampleRate: 16000}],
  configure(ui) { ui.secret("apiKey", "API key"); },
  async start(context) {},
  async audio(context) {},
  async stop(context) {},
  onMessage(event) {}
});
```

Foxy invokes plugin callbacks serially in one QuickJS session; methods may be async:

1. `start(context)` runs once per recognition session. Context includes ordinary settings, `sampleRate`, and unique `taskId`. Return a string handle; it is passed as `context.socket` to later callbacks. A non-network engine can return a sentinel such as `"single"`.
2. `audio(context)` runs for each PCM chunk. Context includes Base64 `pcm`, `sampleRate`, `taskId`, and `socket`. Streaming engines forward each chunk; single-request engines may buffer only with a strict size/duration limit.
3. `onMessage({socket, message})` handles WebSocket text frames; binary frames arrive as `{socket, binaryBase64}`.
4. `stop(context)` runs after queued audio is delivered. Send the provider finish frame or submit buffered audio.

Callbacks can return actions:

```javascript
{ready: true}
{partial: "recognized so far"}
{final: "completed phrase"}
{error: "recognition failed"}
{ended: true}
```

Actions can be combined, such as `{final: "hello", ended: true}`. The same events can be emitted through `foxy.voice.ready()`, `partial(text)`, `final(text)`, `error(message)`, and `ended()`. Returning `{error: message}` aborts the session; returning `{ended: true}` finishes it.

The following is a transport skeleton; replace provider frames and response parsing with the provider's documented protocol:

```javascript
async start(context) {
  const socket = foxy.websocket.connect(context.endpoint, "apiKey");
  await foxy.websocket.waitOpen(socket);
  await foxy.websocket.send(socket, JSON.stringify({type: "start", sample_rate: context.sampleRate}));
  return socket;
},
async audio(context) {
  foxy.websocket.sendBinary(context.socket, context.pcm);
},
async stop(context) {
  foxy.websocket.send(context.socket, JSON.stringify({type: "finish"}));
},
onMessage(event) {
  const packet = JSON.parse(event.message);
  if (packet.type === "partial") return {partial: packet.text};
  if (packet.type === "final") return {final: packet.text, ended: true};
  if (packet.type === "error") return {error: packet.message};
  return {};
}
```

Voice callback wait limits are 10 seconds for `start`, 3 seconds for `audio`, 30 seconds for `onMessage`, and 35 seconds for `stop`. Plugin service calls have a 24-second total deadline, including approval prompts, and provider execution has a 20-second deadline. Audio and incoming frame queues are bounded. Keep callback work short and bounded; translation services should only be called for final results rather than every partial. A voice plugin can return the source text on translation failure to ensure recognition still completes.

## Utility APIs

These namespaces are provided to plugin runtimes that need them:

- `foxy.crypto.hmacSha1Base64(secretField, message)` returns Base64(HMAC-SHA1(message, secret)). The secret is read natively and never returned.
- `foxy.audio.wavBase64(pcmBase64, sampleRate)` wraps mono 16-bit PCM in a WAV container; it does not resample.
- `foxy.binary.utf8Base64(text)`, `base64Utf8(base64)`, `byteLength(base64)`, `readUInt8(base64, offset)`, `readInt32BE(base64, offset)`, `sliceBase64(base64, offset, length)`, and `gunzipUtf8(base64)` support bounded binary protocols.

## Security And Runtime Limits

- Hostnames must be exact entries in `hosts` and separately approved by the user. HTTP/SSE can request approval for a declared host at runtime; WebSocket callers should `await foxy.websocket.authorize(...)` first. For clipboard sync providers, `endpointSettings` identifies user-configured endpoint fields so Foxy can request explicit approval for those exact hosts; endpoint settings never grant access silently or approve undeclared hosts without the user's approval.
- Credentials must reference a declared `ui.secret` field. Do not put secrets in URLs, ordinary settings, headers, plugin source, or protocol message bodies.
- Sensitive headers, transport-owned headers, and header values containing line breaks are rejected. `Content-Type` is interpreted as the request-body media type.
- Plugin source is limited to 2 MiB; each QuickJS runtime has a 16 MiB memory limit. Synchronous script evaluation is limited to 1.5 seconds. Use async host APIs for network I/O.
- HTTP request bodies are limited to 1 MB and responses to 2 MB. WebSocket frames and binary helper inputs are bounded.
- Plugin updates retain ordinary settings and secrets only for still-declared fields. Keep setting IDs stable when meanings do not change.
- Throwing/rejecting from a callback fails that operation. Catch only errors the plugin can recover from.

## Example Plugins

- [Clipboard Sync](clipboard-sync/clipboard-sync.js): managed background clipboard sync provider with multiple profile slots, SyncClipboard/OneClip/ClipCascade/KDE Connect adapters, local-network TLS discovery, media limits, and localized plugin/app labels.
- [LLM Assistant](llm-assistant/llm-assistant.js): plugin-owned declarative UI, multiple provider settings, API credentials, editor composition, confirm, and clear.
- [Qwen ASR](qwen-asr/qwen-asr.js): WebSocket recognition, bounded single-request mode, provider response parsing, optional final-text translation.
- [Doubao ASR](doubao-asr/doubao-asr.js): V3 secret-backed handshake and gzip binary frames, with optional final-text translation. Legacy V2 credentials in request bodies are intentionally unsupported.
- [Baidu Real-time ASR](baidu-realtime-asr/baidu-realtime-asr.js): documented WebSocket PCM streaming API with encrypted API Key injection into its START frame.
- [Tencent ASR](tencent-asr/tencent-asr.js): URL signing via `foxy.crypto`, bounded audio backlog, server-side punctuation filtering.
- [Tencent Translate](tencent-translate/tencent-translate.js): real-time speech translation using a signed WebSocket endpoint.
- [Bilibili Translate](bilibili-translate/bilibili-translate.js): text translation through Bilibili's Index-Translate OpenAI-compatible endpoint.

`bilibili-translate` registers `text.translate` v1; Baidu, Tencent, Doubao, and Qwen ASR
can call it after final recognition results when translation is enabled in their
settings. When there is exactly one matching provider, its plugin ID is selected
automatically; if multiple providers are installed, enter the provider ID. Each
ASR plugin can keep the recognized source text if translation fails.
