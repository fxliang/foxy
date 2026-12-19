# LLM Assistant App

This example registers the plugin-owned app command `js.llm_assistant` and the `text.assist` v1 text service. Import the JavaScript file from Foxy's plugin settings, approve the declared API hosts, then use the app command or the toolbar text processing modes.

The plugin includes DeepSeek, OpenAI, and Qwen, and supports up to 20 custom OpenAI-compatible services. Each service has its own URL, model, secret field, and independent OpenCode compatibility and Responses API options. Foxy encrypts secret fields and injects them into requests by credential alias; JavaScript only passes the alias and cannot read the key value.

To add a service, open the plugin settings, open **Provider**, and choose **Add…**. Enter a name, then fill in its HTTPS base URL, model, and API key, and save the settings. The name appears in both the settings provider list and the assistant's provider dropdown. Foxy appends `/chat/completions` by default, or `/responses` when **Responses API** is enabled. Foxy asks you to approve a new host before connecting.

Select a custom provider to edit its name or connection settings. **Delete selected entry** removes that provider's settings and key when you save; cancelling the settings dialog discards pending additions, edits, and deletions. A reused slot starts with empty connection settings and a fresh key field.

Import version 1.7 as a plugin update to retain existing settings and keys. For gateways that keep SSE connections open after completion, also update Foxy to a build supporting `aiEventStream`. The add/delete controls require a Foxy build with managed select options (`labelKey`). On older builds, select a numbered slot and fill in its name, URL, model, and key. Named slots still appear in the assistant's dropdown.

The two per-provider options are independent and off by default. **Responses API** switches the endpoint and payload/response format from Chat Completions to `/responses`. **OpenCode compatibility** adds OpenCode client-identification headers and enables streaming with the `bash`/`read` placeholder tools. With both enabled, the plugin sends Responses API-formatted tools and collects Responses API text-delta events; with only OpenCode compatibility enabled, it uses streamed Chat Completions.

The app owns its prompts, provider selection, request body, response parsing, and button behavior. Foxy provides the host authorization prompt, approved-host HTTPS transport, declarative dialog surface, editor selection access, composing text, and commit/clear operations.

All four tasks request plain text for direct insertion. Common Markdown formatting is also converted to plain text before composing or inserting the result, preserving the content, URLs, and code text.

The **Text processing** toolbar button's long-press menu offers **Answer**, **Polish**, **Proofread**, and **Change tone**. Select a mode, type or paste text, and tap the active button again to process it. The result appears as composing text; use **Insert result**, Space, or Enter to confirm. Failures keep the source editable. If your toolbar does not have **Text processing**, add it in the toolbar editor, or pin one of the four LLM Assistant modes directly to a button.

Text processing buttons reserve long-press for the built-in menu so mode selection and the current processing controls remain accessible. The toolbar editor shows this as a fixed action, including on buttons pinned to a mode; custom long-press actions cannot replace it.

Toolbar modes use the provider selected in the plugin settings, including its saved URL, model, and key. Choose and configure that provider before using a mode. Services use Foxy's credential injection and host approval; they do not need the dialog app's editor or credential-list permissions. Foxy builds without the service API can continue using the original dialog app.

For example, this toolbar action starts the polishing mode:

```json
{"type":"app","action":"service.llm-assistant/text.assist/polish"}
```

The other mode IDs are `short`, `proofread`, and `tone`. Other plugins can call the same service with `await foxy.services.call("llm-assistant", "text.assist", 1, {text: "Draft text", purpose: "polish"})`; it returns `{text: "Processed text"}`. Service input and output text are limited to 8192 UTF-16 code units by Foxy, and oversized results fail without truncation.

In layout JSON, invoke the app with:

```json
{"type":"app","command":"js.llm_assistant"}
```

Run the plugin regression checks with `node --test plugins/llm-assistant/llm-assistant.test.mjs`.
