// 翻译引擎设置页
var PRESETS = [
  { label: "智谱 GLM-4.7-Flash（免费）", name: "智谱 GLM-4.7-Flash", site: "https://open.bigmodel.cn/",
    base: "https://open.bigmodel.cn/api/paas/v4", model: "glm-4.7-flash", format: "openai", auth: "bearer",
    concurrency: 1, extra: '{"thinking": {"type": "disabled"}}' },
  { label: "DeepSeek", name: "DeepSeek", site: "https://platform.deepseek.com/",
    base: "https://api.deepseek.com", model: "deepseek-flash", format: "openai", auth: "bearer", concurrency: 3 },
  { label: "硅基流动", name: "硅基流动", site: "https://cloud.siliconflow.cn/",
    base: "https://api.siliconflow.cn/v1", model: "", format: "openai", auth: "bearer", concurrency: 3 },
  { label: "阿里云百炼（通义千问）", name: "通义千问", site: "https://bailian.console.aliyun.com/",
    base: "https://dashscope.aliyuncs.com/compatible-mode/v1", model: "qwen-plus", format: "openai", auth: "bearer", concurrency: 3 },
  { label: "Kimi", name: "Kimi", site: "https://platform.moonshot.cn/",
    base: "https://api.moonshot.cn/v1", model: "", format: "openai", auth: "bearer", concurrency: 3 },
  { label: "OpenRouter", name: "OpenRouter", site: "https://openrouter.ai/",
    base: "https://openrouter.ai/api/v1", model: "", format: "openai", auth: "bearer", concurrency: 3 },
  { label: "OpenAI", name: "OpenAI", site: "https://platform.openai.com/",
    base: "https://api.openai.com/v1", model: "", format: "openai", auth: "bearer", concurrency: 3, json: "on" },
  { label: "Claude（Anthropic）", name: "Claude", site: "https://console.anthropic.com/",
    base: "https://api.anthropic.com", model: "claude-haiku-5-5", format: "anthropic", auth: "x-api-key", concurrency: 3 },
  { label: "Ollama（本机）", name: "Ollama 本机", site: "https://ollama.com/",
    base: "http://localhost:11434/v1", model: "", format: "openai", auth: "none", concurrency: 1 },
  { label: "空白自定义", name: "", site: "", base: "", model: "", format: "openai", auth: "bearer", concurrency: 3 }
];

var $ = function (id) { return document.getElementById(id); };
var state = { profiles: [], activeProfile: "offline" };
var selected = null; // 选中的配置 id，或 "offline"

function uid() { return "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

function load(cb) {
  chrome.storage.local.get({ profiles: [], activeProfile: "offline" }, function (st) {
    state = st;
    cb && cb();
  });
}
function persist(cb) { chrome.storage.local.set({ profiles: state.profiles, activeProfile: state.activeProfile }, cb); }

function activeLabel() {
  if (state.activeProfile === "offline") return "Chrome 离线模型";
  if (state.activeProfile === "browser") return "浏览器翻译";
  var p = state.profiles.find(function (x) { return x.id === state.activeProfile; });
  return p ? p.name + (p.model ? "（" + p.model + "）" : "") : "Chrome 离线模型";
}

function renderList() {
  var ul = $("plist");
  ul.innerHTML = "";
  var items = [{ id: "offline", name: "Chrome 离线模型", note: "免费 · 不出本机" },
               { id: "browser", name: "浏览器翻译", note: "交给“翻译此页”或翻译插件" }].concat(state.profiles);
  items.forEach(function (p) {
    var li = document.createElement("li");
    if (p.id === selected) li.className = "sel";
    var av = document.createElement("div");
    av.className = "avatar";
    av.textContent = (p.name || "?").trim().charAt(0).toUpperCase();
    var nm = document.createElement("div");
    nm.className = "name";
    nm.textContent = p.name || "（未命名）";
    nm.title = p.note || "";
    li.appendChild(av); li.appendChild(nm);
    if (p.id === state.activeProfile) {
      var tag = document.createElement("span");
      tag.className = "tag"; tag.textContent = "使用中";
      li.appendChild(tag);
    }
    li.addEventListener("click", function () { select(p.id); });
    ul.appendChild(li);
  });
  $("activeName").textContent = activeLabel();
}

function fill(p) {
  $("f_name").value = p.name || "";
  $("f_note").value = p.note || "";
  $("f_site").value = p.site || "";
  $("f_key").value = p.key || "";
  $("f_base").value = p.base || "";
  $("f_model").value = p.model || "";
  $("f_format").value = p.format || "openai";
  $("f_full").checked = !!p.full;
  $("f_auth").value = p.auth || (p.format === "anthropic" ? "x-api-key" : "bearer");
  $("f_conc").value = p.concurrency || 3;
  $("f_temp").value = p.temperature == null ? 0.3 : p.temperature;
  $("f_json").value = p.json || "on";
  $("f_extra").value = p.extra || "";
  $("f_prompt").value = p.prompt || "";
  updatePreview();
}

function readForm() {
  return {
    id: selected && selected !== "offline" && selected !== "browser" && selected !== "new" ? selected : uid(),
    name: $("f_name").value.trim(),
    note: $("f_note").value.trim(),
    site: $("f_site").value.trim(),
    key: $("f_key").value.trim(),
    base: $("f_base").value.trim(),
    model: $("f_model").value.trim(),
    format: $("f_format").value,
    full: $("f_full").checked,
    auth: $("f_auth").value,
    concurrency: Math.max(1, Math.min(10, parseInt($("f_conc").value, 10) || 1)),
    temperature: parseFloat($("f_temp").value),
    json: $("f_json").value,
    extra: $("f_extra").value.trim(),
    prompt: $("f_prompt").value.trim()
  };
}

function select(id) {
  selected = id;
  setMsg("");
  var fixed = id === "offline" || id === "browser";
  $("offlineCard").style.display = id === "offline" ? "block" : "none";
  $("browserCard").style.display = id === "browser" ? "block" : "none";
  $("editor").style.display = fixed ? "none" : "block";
  if (!fixed) {
    var p = state.profiles.find(function (x) { return x.id === id; });
    $("editorTitle").textContent = p ? "编辑配置" : "新建配置";
    $("delBtn").style.display = p ? "" : "none";
    fill(p || PRESETS[0]);
  }
  renderList();
}

function setMsg(text, cls) { var m = $("msg"); m.textContent = text; m.className = "msg " + (cls || ""); }

function updatePreview() {
  var p = readForm();
  if (!p.base) { $("urlPreview").textContent = ""; return; }
  var base = p.base.replace(/\/+$/, "");
  var url = p.full ? base : (p.format === "anthropic"
    ? base.replace(/\/v1\/messages$/, "").replace(/\/v1$/, "") + "/v1/messages"
    : base.replace(/\/chat\/completions$/, "") + "/chat/completions");
  $("urlPreview").textContent = "实际请求：" + url;
}

function validate(p, needModel) {
  if (!p.name) return "请填写名称";
  if (!/^https?:\/\//.test(p.base)) return "请求地址要以 https:// 或 http:// 开头";
  if (needModel && !p.model) return "请填写模型（可点“获取模型列表”）";
  if (p.extra) { try { JSON.parse(p.extra); } catch (e) { return "“额外请求参数”不是合法的 JSON"; } }
  return null;
}

// 访问接口前向浏览器申请这个网址的权限（必须在点击里直接调用）
function withPermission(p, cb) {
  var origin;
  try { origin = new URL(p.base).origin; } catch (e) { return setMsg("请求地址格式不对", "bad"); }
  chrome.permissions.request({ origins: [origin + "/*"] }, function (ok) {
    if (!ok) return setMsg("需要允许插件访问 " + origin + " 才能使用这个接口。", "bad");
    cb();
  });
}

function save(andUse) {
  var p = readForm();
  var err = validate(p, true);
  if (err) return setMsg(err, "bad");
  withPermission(p, function () {
    var i = state.profiles.findIndex(function (x) { return x.id === p.id; });
    if (i >= 0) state.profiles[i] = p; else state.profiles.push(p);
    if (andUse) state.activeProfile = p.id;
    selected = p.id;
    persist(function () {
      setMsg(andUse ? "已保存并启用。已打开的 RYM 页面会自动刷新。" : "已保存。", "ok");
      $("editorTitle").textContent = "编辑配置";
      $("delBtn").style.display = "";
      renderList();
    });
  });
}

// ---------- 事件 ----------
PRESETS.forEach(function (pr) {
  var b = document.createElement("button");
  b.type = "button";
  b.textContent = pr.label;
  b.addEventListener("click", function () {
    var cur = readForm();
    fill(Object.assign({}, pr, { key: cur.key, note: cur.note }));
    setMsg(pr.base ? "已填入“" + pr.label + "”的设置，填上 API Key 后保存即可。" : "");
  });
  $("presets").appendChild(b);
});

$("addBtn").addEventListener("click", function () { select("new"); });
$("saveBtn").addEventListener("click", function () { save(false); });
$("saveUseBtn").addEventListener("click", function () { save(true); });
$("useOffline").addEventListener("click", function () {
  state.activeProfile = "offline";
  persist(function () { renderList(); });
});
$("useBrowser").addEventListener("click", function () {
  state.activeProfile = "browser";
  persist(function () { renderList(); });
});
$("delBtn").addEventListener("click", function () {
  var i = state.profiles.findIndex(function (x) { return x.id === selected; });
  if (i < 0) return;
  if (!confirm("删除配置“" + state.profiles[i].name + "”？")) return;
  if (state.activeProfile === selected) state.activeProfile = "offline";
  state.profiles.splice(i, 1);
  persist(function () { select("offline"); });
});
$("toggleKey").addEventListener("click", function () {
  var k = $("f_key");
  k.type = k.type === "password" ? "text" : "password";
  this.textContent = k.type === "password" ? "显示" : "隐藏";
});
$("openSite").addEventListener("click", function () {
  var u = $("f_site").value.trim();
  if (/^https?:\/\//.test(u)) chrome.tabs.create({ url: u });
  else setMsg("没有填写官网链接。", "bad");
});
$("testBtn").addEventListener("click", function () {
  var p = readForm();
  var err = validate(p, true);
  if (err) return setMsg(err, "bad");
  withPermission(p, function () {
    setMsg("测试中…");
    chrome.runtime.sendMessage({ type: "rymzh-llm-test", profile: p }, function (res) {
      if (chrome.runtime.lastError || !res) return setMsg("测试失败：插件后台没有响应。", "bad");
      if (res.ok) setMsg("可以用！耗时 " + (res.data.ms / 1000).toFixed(1) + " 秒\n试译：" + res.data.text, "ok");
      else setMsg("测试失败：" + res.data, "bad");
    });
  });
});
$("fetchModels").addEventListener("click", function () {
  var p = readForm();
  if (!/^https?:\/\//.test(p.base)) return setMsg("先填写请求地址", "bad");
  withPermission(p, function () {
    setMsg("正在获取模型列表…");
    chrome.runtime.sendMessage({ type: "rymzh-llm-models", profile: p }, function (res) {
      if (chrome.runtime.lastError || !res) return setMsg("获取失败：插件后台没有响应。", "bad");
      if (!res.ok) return setMsg("获取失败：" + res.data, "bad");
      var dl = $("modelList"); dl.innerHTML = "";
      res.data.forEach(function (m) { var o = document.createElement("option"); o.value = m; dl.appendChild(o); });
      setMsg("找到 " + res.data.length + " 个模型，点“模型”输入框即可选择。", "ok");
      $("f_model").focus();
    });
  });
});
["f_base", "f_full", "f_format"].forEach(function (id) {
  $(id).addEventListener("input", updatePreview);
  $(id).addEventListener("change", updatePreview);
});
$("f_format").addEventListener("change", function () {
  $("f_auth").value = this.value === "anthropic" ? "x-api-key" : "bearer";
});

load(function () {
  var start = state.activeProfile !== "offline" ? state.activeProfile : (state.profiles[0] ? state.profiles[0].id : "new");
  if (start === "browser") start = "browser";
  if (location.hash === "#new") start = "new";
  select(start);
});
