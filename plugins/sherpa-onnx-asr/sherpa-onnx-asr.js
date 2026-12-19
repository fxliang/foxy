const DEFAULT_ENDPOINT = "ws://127.0.0.1:8765/v1/asr";
const STRINGS = {
  en: {
    name: "sherpa-onnx Server",
    endpoint: "Server WebSocket endpoint",
    endpointDescription: "Use a declared host, for example ws://127.0.0.1:8765/v1/asr.",
    silenceMs: "Silence timeout (ms)",
    silenceDescription: "Used by the server's offline VAD mode.",
    speakerModelName: "Speaker model name",
    speakerModelDescription: "Optional filename hint for server-side speaker verification.",
    speakerThreshold: "Speaker threshold",
    speakerThresholdDescription: "Set to 0 to disable speaker verification."
  },
  "zh-CN": {
    name: "sherpa-onnx 语音服务器",
    endpoint: "服务端 WebSocket 地址",
    endpointDescription: "请使用已声明的主机，例如 ws://127.0.0.1:8765/v1/asr。",
    silenceMs: "静音超时（毫秒）",
    silenceDescription: "离线 VAD 模式使用的静音切句时间。",
    speakerModelName: "声纹模型名称",
    speakerModelDescription: "可选，用于服务端声纹校验的文件名提示。",
    speakerThreshold: "声纹阈值",
    speakerThresholdDescription: "设为 0 关闭声纹校验。"
  },
  "zh-TW": {
    name: "sherpa-onnx 語音伺服器",
    endpoint: "伺服器 WebSocket 位址",
    endpointDescription: "請使用已宣告的主機，例如 ws://127.0.0.1:8765/v1/asr。",
    silenceMs: "靜音逾時（毫秒）",
    silenceDescription: "離線 VAD 模式使用的靜音分句時間。",
    speakerModelName: "聲紋模型名稱",
    speakerModelDescription: "可選，用於伺服器端聲紋驗證的檔名提示。",
    speakerThreshold: "聲紋閾值",
    speakerThresholdDescription: "設為 0 停用聲紋驗證。"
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

function setting(context, key, fallback) {
  const value = context[key];
  return value == null || value === "" ? fallback : String(value);
}

function endpointHost(endpoint) {
  const match = String(endpoint || "").trim().match(/^wss?:\/\/(\[[^\]]+\]|[^\/?#:]+)(?::\d+)?(?:[\/?#]|$)/i);
  if (!match) throw new Error("Invalid WebSocket endpoint");
  const host = match[1];
  return host.charAt(0) === "[" ? host.slice(1, -1).toLowerCase() : host.toLowerCase();
}

// Foxy supplies signed 16-bit little-endian mono PCM. The server expects
// little-endian IEEE-754 float samples, so convert each sample explicitly.
function pcm16ToFloat32Base64(base64) {
  const size = foxy.binary.byteLength(base64);
  if (size % 2 !== 0) throw new Error("Invalid PCM16 audio chunk");
  const bytes = [];
  for (let offset = 0; offset < size; offset += 2) {
    const lo = foxy.binary.readUInt8(base64, offset);
    const hi = foxy.binary.readUInt8(base64, offset + 1);
    let sample = lo | (hi << 8);
    if (sample & 0x8000) sample -= 0x10000;
    const value = sample / 32768;
    const bits = float32Bits(value);
    bytes.push(bits & 0xff, (bits >>> 8) & 0xff, (bits >>> 16) & 0xff, (bits >>> 24) & 0xff);
  }
  return bytesToBase64(bytes);
}

function float32Bits(value) {
  if (value === 0) return 0;
  const sign = value < 0 ? 0x80000000 : 0;
  let absolute = Math.abs(value);
  let exponent = Math.floor(Math.log(absolute) / Math.LN2);
  let mantissa;
  if (exponent < -126) {
    mantissa = Math.round(absolute / Math.pow(2, -149));
    return sign | mantissa;
  }
  exponent += 127;
  mantissa = Math.round((absolute / Math.pow(2, exponent - 127) - 1) * 8388608);
  if (mantissa >= 8388608) {
    mantissa = 0;
    exponent++;
  }
  return sign | (exponent << 23) | mantissa;
}

function bytesToBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let output = "";
  for (let i = 0; i < binary.length; i += 3) {
    const a = binary.charCodeAt(i);
    const hasB = i + 1 < binary.length;
    const hasC = i + 2 < binary.length;
    const b = hasB ? binary.charCodeAt(i + 1) : 0;
    const c = hasC ? binary.charCodeAt(i + 2) : 0;
    output += chars[a >> 2];
    output += chars[((a & 3) << 4) | (b >> 4)];
    output += hasB ? chars[((b & 15) << 2) | (c >> 6)] : "=";
    output += hasC ? chars[c & 63] : "=";
  }
  return output;
}

let state = {ending: false};

foxy.plugin.register({
  id: "sherpa-onnx-asr",
  name: stringsFor(foxy.locale).name,
  names: localizedLabel("name"),
  version: "1.0.2",
  hosts: ["127.0.0.1", "localhost"],
  features: [{type: "voice.asr", id: "sherpa-onnx-asr", label: stringsFor(foxy.locale).name, labels: localizedLabel("name"), sampleRate: 16000}],
  configure(ui, locale) {
    const t = stringsFor(locale);
    ui.text("endpoint", t.endpoint, DEFAULT_ENDPOINT, {description: t.endpointDescription});
    ui.number("silenceMs", t.silenceMs, "3000", {description: t.silenceDescription});
    ui.text("speakerModelName", t.speakerModelName, "", {description: t.speakerModelDescription});
    ui.number("speakerThreshold", t.speakerThreshold, "0", {description: t.speakerThresholdDescription});
  },
  async start(context) {
    state = {ending: false};
    const endpoint = setting(context, "endpoint", DEFAULT_ENDPOINT);
    // Authorization is keyed by hostname; the connection API receives the full URL.
    await foxy.websocket.authorize(endpointHost(endpoint));
    const socket = foxy.websocket.connect(endpoint, "");
    await foxy.websocket.waitOpen(socket);
    const start = {
      type: "start",
      sampleRate: Number(context.sampleRate) || 16000,
      silenceMs: Number(setting(context, "silenceMs", "3000")) || 3000
    };
    const speakerModelName = setting(context, "speakerModelName", "");
    const speakerThreshold = Number(setting(context, "speakerThreshold", "0"));
    if (speakerModelName) start.speakerModelName = speakerModelName;
    if (speakerThreshold > 0) start.speakerThreshold = speakerThreshold;
    await foxy.websocket.send(socket, JSON.stringify(start));
    return socket;
  },
  async audio(context) {
    if (state.ending) return;
    await foxy.websocket.sendBinary(context.socket, pcm16ToFloat32Base64(context.pcm));
  },
  async stop(context) {
    if (state.ending) return;
    state.ending = true;
    await foxy.websocket.send(context.socket, JSON.stringify({type: "end"}));
  },
  onMessage(event) {
    if (!event.message) return {};
    let packet;
    try {
      packet = JSON.parse(event.message);
    } catch (_) {
      return {error: "Invalid response from sherpa-onnx server"};
    }
    if (packet.type === "ready") return {ready: true};
    if (packet.type === "partial") return packet.text ? {partial: packet.text} : {};
    if (packet.type === "final") return packet.text ? {final: packet.text} : {};
    if (packet.type === "error") return {error: packet.message || "sherpa-onnx recognition failed"};
    if (packet.type === "ended") return {ended: true};
    return {};
  }
});
