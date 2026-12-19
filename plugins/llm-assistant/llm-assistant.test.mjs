import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("./llm-assistant.js", import.meta.url), "utf8");

function loadPlugin({settings = {}, secrets = [], locale = "zh-CN", legacy = false, serviceOnly = false, response,
  streamEvents, streamError} = {}) {
  const saved = {...settings};
  const fields = [];
  const requests = [];
  const hosts = [];
  const compositions = [];
  const commits = [];
  let plugin;
  let app;
  let service;
  const ui = {
    select(key, label, options, defaultValue, extra = {}) {
      fields.push({key, label, options, defaultValue, ...extra, type: "select"});
    },
    text(key, label, defaultValue, extra = {}) {
      fields.push({key, label, defaultValue, ...extra, type: "text"});
    },
    secret(key, label, extra = {}) {
      fields.push({key, label, ...extra, type: "secret"});
    },
    switch(key, label, defaultValue, extra = {}) {
      fields.push({key, label, defaultValue, ...extra, type: "switch"});
    },
    dialog: {show: spec => ({dialog: spec})}
  };
  const foxy = {
    locale,
    plugin: {register: definition => { plugin = definition; }},
    app: {register: definition => { app = definition; }},
    ui,
    editor: {
      getSelection: async () => "selected text",
      setComposition: async text => { compositions.push(text); },
      clearComposition: async () => { compositions.push(""); },
      commit: async text => { commits.push(text); }
    },
    http: {
      request: async request => {
        requests.push(request);
        if (response instanceof Error) throw response;
        if (response) return JSON.stringify(response);
        const bodyOptions = JSON.parse(request.body);
        if (bodyOptions.stream) {
          if (streamError) throw streamError;
          const events = streamEvents || [
            bodyOptions.input
              ? {event: "response.output_text.delta", data: JSON.stringify({type: "response.output_text.delta", delta: " result "})}
              : {event: "message", data: JSON.stringify({choices: [{delta: {content: " result "}}]})},
            {event: "message", data: "[DONE]"}
          ];
          const body = events.map(event =>
            (event.event && event.event !== "message" ? "event: " + event.event + "\n" : "") + "data: " + event.data
          ).join("\n\n") + "\n\n";
          return JSON.stringify({ok: true, status: 200, headers: {"Content-Type": "text/event-stream"}, body});
        }
        if (bodyOptions.input) {
          return JSON.stringify({
            ok: true,
            body: JSON.stringify({output_text: " result "})
          });
        }
        return JSON.stringify({
          ok: true,
          body: JSON.stringify({choices: [{message: {content: " result "}}]})
        });
      }
    }
  };
  if (!legacy) {
    foxy.service = {register: definition => { service = definition; }};
    foxy.settings = {set: async (key, value) => { saved[key] = value; }};
    foxy.websocket = {authorize: async host => { hosts.push(host); return true; }};
  }
  if (serviceOnly) {
    delete foxy.editor;
    delete foxy.settings;
  }
  vm.runInNewContext(source, {foxy});
  plugin.configure(ui, locale);
  return {
    plugin, app, service, fields, saved, requests, hosts, compositions, commits,
    invokeService: input => service.handle({input, settings: saved}),
    invoke: (event, values = {}) => app.onOpen({
      event, values, settings: saved, configuredSecrets: secrets
    })
  };
}

function node(result, id) {
  function visit(item) {
    if (item.id === id) return item;
    for (const child of item.children || []) {
      const found = visit(child);
      if (found) return found;
    }
  }
  return visit(result.dialog.layout);
}

function title(result) {
  return result.dialog.layout.children[0].text;
}

function options(result) {
  // Normalize values created in the plugin's separate JS context.
  return JSON.parse(JSON.stringify(node(result, "provider").options));
}

function withAnswer(content, extra = {}) {
  return loadPlugin({
    secrets: ["deepseekKey"],
    response: {ok: true, body: JSON.stringify({choices: [{message: {content}}]})},
    ...extra
  });
}

async function assertAnswer(content, expected) {
  const runtime = withAnswer(content);
  await runtime.invoke("send", {provider: "deepseek", purpose: "short", input: "question"});
  assert.deepEqual(runtime.compositions, [expected]);
  await runtime.invoke("confirm", {provider: "deepseek", purpose: "short"});
  assert.deepEqual(runtime.commits, [expected]);
}

const builtinOptions = [
  {value: "deepseek", label: "DeepSeek"},
  {value: "openai", label: "OpenAI"},
  {value: "qwen", label: "通义千问 / Qwen"}
];

test("existing provider fields, defaults, command and permissions remain compatible", () => {
  const {plugin, app, fields} = loadPlugin();
  assert.equal(plugin.id, "llm-assistant");
  assert.equal(plugin.version, "1.7");
  assert.equal(app.id, "llm_assistant");
  assert.deepEqual(Array.from(app.permissions), [
    "editor.read_selection", "editor.composition", "editor.commit", "network.request", "credentials.list"
  ]);
  assert.equal(fields.find(field => field.key === "defaultProvider").defaultValue, "deepseek");
  assert.equal(fields.find(field => field.key === "defaultPurpose").defaultValue, "short");
  for (const [id, url, model] of [
    ["deepseek", "https://api.deepseek.com", "deepseek-flash"],
    ["openai", "https://api.openai.com/v1", "gpt-4o-mini"],
    ["qwen", "https://dashscope.aliyuncs.com/compatible-mode/v1", "qwen-plus"]
  ]) {
    assert.equal(fields.find(field => field.key === id + "Url").defaultValue, url);
    assert.equal(fields.find(field => field.key === id + "Model").defaultValue, model);
    const compatibility = fields.find(field => field.key === id + "OpenCodeCompat");
    assert.equal(compatibility.type, "switch");
    assert.equal(compatibility.defaultValue, false);
    assert.equal(compatibility.visibleWhen.value, id);
    const responsesApi = fields.find(field => field.key === id + "ResponsesApi");
    assert.equal(responsesApi.type, "switch");
    assert.equal(responsesApi.defaultValue, false);
    assert.equal(responsesApi.visibleWhen.value, id);
    assert.equal(fields.find(field => field.key === id + "Key").type, "secret");
  }
  const selector = fields.find(field => field.key === "defaultProvider");
  assert.deepEqual(JSON.parse(JSON.stringify(selector.options.slice(0, 3))), builtinOptions);
  assert.equal(new Set(fields.map(field => field.key)).size, fields.length);
  for (const option of selector.options.slice(3)) {
    assert.ok(option.label); // Fallback for Foxy versions without labelKey support.
    assert.equal(option.labelKey, option.value + "Name");
    const name = fields.find(field => field.key === option.labelKey);
    assert.equal(name.type, "text");
    assert.equal(name.visibleWhen.key, "defaultProvider");
    assert.equal(name.visibleWhen.value, option.value);
    const compatibility = fields.find(field => field.key === option.value + "OpenCodeCompat");
    assert.equal(compatibility.type, "switch");
    assert.equal(compatibility.defaultValue, false);
    assert.equal(compatibility.visibleWhen.value, option.value);
    const responsesApi = fields.find(field => field.key === option.value + "ResponsesApi");
    assert.equal(responsesApi.type, "switch");
    assert.equal(responsesApi.defaultValue, false);
    assert.equal(responsesApi.visibleWhen.value, option.value);
    assert.equal(fields.find(field => field.key === option.value + "Key").type, "secret");
  }
});

test("OpenCode compatibility sends client headers and tools and assembles streamed content", async () => {
  const runtime = loadPlugin({
    settings: {deepseekOpenCodeCompat: true},
    secrets: ["deepseekKey"],
    streamEvents: [
      {data: JSON.stringify({choices: [{delta: {content: "# Streamed "}}]})},
      {data: JSON.stringify({choices: [{delta: {content: "**answer**"}}]})},
      {data: "[DONE]"}
    ]
  });
  await runtime.invoke("send", {provider: "deepseek", purpose: "short", input: "question"});
  const request = runtime.requests[0];
  const body = JSON.parse(request.body);
  assert.equal(request.credential, "deepseekKey");
  assert.equal(request.url, "https://api.deepseek.com/chat/completions");
  assert.equal(request.headers["User-Agent"], "opencode/2.3.2");
  assert.equal(request.headers["x-opencode-client"], "cli");
  assert.match(request.headers["x-opencode-session"], /^ses_[a-f0-9]{26}$/);
  assert.match(request.headers["x-opencode-request"], /^msg_[a-f0-9]{26}$/);
  assert.equal(request.headers.Accept, "application/json, text/event-stream");
  assert.equal(body.model, "deepseek-flash");
  assert.equal(body.stream, true);
  assert.deepEqual(JSON.parse(JSON.stringify(body.tools.map(tool => tool.function.name))), ["bash", "read"]);
  assert.ok(body.tools.every(tool => tool.function.description.includes("Never call this tool")));
  assert.equal(body.input, undefined);
  assert.equal(body.messages[1].content, "question");
  assert.deepEqual(runtime.compositions, ["Streamed answer"]);
});

test("OpenCode mode supports string settings and is shared by toolbar services", async () => {
  const runtime = loadPlugin({
    serviceOnly: true,
    settings: {
      defaultProvider: "custom1",
      custom1Name: "Gateway",
      custom1OpenCodeCompat: "true",
      custom1ResponsesApi: true,
      custom1Url: "https://gateway.example/v1",
      custom1Model: "chat-model"
    },
    streamEvents: [{
      event: "response.output_text.delta",
      data: JSON.stringify({type: "response.output_text.delta", delta: "**toolbar result**"})
    }]
  });
  assert.deepEqual(JSON.parse(JSON.stringify(await runtime.invokeService({text: "draft", purpose: "polish"}))), {
    text: "toolbar result"
  });
  assert.equal(runtime.requests[0].url, "https://gateway.example/v1/responses");
  assert.equal(runtime.requests[0].credential, "custom1Key");
  const body = JSON.parse(runtime.requests[0].body);
  assert.equal(body.stream, true);
  assert.equal(runtime.requests[0].aiEventStream, true);
  assert.match(body.instructions, /plain text|纯文本|純文字/i);
  assert.equal(body.input, "draft");
  assert.equal(body.store, false);
  assert.equal(body.messages, undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(body.tools.map(tool => tool.name))), ["bash", "read"]);
  assert.ok(body.tools.every(tool => tool.function === undefined));
});

test("Responses API uses its endpoint and parses a non-streaming response without OpenCode headers", async () => {
  const runtime = loadPlugin({
    settings: {defaultProvider: "openai", openaiResponsesApi: true},
    secrets: ["openaiKey"],
    response: {
      ok: true,
      status: 200,
      body: JSON.stringify({output: [{
        type: "message",
        content: [{type: "output_text", text: "# Responses API\n**answer**"}]
      }]})
    }
  });
  await runtime.invoke("send", {provider: "openai", purpose: "short", input: "question"});
  const request = runtime.requests[0];
  const body = JSON.parse(request.body);
  assert.equal(request.url, "https://api.openai.com/v1/responses");
  assert.equal(request.credential, "openaiKey");
  assert.equal(request.headers["User-Agent"], undefined);
  assert.equal(body.stream, false);
  assert.equal(body.messages, undefined);
  assert.equal(body.input, "question");
  assert.equal(body.store, false);
  assert.deepEqual(runtime.compositions, ["Responses API\nanswer"]);
});

test("OpenCode Responses mode accepts a buffered Responses API completion", async () => {
  const runtime = loadPlugin({
    settings: {defaultProvider: "openai", openaiResponsesApi: true, openaiOpenCodeCompat: true},
    secrets: ["openaiKey"],
    response: {
      ok: true,
      status: 200,
      body: JSON.stringify({output_text: "# Buffered response\n**answer**"})
    }
  });
  await runtime.invoke("send", {provider: "openai", purpose: "short", input: "question"});
  assert.deepEqual(runtime.compositions, ["Buffered response\nanswer"]);
  assert.equal(JSON.parse(runtime.requests[0].body).stream, true);
});

test("OpenCode stream errors are surfaced without inserting partial text", async () => {
  const runtime = loadPlugin({
    secrets: ["deepseekKey"],
    settings: {deepseekOpenCodeCompat: true},
    streamError: new Error("gateway rejected stream")
  });
  const result = await runtime.invoke("send", {provider: "deepseek", purpose: "short", input: "question"});
  assert.match(title(result), /gateway rejected stream/);
  assert.deepEqual(runtime.compositions, []);
});

test("old saved settings keep their provider, endpoint, model and credential", async () => {
  for (const provider of ["deepseek", "openai", "qwen"]) {
    const runtime = loadPlugin({
      settings: {
        defaultProvider: provider,
        defaultPurpose: "polish",
        [provider + "Url"]: "https://old.example.com/v2/",
        [provider + "Model"]: "saved-model"
      },
      secrets: [provider + "Key"]
    });
    const opened = await runtime.invoke("open");
    assert.deepEqual(options(opened), builtinOptions);
    assert.equal(node(opened, "provider").value, provider);
    assert.equal(node(opened, "purpose").value, "polish");
    assert.equal(node(opened, "input").value, "selected text");
    await runtime.invoke("send", {provider, purpose: "polish", input: "draft"});
    assert.equal(runtime.requests[0].url, "https://old.example.com/v2/chat/completions");
    assert.equal(runtime.requests[0].credential, provider + "Key");
    const body = JSON.parse(runtime.requests[0].body);
    assert.equal(body.model, "saved-model");
    assert.equal(body.stream, false);
    assert.equal(body.tools, undefined);
    assert.deepEqual(JSON.parse(JSON.stringify(runtime.requests[0].headers)), {"Content-Type": "application/json"});
    assert.equal(runtime.saved.defaultProvider, provider);
  }
});

test("unconfigured saved provider still falls back to a configured built-in provider", async () => {
  const runtime = loadPlugin({settings: {defaultProvider: "openai"}, secrets: ["qwenKey"]});
  const opened = await runtime.invoke("open");
  assert.equal(node(opened, "provider").value, "qwen");
  await runtime.invoke("send", {provider: "qwen", purpose: "short", input: "hello"});
  assert.equal(runtime.requests[0].url, "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions");
});

test("named custom providers appear in the list and use independent settings and keys", async () => {
  const runtime = loadPlugin({
    settings: {
      defaultProvider: "custom2",
      custom1Name: "First service",
      custom1Url: "https://one.example.com/v1/",
      custom1Model: "model-one",
      custom2Name: "  我的服务  ",
      custom2Url: "https://two.example.com/api/chat/completions",
      custom2Model: "model-two",
      custom3Name: "   "
    },
    secrets: ["custom1Key", "custom2Key", "custom3Key"]
  });
  const opened = await runtime.invoke("open");
  assert.deepEqual(options(opened), builtinOptions.concat([
    {value: "custom1", label: "First service"},
    {value: "custom2", label: "我的服务"}
  ]));
  assert.equal(node(opened, "provider").value, "custom2");
  assert.ok(runtime.hosts.includes("two.example.com"));
  const sent = await runtime.invoke("send", {provider: "custom2", purpose: "tone", input: "hello"});
  assert.equal(runtime.requests[0].url, "https://two.example.com/api/chat/completions");
  assert.equal(runtime.requests[0].credential, "custom2Key");
  assert.equal(JSON.parse(runtime.requests[0].body).model, "model-two");
  assert.equal(runtime.requests[0].headers["Content-Type"], "application/json");
  assert.equal(runtime.saved.defaultProvider, "custom2");
  assert.deepEqual(runtime.compositions, ["result"]);
  assert.equal(node(sent, "provider").value, "custom2");
  assert.equal(options(sent).at(-1).label, "我的服务");
  await runtime.invoke("confirm", {provider: "custom2", purpose: "tone"});
  assert.deepEqual(runtime.commits, ["result"]);
  const reopened = loadPlugin({settings: runtime.saved, secrets: ["custom2Key"]});
  assert.equal(node(await reopened.invoke("open"), "provider").value, "custom2");
});

test("provider IDs take precedence over another provider's display name", async () => {
  const runtime = loadPlugin({
    settings: {custom1Name: "custom2", custom2Name: "Target", custom2Url: "https://two.example.com", custom2Model: "two"},
    secrets: ["custom2Key"]
  });
  await runtime.invoke("send", {provider: "custom2", input: "hello"});
  assert.equal(runtime.requests[0].credential, "custom2Key");
});

test("missing custom key or configuration keeps the dialog and input available", async () => {
  const noKey = loadPlugin({settings: {custom1Name: "My service"}});
  const missingKey = await noKey.invoke("send", {provider: "custom1", input: "draft"});
  assert.match(title(missingKey), /My service.*API/);
  assert.equal(node(missingKey, "input").value, "draft");
  assert.equal(node(missingKey, "provider").value, "custom1");
  assert.equal(noKey.requests.length, 0);
  for (const extra of [{}, {custom1Model: "model"}, {custom1Url: "https://one.example.com/v1"}]) {
    const incomplete = loadPlugin({settings: {custom1Name: "My service", ...extra}, secrets: ["custom1Key"]});
    const missingConfig = await incomplete.invoke("send", {provider: "custom1", input: "draft"});
    assert.match(title(missingConfig), /My service.*服务配置/);
    assert.equal(node(missingConfig, "input").value, "draft");
    assert.equal(incomplete.requests.length, 0);
  }
});

test("renamed and deleted providers are reflected on the next open", async () => {
  const runtime = loadPlugin({
    settings: {defaultProvider: "custom1", custom1Name: "Before"},
    secrets: ["custom1Key", "openaiKey"]
  });
  assert.equal(options(await runtime.invoke("open")).at(-1).label, "Before");
  runtime.saved.custom1Name = "After";
  assert.equal(options(await runtime.invoke("open")).at(-1).label, "After");
  runtime.saved.custom1Name = "";
  const opened = await runtime.invoke("open");
  assert.deepEqual(options(opened), builtinOptions);
  assert.equal(node(opened, "provider").value, "openai");
});

test("legacy hosts can configure numbered slots without new runtime APIs", async () => {
  const runtime = loadPlugin({
    legacy: true,
    settings: {defaultProvider: "custom1", custom1Name: "Legacy service", custom1Url: "https://one.example.com/v1", custom1Model: "legacy"},
    secrets: ["custom1Key"]
  });
  assert.equal(node(await runtime.invoke("open"), "provider").value, "custom1");
  await runtime.invoke("send", {provider: "custom1", purpose: "short", input: "hello"});
  assert.equal(runtime.requests[0].credential, "custom1Key");
  assert.equal(JSON.parse(runtime.requests[0].body).model, "legacy");
});

test("custom provider remains selected after clear or request failure", async () => {
  const runtime = loadPlugin({
    settings: {defaultProvider: "custom1", custom1Name: "My service", custom1Url: "https://one.example.com", custom1Model: "model"},
    secrets: ["custom1Key"],
    response: new Error("connection failed")
  });
  await runtime.invoke("open");
  const failed = await runtime.invoke("send", {provider: "custom1", purpose: "short", input: "draft"});
  assert.match(title(failed), /connection failed/);
  assert.equal(node(failed, "input").value, "draft");
  assert.equal(node(failed, "provider").value, "custom1");
  const cleared = await runtime.invoke("clear", {provider: "custom1", purpose: "short"});
  assert.equal(node(cleared, "input").value, "");
  assert.equal(node(cleared, "provider").value, "custom1");
});

test("custom names and settings declarations work in every plugin language", () => {
  let keys;
  for (const locale of ["en", "zh-CN", "zh-TW"]) {
    const runtime = loadPlugin({locale});
    const current = runtime.fields.map(field => field.key);
    if (keys) assert.deepEqual(current, keys);
    keys = current;
    assert.ok(runtime.fields.find(field => field.key === "custom1Name").label);
    const compatibility = runtime.fields.find(field => field.key === "deepseekOpenCodeCompat");
    assert.ok(compatibility.label);
    assert.ok(compatibility.description);
    const responsesApi = runtime.fields.find(field => field.key === "deepseekResponsesApi");
    assert.ok(responsesApi.label);
    assert.ok(responsesApi.description);
    assert.equal(runtime.fields.find(field => field.key === "custom20Key").type, "secret");
  }
});

test("every task requests plain text in each supported language without changing the user's input", async () => {
  const input = "# Input\n**original** _text_";
  for (const locale of ["en", "zh-CN", "zh-TW"]) {
    for (const purpose of ["short", "polish", "proofread", "tone"]) {
      const runtime = withAnswer("answer", {locale});
      await runtime.invoke("send", {provider: "deepseek", purpose, input});
      const messages = JSON.parse(runtime.requests[0].body).messages;
      assert.equal(messages[0].role, "system");
      assert.match(messages[0].content, /plain text|纯文本|純文字/);
      assert.match(messages[0].content, /Markdown/);
      assert.deepEqual(messages[1], {role: "user", content: input});
    }
  }
});

test("Markdown headings, emphasis, quotes and lists are converted before preview and insertion", async () => {
  await assertAnswer(
    "# 标题 #\n\n这是**重点**、*强调*、__粗体__、_斜体_和~~删除~~。\n> 引用\n- 项目一\n  * 项目二\n1. 第一项\n2) 第二项\n- [ ] 待办\n- [x] 已完成",
    "标题\n\n这是重点、强调、粗体、斜体和删除。\n引用\n项目一\n项目二\n第一项\n第二项\n待办\n已完成"
  );
  await assertAnswer("***bold italic*** and **bold and *italic***", "bold italic and bold and italic");
  await assertAnswer("Title\n=====\nParagraph\n---\nMore", "Title\n\nParagraph\n\nMore");
});

test("code fences and inline code wrappers are removed while code content is preserved", async () => {
  await assertAnswer(
    "```python\n    # keep this code comment\n    value = snake_case ** 2\n    text = '**literal**'\n````",
    "    # keep this code comment\n    value = snake_case ** 2\n    text = '**literal**'"
  );
  await assertAnswer("Use `snake_case`, `a*b*c`, and ``print(`value`)``.", "Use snake_case, a*b*c, and print(`value`).");
  await assertAnswer("~~~text\n## 标题\n**正文**\n~~~", "标题\n正文");
  await assertAnswer("```markdown\n- **正文**\n```", "正文");
});

test("Markdown links keep their labels and destinations without link syntax", async () => {
  await assertAnswer(
    '[**Site**](https://example.com/a_(b) "Title")\n![Image](https://example.com/image.png)\n<https://example.com/a_b>\n[Reference][docs]\n[docs]: https://example.com/docs "Documentation"',
    "Site (https://example.com/a_(b))\nImage (https://example.com/image.png)\nhttps://example.com/a_b\nReference (https://example.com/docs)"
  );
  await assertAnswer("[https://example.com](https://example.com)", "https://example.com");
});

test("Markdown tables become plain text rows and keep escaped pipes and code cells", async () => {
  await assertAnswer(
    "| **Name** | Value |\n| :--- | ---: |\n| First | `a|b` |\n| Second | one\\|two |",
    "Name\tValue\nFirst\ta|b\nSecond\tone|two"
  );
});

test("ordinary punctuation, identifiers, URLs and escaped literal symbols survive cleanup", async () => {
  const text = "C# 和 #话题，snake_case 和 foo__bar__baz。\n2 * 3 = 6，a*b*c，2**3**2，1 < 2。\n+86 123456，-10，3.14，a | b。\nhttps://example.com/a_b?x=1&y=2#part";
  await assertAnswer(text, text);
  await assertAnswer("\\*literal\\* and \\_name\\_ and \\`tick\\`", "*literal* and _name_ and `tick`");
  await assertAnswer("正文\r\n下一行", "正文\n下一行");
  await assertAnswer("text\u0000 and **bold**", "text\u0000 and bold");
});

test("formatting without text is treated as an empty answer and never inserted", async () => {
  const runtime = withAnswer("```text\n\n```\n---");
  const result = await runtime.invoke("send", {provider: "deepseek", purpose: "short", input: "question"});
  assert.match(title(result), /AI 返回了空内容/);
  assert.deepEqual(runtime.compositions, []);
  await runtime.invoke("confirm", {provider: "deepseek", purpose: "short"});
  assert.deepEqual(runtime.commits, []);
});

test("the text service exposes four localized toolbar modes with bounded text input and output", () => {
  for (const locale of ["en", "zh-CN", "zh-TW"]) {
    const runtime = loadPlugin({locale});
    const service = runtime.service;
    assert.equal(service.id, "text.assist");
    assert.equal(service.version, 1);
    assert.equal(service.label, runtime.plugin.name);
    assert.ok(service.description);
    assert.deepEqual(Array.from(service.permissions), ["network.request"]);
    const modes = JSON.parse(JSON.stringify(service.inputModes));
    assert.deepEqual(modes.map(mode => mode.id), ["short", "polish", "proofread", "tone"]);
    assert.deepEqual(modes.map(mode => mode.label), Array.from(runtime.fields.find(field => field.key === "defaultPurpose").options, option => option.label));
    for (const mode of modes) {
      assert.deepEqual(mode.input, {purpose: mode.id});
      assert.equal(mode.outputField, "text");
    }
    assert.equal(service.input.properties.text.maxLength, 8192);
    assert.deepEqual(Array.from(service.input.required), ["text", "purpose"]);
    assert.equal(service.output.properties.text.maxLength, 8192);
    assert.deepEqual(Array.from(service.output.required), ["text"]);
  }
});

test("each service mode shares the dialog request and plain text result without editor or credential-list APIs", async () => {
  for (const locale of ["en", "zh-CN", "zh-TW"]) {
    for (const purpose of ["short", "polish", "proofread", "tone"]) {
      const settings = {defaultProvider: "openai", defaultPurpose: "short"};
      const input = "original text";
      const service = withAnswer("# Result\n**processed text**", {settings, locale, serviceOnly: true});
      const result = await service.invokeService({text: input, purpose});
      assert.deepEqual(JSON.parse(JSON.stringify(result)), {text: "Result\nprocessed text"});
      assert.deepEqual(service.compositions, []);
      assert.deepEqual(service.commits, []);
      assert.deepEqual(service.hosts, []);
      assert.deepEqual(service.saved, settings);
      assert.equal(service.requests[0].credential, "openaiKey");
      assert.equal(service.requests[0].url, "https://api.openai.com/v1/chat/completions");

      const dialog = withAnswer("# Result\n**processed text**", {settings, locale, secrets: ["openaiKey"]});
      await dialog.invoke("send", {provider: "openai", purpose, input});
      assert.deepEqual(JSON.parse(service.requests[0].body), JSON.parse(dialog.requests[0].body));
      assert.equal(result.text, dialog.compositions[0]);
    }
  }
});

test("toolbar services use saved custom provider endpoints, models and independent credential aliases", async () => {
  const runtime = withAnswer("**answer**", {
    serviceOnly: true,
    settings: {
      defaultProvider: "custom2",
      custom1Name: "First",
      custom2Name: "Second",
      custom2Url: "https://custom.example.com/v2/",
      custom2Model: "custom-model"
    }
  });
  assert.equal((await runtime.invokeService({text: "question", purpose: "short"})).text, "answer");
  assert.equal(runtime.requests[0].url, "https://custom.example.com/v2/chat/completions");
  assert.equal(runtime.requests[0].credential, "custom2Key");
  assert.equal(JSON.parse(runtime.requests[0].body).model, "custom-model");
});

test("service errors reject the call instead of returning error text for insertion", async () => {
  for (const input of [{text: "", purpose: "short"}, {text: "  \n ", purpose: "polish"}, {text: "draft", purpose: "unknown"}]) {
    const runtime = withAnswer("answer", {serviceOnly: true});
    await assert.rejects(runtime.invokeService(input), /请先输入文本|不支持的用途/);
    assert.equal(runtime.requests.length, 0);
    assert.deepEqual(runtime.compositions, []);
  }
  const incomplete = withAnswer("answer", {serviceOnly: true, settings: {defaultProvider: "custom1", custom1Name: "My service"}});
  await assert.rejects(incomplete.invokeService({text: "draft", purpose: "polish"}), /My service.*服务配置/);
  assert.equal(incomplete.requests.length, 0);

  const failed = withAnswer("answer", {serviceOnly: true, response: new Error("Credential is not configured")});
  await assert.rejects(failed.invokeService({text: "draft", purpose: "polish"}), /Credential is not configured/);
  const empty = withAnswer("```text\n\n```", {serviceOnly: true});
  await assert.rejects(empty.invokeService({text: "draft", purpose: "polish"}), /AI 返回了空内容/);
  const http = loadPlugin({serviceOnly: true, response: {ok: false, status: 503, body: "Unavailable"}});
  await assert.rejects(http.invokeService({text: "draft", purpose: "polish"}), /HTTP 503 Unavailable/);
});

test("older Foxy runtimes without service registration can still open and use the dialog app", async () => {
  const runtime = withAnswer("**answer**", {legacy: true});
  assert.equal(runtime.service, undefined);
  assert.equal(node(await runtime.invoke("open"), "provider").value, "deepseek");
  await runtime.invoke("send", {provider: "deepseek", purpose: "short", input: "question"});
  assert.deepEqual(runtime.compositions, ["answer"]);
});
