// 后台：按“翻译引擎设置”里的配置调用大模型接口。
// 配置和 API Key 只保存在本机的 chrome.storage.local，不会同步到其他设备。

var PROMPTS = {
  para:
    "你是专业的音乐评论翻译。把用户给的 JSON 里 t 数组中的每一段英文（或其他外语）翻译成自然流畅的简体中文，" +
    "保留原文的语气和口语感。艺人名、乐队名、专辑名、歌曲名、厂牌名、人名保持原文，不要翻译也不要加注释。" +
    "音乐流派名翻成中文乐迷常用的叫法。逐段对应，不合并不拆分。",
  title:
    "你是音乐翻译。把用户给的 JSON 里 t 数组中的每个歌曲名翻译成简体中文，意译为主，简短自然，像中文乐迷会用的译名。" +
    "专有名词（人名、地名）可音译或保留原文。不要加引号和解释。"
};
var OUTPUT_RULE = "只输出 JSON：{\"t\": [译文1, 译文2, ...]}，数组长度必须与输入相同，不要输出其他任何内容。";

function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

function trimBase(u) { return String(u || "").trim().replace(/\/+$/, ""); }

function endpoint(p, kind) {
  var base = trimBase(p.base);
  if (kind === "chat" && p.full) return base;
  if (p.format === "anthropic") {
    var root = base.replace(/\/v1\/messages$/, "").replace(/\/v1$/, "");
    return root + (kind === "chat" ? "/v1/messages" : "/v1/models");
  }
  base = base.replace(/\/chat\/completions$/, "");
  return base + (kind === "chat" ? "/chat/completions" : "/models");
}

function headers(p) {
  var h = { "Content-Type": "application/json" };
  var key = (p.key || "").trim();
  var auth = p.auth || (p.format === "anthropic" ? "x-api-key" : "bearer");
  if (key && auth === "bearer") h["Authorization"] = "Bearer " + key;
  if (key && auth === "x-api-key") h["x-api-key"] = key;
  if (key && auth === "api-key") h["api-key"] = key;
  if (p.format === "anthropic") h["anthropic-version"] = "2023-06-01";
  return h;
}

function parseExtra(p) {
  if (!p.extra || !String(p.extra).trim()) return {};
  try { return JSON.parse(p.extra); } catch (e) { throw new Error("“额外请求参数”不是合法的 JSON"); }
}

async function getActiveProfile() {
  var st = await chrome.storage.local.get({ profiles: [], activeProfile: "offline" });
  return st.profiles.find(function (x) { return x.id === st.activeProfile; }) || null;
}

async function chat(p, texts, kind) {
  if (!p) throw new Error("没有可用的翻译配置");
  var system = (PROMPTS[kind] || PROMPTS.para) +
    (p.prompt && p.prompt.trim() ? "\n附加要求：" + p.prompt.trim() : "") + "\n" + OUTPUT_RULE;
  var user = JSON.stringify({ t: texts });
  var temp = p.temperature === "" || p.temperature == null ? 0.3 : Number(p.temperature);
  var body;
  if (p.format === "anthropic") {
    body = { model: p.model, max_tokens: 8192, temperature: temp, system: system,
             messages: [{ role: "user", content: user }] };
  } else {
    body = { model: p.model, temperature: temp,
             messages: [{ role: "system", content: system }, { role: "user", content: user }] };
    if (p.json !== "off") body.response_format = { type: "json_object" };
  }
  Object.assign(body, parseExtra(p));

  var url = endpoint(p, "chat"), res;
  for (var attempt = 0; attempt < 4; attempt++) {
    res = await fetch(url, { method: "POST", headers: headers(p), body: JSON.stringify(body) });
    if (res.status === 400 && body.response_format) { delete body.response_format; continue; } // 有的服务不支持 JSON 模式
    if (res.status !== 429 && res.status < 500) break;
    await sleep(2000 * (attempt + 1)); // 免费版常有频率限制，稍等重试
  }
  if (!res.ok) {
    var errText = "";
    try { errText = (await res.text()).slice(0, 300); } catch (e) {}
    throw new Error("接口返回 " + res.status + "：" + errText);
  }
  var data = await res.json();
  var content = p.format === "anthropic"
    ? (data.content || []).filter(function (c) { return c.type === "text"; }).map(function (c) { return c.text; }).join("")
    : (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || "";
  content = String(content).replace(/<think>[\s\S]*?<\/think>/g, "");
  var m = content.match(/\{[\s\S]*\}/);
  var parsed;
  try { parsed = JSON.parse(m ? m[0] : content); } catch (e) { throw new Error("模型没有按格式返回：" + content.slice(0, 120)); }
  var out = parsed.t || parsed.translations || parsed.result;
  if (!Array.isArray(out) || out.length !== texts.length) throw new Error("返回的译文条数不对");
  return out.map(function (x) { return String(x); });
}

async function listModels(p) {
  var res = await fetch(endpoint(p, "models"), { headers: headers(p) });
  if (!res.ok) throw new Error("接口返回 " + res.status + "：" + (await res.text()).slice(0, 200));
  var data = await res.json();
  var arr = data.data || data.models || [];
  return arr.map(function (m) { return typeof m === "string" ? m : (m.id || m.name); }).filter(Boolean).sort();
}

chrome.runtime.onMessage.addListener(function (msg, sender, reply) {
  if (!msg) return;
  var job = null;
  if (msg.type === "rymzh-llm") {
    job = getActiveProfile().then(function (p) { return chat(p, msg.texts, msg.kind); });
  } else if (msg.type === "rymzh-llm-test") {
    var t0 = Date.now();
    job = chat(msg.profile, ["Rate Your Music is a collaborative music database where fans rate and review albums."], "para")
      .then(function (out) { return { text: out[0], ms: Date.now() - t0 }; });
  } else if (msg.type === "rymzh-llm-models") {
    job = listModels(msg.profile);
  }
  if (!job) return;
  job.then(
    function (data) { reply({ ok: true, data: data }); },
    function (err) { reply({ ok: false, data: String((err && err.message) || err) }); }
  );
  return true; // 异步回复
});
