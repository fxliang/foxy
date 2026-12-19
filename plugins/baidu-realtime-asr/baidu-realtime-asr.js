const HOST = "vop.baidu.com";
const SECRET_MARKER = "__FOXY_BAIDU_APPKEY_SECRET__";
const TRANSLATION_SERVICE_ID = "text.translate";
const TRANSLATION_SERVICE_VERSION = 1;
const TRANSLATION_TARGETS = ["Chinese", "English", "Japanese", "Korean", "French", "German", "Spanish"];

const STRINGS = {
  en: {
    name: "Baidu Real-time ASR",
    appId: "App ID",
    appIdDescription: "The App ID from your Baidu Speech application.",
    appKey: "API Key",
    appKeyDescription: "Stored encrypted by Foxy; inserted into the START frame without exposing it to plugin JavaScript.",
    model: "Recognition model",
    customModel: "Custom language model ID",
    customModelDescription: "Optional lm_id from Baidu's Speech self-training platform.",
    cuid: "Client ID",
    cuidDescription: "Optional stable client ID for Baidu usage statistics. A random ID is used when blank.",
    user: "Dialect user field",
    userDescription: "Required by Baidu model 15376; any non-empty value is accepted.",
    translate: "Translate final result",
    translationProvider: "Translation service provider",
    translationProviderDescription: "Select an installed plugin providing text.translate v1. A single provider is selected automatically.",
    translationTarget: "Translation target language",
    translationFallback: "Keep source text if translation fails",
    translationServiceMissing: "Baidu ASR: install a plugin providing text.translate v1",
    translationProviderAmbiguous: "Baidu ASR: select a text.translate provider in plugin settings",
    translationFailed: "Baidu ASR translation failed: %1",
    authError: "Baidu rejected this request (-3004). Check that App ID and API Key are from the same Speech application (use API Key, not Secret Key), that the selected dev_pid is enabled for the application, and that the App ID has not exceeded its QPS limit."
  },
  "zh-CN": {
    name: "百度实时语音识别",
    appId: "App ID",
    appIdDescription: "百度语音应用的 App ID。",
    appKey: "API Key",
    appKeyDescription: "由 Foxy 加密保存；发送 START 帧时由原生网络层注入，不暴露给插件 JavaScript。",
    model: "识别模型",
    customModel: "自训练模型 ID",
    customModelDescription: "可选，填写百度语音自训练平台上线模型的 lm_id。",
    cuid: "客户端标识",
    cuidDescription: "可选，用于百度用量统计；留空时每次识别生成随机标识。",
    user: "方言模型 user 字段",
    userDescription: "选择 15376 多方言模型时必填，值可任意填写。",
    translate: "翻译最终识别结果",
    translationProvider: "翻译服务提供方",
    translationProviderDescription: "选择已安装且提供 text.translate v1 的插件；只有一个提供方时会自动选择。",
    translationTarget: "翻译目标语言",
    translationFallback: "翻译失败时保留原文",
    translationServiceMissing: "百度语音识别：请安装提供 text.translate v1 的插件",
    translationProviderAmbiguous: "百度语音识别：请在插件设置中选择一个 text.translate 服务提供方",
    translationFailed: "百度语音识别翻译失败：%1",
    authError: "百度拒绝了本次请求（-3004）。请确认 App ID 与 API Key 来自同一个语音应用（这里应填 API Key，不是 Secret Key）；所选 dev_pid 已在应用中开通；并检查该 App ID 是否超过 QPS 限额。"
  },
  "zh-TW": {
    name: "百度即時語音辨識",
    appId: "App ID",
    appIdDescription: "百度語音應用的 App ID。",
    appKey: "API Key",
    appKeyDescription: "由 Foxy 加密儲存；發送 START 幀時由原生網路層注入，不暴露給外掛 JavaScript。",
    model: "辨識模型",
    customModel: "自訓練模型 ID",
    customModelDescription: "選填，填寫百度語音自訓練平台上線模型的 lm_id。",
    cuid: "用戶端標識",
    cuidDescription: "選填，用於百度用量統計；留空時每次辨識產生隨機標識。",
    user: "方言模型 user 欄位",
    userDescription: "選擇 15376 多方言模型時必填，值可任意填寫。",
    translate: "翻譯最終辨識結果",
    translationProvider: "翻譯服務提供者",
    translationProviderDescription: "選擇已安裝且提供 text.translate v1 的外掛；只有一個提供者時會自動選擇。",
    translationTarget: "翻譯目標語言",
    translationFallback: "翻譯失敗時保留原文",
    translationServiceMissing: "百度語音辨識：請安裝提供 text.translate v1 的外掛",
    translationProviderAmbiguous: "百度語音辨識：請在外掛設定中選擇一個 text.translate 服務提供者",
    translationFailed: "百度語音辨識翻譯失敗：%1",
    authError: "百度拒絕了本次請求（-3004）。請確認 App ID 與 API Key 來自同一個語音應用（此處應填 API Key，不是 Secret Key）；所選 dev_pid 已在應用中開通；並檢查該 App ID 是否超過 QPS 限額。"
  }
};

function stringsFor(locale) {
  const tag = String(locale || "en").toLowerCase().replace(/_/g, "-");
  if (tag.includes("hant") || tag.startsWith("zh-tw") || tag.startsWith("zh-hk") || tag.startsWith("zh-mo")) {
    return STRINGS["zh-TW"];
  }
  if (tag.startsWith("zh")) return STRINGS["zh-CN"];
  return STRINGS.en;
}

function localizedLabel(key) {
  return {
    en: STRINGS.en[key],
    "zh-CN": STRINGS["zh-CN"][key],
    "zh-TW": STRINGS["zh-TW"][key]
  };
}

function randomId() {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, ch => {
    const value = Math.floor(Math.random() * 16);
    return (ch === "x" ? value : (value & 3) | 8).toString(16);
  });
}

let state = newSessionState();

function newSessionState() {
  return {
    ending: false,
    translationEnabled: false,
    translationProvider: "",
    translationTarget: "English",
    translationFallback: true
  };
}

function setting(context, key) {
  const value = context[key];
  return value === undefined || value === null ? "" : String(value).trim();
}

function resolveTranslationProvider(context, t) {
  const services = foxy.services.list(TRANSLATION_SERVICE_ID).filter(item =>
    item.serviceId === TRANSLATION_SERVICE_ID && item.version === TRANSLATION_SERVICE_VERSION);
  let provider = setting(context, "translationProvider");
  if (!provider) {
    if (services.length === 1) provider = services[0].pluginId;
    else if (services.length > 1) throw new Error(t.translationProviderAmbiguous);
  }
  if (!provider || !services.some(item => item.pluginId === provider)) {
    throw new Error(t.translationServiceMissing + (provider ? " (" + provider + ")" : ""));
  }
  return provider;
}

async function translateFinal(text, t) {
  const source = String(text || "").trim();
  if (!source || !state.translationEnabled) return source ? {final: source} : {};
  try {
    const result = await foxy.services.call(
      state.translationProvider,
      TRANSLATION_SERVICE_ID,
      TRANSLATION_SERVICE_VERSION,
      {text: source, targetLanguage: state.translationTarget}
    );
    const translated = String(result && result.translatedText || "").trim();
    if (!translated) throw new Error("empty translation result");
    return {final: translated};
  } catch (error) {
    if (state.translationFallback) return {final: source};
    return {error: String(t.translationFailed).replace("%1", error && (error.message || error) || error)};
  }
}

foxy.plugin.register({
  id: "baidu-realtime-asr",
  name: stringsFor(foxy.locale).name,
  names: localizedLabel("name"),
  version: "1.1.0",
  hosts: [HOST],
  features: [{type: "voice.asr", id: "baidu-realtime-asr", label: stringsFor(foxy.locale).name, labels: localizedLabel("name"), sampleRate: 16000}],
  configure(ui, locale) {
    const t = stringsFor(locale);
    ui.text("appId", t.appId, "", {description: t.appIdDescription});
    ui.secret("appKey", t.appKey, {description: t.appKeyDescription});
    ui.select("devPid", t.model, [
      {label: "普通话 · 弱标点 (1537)", value: "1537"},
      {label: "普通话 · 加强标点 (15372)", value: "15372"},
      {label: "中文多方言 (15376)", value: "15376"},
      {label: "英语 · 无标点 (1737)", value: "1737"},
      {label: "英语 · 加强标点 (17372)", value: "17372"}
    ], "15372");
    ui.text("lmId", t.customModel, "", {description: t.customModelDescription});
    ui.text("cuid", t.cuid, "", {description: t.cuidDescription});
    ui.text("user", t.user, "", {description: t.userDescription, visibleWhen: {key: "devPid", value: "15376"}});
    ui.switch("translationEnabled", t.translate, false);
    ui.serviceSelect("translationProvider", t.translationProvider, TRANSLATION_SERVICE_ID, TRANSLATION_SERVICE_VERSION, "", {
      visibleWhen: {key: "translationEnabled", value: "true"},
      description: t.translationProviderDescription
    });
    ui.select("translationTarget", t.translationTarget, TRANSLATION_TARGETS, "English", {
      visibleWhen: {key: "translationEnabled", value: "true"}
    });
    ui.switch("translationFallback", t.translationFallback, true, {
      visibleWhen: {key: "translationEnabled", value: "true"}
    });
  },
  async start(context) {
    state = newSessionState();
    state.translationEnabled = context.translationEnabled === "true";
    state.translationFallback = context.translationFallback !== "false";
    const preferredTarget = setting(context, "translationTarget");
    state.translationTarget = TRANSLATION_TARGETS.indexOf(preferredTarget) !== -1 ? preferredTarget : "English";
    const t = stringsFor(foxy.locale);
    if (state.translationEnabled) state.translationProvider = resolveTranslationProvider(context, t);

    const appId = String(context.appId || "").trim();
    if (!/^\d+$/.test(appId)) throw new Error("Enter a valid Baidu Speech App ID");
    const devPid = Number(context.devPid || "15372");
    if (![1537, 15372, 15376, 1737, 17372].includes(devPid)) throw new Error("Unsupported Baidu recognition model");
    const cuid = String(context.cuid || "").trim() || "foxy-" + randomId();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(cuid)) throw new Error("Client ID must contain only letters, numbers, '-' or '_'");
    if (devPid === 15376 && !String(context.user || "").trim()) {
      throw new Error("The Baidu multi-dialect model requires the user field");
    }

    await foxy.websocket.authorize(HOST);
    const socket = foxy.websocket.connect(
      "wss://" + HOST + "/realtime_asr?sn=" + encodeURIComponent(randomId()),
      ""
    );
    await foxy.websocket.waitOpen(socket);

    const data = {
      appid: Number(appId),
      appkey: SECRET_MARKER,
      dev_pid: devPid,
      cuid: cuid,
      format: "pcm",
      sample: 16000
    };
    const lmId = String(context.lmId || "").trim();
    if (lmId) {
      if (!/^\d+$/.test(lmId)) throw new Error("Custom language model ID must be numeric");
      data.lm_id = Number(lmId);
    }
    if (devPid === 15376) data.user = String(context.user).trim();

    // API Key is substituted by Foxy's native transport and is never exposed
    // to this JavaScript runtime or plugin logs.
    foxy.websocket.sendWithSecret(socket, "appKey", SECRET_MARKER, JSON.stringify({type: "START", data: data}));
    foxy.voice.ready();
    return socket;
  },
  async audio(context) {
    if (state.ending) return;
    const bytes = foxy.binary.byteLength(context.pcm);
    if (bytes === 0) return;
    if (bytes % 2 !== 0) throw new Error("Baidu ASR requires 16-bit PCM audio");
    foxy.websocket.sendBinary(context.socket, context.pcm);
  },
  async stop(context) {
    if (state.ending) return;
    state.ending = true;
    foxy.websocket.send(context.socket, JSON.stringify({type: "FINISH"}));
  },
  async onMessage(event) {
    if (!event.message) return {};
    let packet;
    try {
      packet = JSON.parse(event.message);
    } catch (_) {
      return {};
    }
    if (packet.type === "HEARTBEAT") return {};
    const code = Number(packet.err_no || 0);
    if (code !== 0) {
      if (code === -3004) return {error: stringsFor(foxy.locale).authError};
      return {error: "Baidu ASR " + code + ": " + String(packet.err_msg || "recognition failed")};
    }
    const result = String(packet.result || "").trim();
    if (packet.type === "MID_TEXT") return result ? {partial: result} : {};
    if (packet.type === "FIN_TEXT") return await translateFinal(result, stringsFor(foxy.locale));
    return {};
  }
});
