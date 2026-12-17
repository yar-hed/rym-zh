// 正文翻译 + 歌名补中文
// 引擎：填了大模型 API key（DeepSeek 等）就用大模型；否则用 Chrome 内置离线翻译模型。
(function () {
  "use strict";

  var BLOCK_SEL = ".rendered_text";
  // 歌名和专辑名（发行名）
  // RYM 链接有相对路径（/release/...）和完整网址两种写法；只认路径开头，避免误伤 /recommendations/xxx/release/
  function hrefSel(paths) {
    return paths.map(function (p) { return "a[href^='/" + p + "'], a[href*='rateyourmusic.com/" + p + "']"; }).join(", ");
  }
  var TITLE_SEL = "a.song, .tracklist_title, a.album, " + hrefSel(["song/", "release/"]);
  var BLOCK_TAGS = /^(P|DIV|LI|UL|OL|BLOCKQUOTE|H[1-6]|TABLE|TR|TD|SECTION)$/;
  var LANG_NAME = { en: "英文", ja: "日文", ko: "韩文" };
  var displayNames = null;
  try { displayNames = new Intl.DisplayNames(["zh-CN"], { type: "language" }); } catch (e) {}
  function langName(l) { return LANG_NAME[l] || (displayNames && displayNames.of(l)) || l; }

  // 评论（乐评、留言）所在的区域；其他正文（流派介绍、艺人简介、片单说明）算“介绍”
  var REVIEW_SEL = "[class*='review'], [class*='comment'], .msg_body";
  var settings = { enabled: true, paragraphs: true, titles: true };
  // 翻译引擎：值为配置对象，null 表示 Chrome 离线模型（介绍、评论、歌名目前共用同一个引擎）
  var engines = { intro: null, review: null };
  function isLLM(use) { return !!engines[use]; }
  var status = "checking";      // 给弹窗看的状态
  var langStatus = {};          // Chrome 离线模型：语言 -> availability

  // ============ 与 bridge.js（Chrome 离线模型）通信 ============
  var seq = 0, waiting = {};
  window.addEventListener("message", function (e) {
    if (e.source !== window || !e.data) return;
    if (e.data.__rymzh === "res" && waiting[e.data.id]) {
      var w = waiting[e.data.id]; delete waiting[e.data.id];
      e.data.ok ? w.resolve(e.data.data) : w.reject(new Error(e.data.data));
    } else if (e.data.__rymzh === "progress" && fab && e.data.loaded < 1) {
      setButton("正在下载翻译模型（" + langName(e.data.src) + "）… " + Math.round((e.data.loaded || 0) * 100) + "%", true);
    }
  });
  function call(cmd, text, src) {
    return new Promise(function (resolve, reject) {
      var id = "r" + (++seq);
      waiting[id] = { resolve: resolve, reject: reject };
      window.postMessage({ __rymzh: "req", id: id, cmd: cmd, text: text, src: src || "en" }, location.origin);
    });
  }

  // ============ 大模型（后台 background.js） ============
  function llm(texts, kind, profileId) {
    return new Promise(function (resolve, reject) {
      chrome.runtime.sendMessage({ type: "rymzh-llm", texts: texts, kind: kind, profileId: profileId }, function (res) {
        if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
        res && res.ok ? resolve(res.data) : reject(new Error(res ? res.data : "无响应"));
      });
    });
  }

  // 把很多段文字分批送去翻译，每批不超过约 4000 字符
  async function llmMany(texts, kind, profileId) {
    var out = new Array(texts.length), batch = [], idx = [], size = 0;
    async function flush() {
      if (!batch.length) return;
      var b = batch, ix = idx; batch = []; idx = []; size = 0;
      var res;
      try { res = await llm(b, kind, profileId); }
      catch (err) {
        if (b.length === 1) throw err;
        res = [];
        for (var t of b) res.push((await llm([t], kind, profileId))[0]); // 条数对不上时逐条重试
      }
      res.forEach(function (r, i) { out[ix[i]] = r; });
    }
    for (var i = 0; i < texts.length; i++) {
      if (size + texts[i].length > 4000) await flush();
      batch.push(texts[i]); idx.push(i); size += texts[i].length;
    }
    await flush();
    return out;
  }

  // ============ Chrome 离线模型 ============
  function chunks(text) {
    if (text.length <= 900) return [text];
    var parts = text.split(/(?<=[.!?。！？])\s+/), out = [], cur = "";
    parts.forEach(function (p) {
      if (cur && (cur + " " + p).length > 900) { out.push(cur); cur = p; }
      else cur = cur ? cur + " " + p : p;
    });
    if (cur) out.push(cur);
    return out;
  }
  async function offlineOne(text, src) {
    var out = [];
    for (var c of chunks(text)) out.push(await call("translate", c, src));
    return out.join(" ");
  }

  // 统一入口：texts -> 译文数组（失败的为 null）
  async function translateMany(texts, kind, srcs, use) {
    if (isLLM(use)) return llmMany(texts, kind, engines[use].id);
    var out = [];
    for (var i = 0; i < texts.length; i++) {
      var src = (srcs && srcs[i]) || "en";
      if (langStatus[src] !== "available") { out.push(null); continue; }
      try { out.push(await offlineOne(texts[i], src)); } catch (e) { out.push(null); }
    }
    return out;
  }

  // 任务池：每个引擎一个队列，按该配置的“同时请求数”并发；离线模型一次一个
  var pools = {};
  function enqueue(use, fn) {
    var eng = engines[use];
    var key = eng ? eng.id : "offline";
    var pool = pools[key] || (pools[key] = { running: 0, jobs: [], limit: eng ? (eng.concurrency || 1) : 1 });
    pool.jobs.push(fn); pump(pool);
  }
  function pump(pool) {
    while (pool.running < pool.limit && pool.jobs.length) {
      var fn = pool.jobs.shift(); pool.running++;
      Promise.resolve().then(fn).catch(function (e) { console.warn("[RYM 汉化]", e); })
        .then(function () { pool.running--; pump(pool); });
    }
  }
  function engineReady(use) { return isLLM(use) || langStatus.en === "available"; }

  // ============ 样式和"下载模型"按钮 ============
  function addStyle() {
    var s = document.createElement("style");
    s.textContent =
      ".rymzh-toggle{font-size:11px;color:#888;cursor:pointer;margin:2px 0 6px;display:inline-block;user-select:none}" +
      ".rymzh-toggle:hover{text-decoration:underline}" +
      ".rymzh-sub{opacity:.75;font-size:.9em;margin-left:2px}" +
      ".rymzh-fab{position:fixed;right:16px;bottom:16px;z-index:2147483647;background:#006ed1;color:#fff;" +
      "font:13px/1.4 'PingFang SC','Microsoft YaHei',sans-serif;padding:8px 12px;border-radius:8px;" +
      "box-shadow:0 2px 8px rgba(0,0,0,.3);cursor:pointer;max-width:260px}";
    document.documentElement.appendChild(s);
  }
  var fab = null, fabLangs = [];
  function setButton(text, busy) {
    if (!fab) {
      fab = document.createElement("div");
      fab.className = "rymzh-fab notranslate";
      fab.addEventListener("click", onFabClick);
      document.body.appendChild(fab);
    }
    fab.textContent = text;
    fab.style.cursor = busy ? "default" : "pointer";
    fab.dataset.busy = busy ? "1" : "";
  }
  function removeButton() { if (fab) { fab.remove(); fab = null; } }
  function onFabClick() {
    if (!fab || fab.dataset.busy) return;
    setButton("正在准备翻译模型…", true);
    var langs = fabLangs.slice();
    // 在同一次点击里发起所有下载（下载需要用户点击才能开始）
    Promise.allSettled(langs.map(function (l) { return call("create", null, l); })).then(function (res) {
      var failed = [];
      res.forEach(function (r, i) {
        if (r.status === "fulfilled") langStatus[langs[i]] = "available";
        else failed.push(langName(langs[i]) + "：" + r.reason.message);
      });
      status = langStatus.en || status;
      fabLangs = fabLangs.filter(function (l) { return langStatus[l] !== "available"; });
      startAll();
      if (started.t) watchTitles(document.body); // 之前因模型没下载而跳过的标题重新处理
      if (started.p) watchBlocks(document.body);
      if (failed.length) setButton("部分翻译模型下载失败，点此重试（" + failed.join("；") + "）", false);
      else removeButton();
    });
  }

  // ============ 段落翻译 ============
  var GENRES_L = {};
  if (typeof RYM_GENRES !== "undefined") for (var k in RYM_GENRES) GENRES_L[k.toLowerCase()] = RYM_GENRES[k];

  // 把译文里出现的链接文字重新变成链接
  function relink(translated, anchors) {
    var segs = [translated];
    anchors.sort(function (a, b) { return b.text.length - a.text.length; });
    anchors.forEach(function (a) {
      var cands = [a.text];
      var g = GENRES_L[a.text.toLowerCase()];
      if (g) cands.push(g);
      for (var i = 0; i < segs.length; i++) {
        if (typeof segs[i] !== "string") continue;
        for (var j = 0; j < cands.length; j++) {
          var idx = segs[i].indexOf(cands[j]);
          if (idx < 0) continue;
          var link = a.el.cloneNode(false);
          link.textContent = cands[j];
          segs.splice(i, 1, segs[i].slice(0, idx), link, segs[i].slice(idx + cands[j].length));
          return;
        }
      }
    });
    var frag = document.createDocumentFragment();
    segs.forEach(function (s) {
      if (typeof s === "string") { if (s) frag.appendChild(document.createTextNode(s)); }
      else frag.appendChild(s);
    });
    return frag;
  }

  function worthTranslating(text) {
    var latin = (text.match(/[A-Za-zÀ-ɏЀ-ӿ]/g) || []).length;
    var cjk = (text.match(/[぀-ヿ㐀-鿿가-힯]/g) || []).length;
    return latin >= 8 && cjk < latin / 2;
  }

  // 把一个正文块按 <br> 和块级元素切成若干"段"
  function collectGroups(el, groups) {
    var cur = [];
    Array.from(el.childNodes).forEach(function (c) {
      var isBlock = c.nodeType === 1 && (c.tagName === "BR" || BLOCK_TAGS.test(c.tagName));
      if (isBlock) {
        groups.push(cur); cur = [];
        if (c.tagName !== "BR") collectGroups(c, groups);
      } else if (c.nodeType === 1 || c.nodeType === 3) {
        cur.push(c);
      }
    });
    groups.push(cur);
    return groups;
  }
  function groupText(nodes) {
    return nodes.map(function (n) { return n.textContent; }).join("").replace(/\s+/g, " ").trim();
  }
  function groupAnchors(nodes) {
    var anchors = [];
    nodes.forEach(function (n) {
      if (n.nodeType !== 1) return;
      (n.tagName === "A" ? [n] : Array.from(n.querySelectorAll("a"))).forEach(function (a) {
        var t = a.textContent.trim();
        if (t.length >= 2) anchors.push({ el: a, text: t });
      });
    });
    return anchors;
  }

  function addToggle(block, orig, done, label) {
    var t = document.createElement("div");
    t.className = "rymzh-toggle notranslate";
    var showingOrig = false;
    t.textContent = label + " · 显示原文";
    t.addEventListener("click", function () {
      showingOrig = !showingOrig;
      block.replaceChildren.apply(block, Array.from((showingOrig ? orig : done).cloneNode(true).childNodes));
      t.textContent = showingOrig ? "原文 · 显示译文" : label + " · 显示原文";
    });
    block.after(t);
  }

  // 流派简介是固定文字，由内置词典翻译，不交给模型
  function isDictDesc(block) {
    if (block.dataset.rymzhDesc || block.closest("[data-rymzh-desc]")) return true;
    if (typeof RYM_GENRE_DESC === "undefined" || typeof rymDescKey !== "function") return false;
    return Object.prototype.hasOwnProperty.call(RYM_GENRE_DESC, rymDescKey(block.textContent));
  }

  function translateBlock(block) {
    if (block.dataset.rymzh) return;
    var use = block.closest(REVIEW_SEL) ? "review" : "intro";
    if (!settings.paragraphs || !engineReady(use)) return;
    block.dataset.rymzh = "pending";
    enqueue(use, async function () {
      if (!block.isConnected) return;
      if (!worthTranslating(block.textContent) || isDictDesc(block)) { block.dataset.rymzh = "skip"; return; }
      var orig = block.cloneNode(true);
      var groups = collectGroups(block, []).filter(function (g) { return g.length && worthTranslating(groupText(g)); });
      if (!groups.length) { block.dataset.rymzh = "skip"; return; }
      block.style.opacity = "0.6";
      try {
        var texts = groups.map(groupText);
        var out = await translateMany(texts, "para", null, use);
        groups.forEach(function (nodes, i) {
          if (!out[i] || !nodes[0].parentNode) return;
          var anchors = groupAnchors(nodes);
          var lead = /^\s/.test(nodes[0].textContent || "") ? " " : "";
          nodes[0].parentNode.insertBefore(relink(lead + out[i].trim(), anchors), nodes[0]);
          nodes.forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
        });
        block.dataset.rymzh = "done";
        addToggle(block, orig, block.cloneNode(true), isLLM(use) ? "AI 翻译" : "机器翻译");
      } catch (err) {
        block.replaceChildren.apply(block, Array.from(orig.childNodes));
        block.dataset.rymzh = "error";
        console.warn("[RYM 汉化] 正文翻译失败：", err);
      }
      block.style.opacity = "";
    });
  }

  var io = null;
  function watchBlocks(root) {
    if (!io || !root.querySelectorAll) return;
    var list = root.matches && root.matches(BLOCK_SEL) ? [root] : [];
    list = list.concat(Array.from(root.querySelectorAll(BLOCK_SEL)));
    list.forEach(function (b) {
      if (b.parentElement && b.parentElement.closest(BLOCK_SEL)) return; // 只处理最外层
      if (!b.dataset.rymzh) io.observe(b);
    });
  }
  function startParagraphs() {
    if (io) return;
    // 只翻译滚动到眼前的段落，省时间也省钱
    io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { io.unobserve(en.target); translateBlock(en.target); }
      });
    }, { rootMargin: "300px" });
    watchBlocks(document.body);
  }

  // ============ 歌名后面补中文（中文歌名除外） ============
  var titleCache = Object.create(null);
  // 按 RYM 专辑编号匹配，避免同名作品共用译名。仅用于标题，不参与正文替换。
  var albumTitles = {
    "[Album236]": "伦敦呼唤",
    "[Album182773]": "精调钢琴 81 X 25，纽约晚 6:17:50 至 11:18:59",
    "[Album17356558]": "1969 年哥本哈根现场",
    "[Album17285015]": "末日预言者",
    "[Album16933518]": "猩红",
    "[Album17207273]": "对未曾经历的时光的怀念",
    "[Album13394]": "幻象创生新太阳",
    "[Album151042]": "霜与火：岁时仪式与魔法之歌",
    "[Album227238]": "耶稣",
    "[Album13948]": "天使之卵",
    "[Album17261960]": "十三：金色森林",
    "[Album1835632]": "正是时候！",
    "[Album17387042]": "牛眼中一切光皆为金色（献给克莱顿·考恩茨）",
    "[Album347129]": "今夜跳舞！明日革命！",
    "[Album17366742]": "回声",
    "[Album17340107]": "插着导管入眠",
    "[Album17366166]": "蛇梯棋",
    "[Album17121031]": "在你影子的阴影里",
    "[Album17158188]": "足尖旋转",
    "[Album17265092]": "吞下！",
    "[Album17162268]": "村庄安魂曲"
  };
  function titleText(el) {
    var o = el.querySelector(".ui_name_locale_original") || el;
    return o.textContent.replace(/\s+/g, " ").trim();
  }
  // 判断歌名语言；返回 null 表示不需要补（中文、纯数字符号等）
  function titleLang(t) {
    if (!t || t.length > 150) return null;
    if (/[぀-ヿ]/.test(t)) return "ja";
    if (/[가-힯]/.test(t)) return "ko";
    if (/[㐀-鿿]/.test(t) && !/[A-Za-z]{3,}/.test(t)) return null; // 中文（或只有汉字）
    if (/[Ѐ-ӿ]/.test(t)) return "ru";
    if (/[A-Za-zÀ-ɏ]{2,}/.test(t)) return "latin";
    return null;
  }
  var pendingTitles = [], titleTimer = null;
  function annotateTitle(el) {
    if (el.dataset.rymzhSub || el.closest(BLOCK_SEL)) return;
    if (el.matches(".tracklist_title") && el.querySelector(TITLE_SEL)) return;
    if (el.closest(".rymzh-sub, .rymzh-bsub, .rymzh-toggle")) return;
    var text = titleText(el);
    var known = albumTitles[el.getAttribute("title")];
    if (text && typeof known === "string" && known && !/[㐀-鿿]/.test(text)) {
      el.dataset.rymzhSub = "1";
      putSub(el, known, text);
      return;
    }
    var lang = titleLang(text);
    if (!lang) return;
    if (typeof RYM_UI !== "undefined" && Object.prototype.hasOwnProperty.call(RYM_UI, text)) return; // 是界面按钮，不是标题
    el.dataset.rymzhSub = "1";
    if (browserMode) addCopy(el, text);
    pendingTitles.push({ el: el, text: text, lang: lang });
    clearTimeout(titleTimer);
    titleTimer = setTimeout(flushTitles, 200);
  }
  function putSub(el, zh, text) {
    zh = (zh || "").trim().replace(/^[「『“"（(](.*)[」』”"）)]$/, "$1");
    if (!zh || zh.toLowerCase() === text.toLowerCase() || !el.isConnected) return;
    var copy = el.nextElementSibling;
    if (copy && copy.classList.contains("rymzh-sub")) return;
    if (copy && copy.classList.contains("rymzh-bsub")) copy.remove();
    var sub = document.createElement("span");
    sub.className = "rymzh-sub notranslate";
    sub.setAttribute("translate", "no");
    sub.textContent = "（" + zh + "）";
    el.after(sub);
  }
  function flushTitles() {
    var items = pendingTitles; pendingTitles = [];
    if (!items.length) return;
    enqueue("intro", async function () {
      // 先用缓存
      var todo = items.filter(function (it) {
        var c = titleCache[it.text];
        if (c !== undefined) { putSub(it.el, c, it.text); return false; }
        return true;
      });
      if (!todo.length) return;
      var srcs = [];
      if (!isLLM("intro")) {
        for (var it of todo) {
          var src = it.lang;
          if (src === "latin") {
            var d = null;
            try { d = await call("detect", it.text); } catch (e) {}
            src = d || "en";
          }
          if (langStatus[src] === undefined) {
            try { langStatus[src] = await call("availability", null, src); } catch (e) { langStatus[src] = "unsupported"; }
            if (langStatus[src] === "available") {
              try { await call("create", null, src); } catch (e) { langStatus[src] = "downloadable"; }
            }
          }
          if (!browserMode && (langStatus[src] === "downloadable" || langStatus[src] === "downloading")) offerDownload(src);
          srcs.push(src);
        }
      }
      var uniq = [], pos = Object.create(null);
      todo.forEach(function (it) { if (pos[it.text] === undefined) { pos[it.text] = uniq.length; uniq.push(it.text); } });
      var out = await translateMany(uniq, "title", isLLM("intro") ? null : uniq.map(function (t) { return srcs[todo.findIndex(function (x) { return x.text === t; })]; }), "intro");
      todo.forEach(function (it) {
        var zh = out[pos[it.text]];
        if (zh != null) { titleCache[it.text] = zh; putSub(it.el, zh, it.text); }
        else if (!browserMode) delete it.el.dataset.rymzhSub;
      });
    });
  }
  // 离线模式下遇到还没下载的语言（如西班牙文标题），在右下角提示下载
  function offerDownload(lang) {
    if (fabLangs.indexOf(lang) >= 0 || (fab && fab.dataset.busy)) return;
    fabLangs.push(lang);
    setButton("点此下载离线翻译模型（" + fabLangs.map(langName).join("、") + "→中文），只需下载一次。" +
      "想要效果更好：在插件弹窗的“翻译引擎设置”里配置免费的大模型。", false);
  }

  function watchTitles(root) {
    if (!root.querySelectorAll) return;
    var list = Array.from(root.querySelectorAll(TITLE_SEL));
    if (root.matches && root.matches(TITLE_SEL)) list.push(root);
    list.forEach(annotateTitle);
  }

  // ============ 浏览器翻译模式 ============
  // 插件不翻正文；把专名标成“不翻译”，交给 Chrome/Edge 的“翻译此页”或沉浸式翻译等插件。
  var NAME_SEL = hrefSel(["release/", "artist/", "song/", "list/", "~", "label/", "film/"]) +
    ", a.album, a.artist, a.song, a.user, .ui_name_locale, .header_profile_link";
  var browserMode = false;
  function markNames(root) {
    if (!root.querySelectorAll) return;
    var list = Array.from(root.querySelectorAll(NAME_SEL));
    if (root.matches && root.matches(NAME_SEL)) list.push(root);
    list.forEach(function (el) {
      if (el.getAttribute("translate") === "no") return;
      // 按钮、页内标签页（个人主页的 "ratings [0]" 等）也不是名字
      if (window.__rymzhUiLinks && el.matches(window.__rymzhUiLinks)) return;
      // “Lists”“Reviews”这类标签链接交给词典翻译，不标“不翻译”
      if (window.__rymzhIsLinkLabel && window.__rymzhIsLinkLabel(el.textContent.trim())) return;
      el.setAttribute("translate", "no");
      el.classList.add("notranslate");
    });
  }
  // 没装离线语言包时仍可使用整页翻译。只有副本真正出现中文时才显示。
  function addCopy(el, text) {
    var copy = document.createElement("span");
    copy.className = "rymzh-bsub";
    copy.setAttribute("aria-hidden", "true");
    copy.setAttribute("translate", "yes");
    copy.textContent = text;
    new MutationObserver(function () {
      var value = copy.textContent.trim();
      var visible = value !== text && /[㐀-鿿]/.test(value);
      copy.classList.toggle("rymzh-show", visible);
      copy.setAttribute("aria-hidden", String(!visible));
    }).observe(copy, { childList: true, subtree: true, characterData: true });
    el.after(copy);
  }
  function startBrowserMode() {
    browserMode = true;
    var st = document.createElement("style");
    st.textContent =
      ".rymzh-bsub,.rymzh-sub{opacity:.75;font-size:.9em;margin-left:2px}" +
      ".rymzh-bsub:not(.rymzh-show){position:absolute;clip-path:inset(100%);width:1px;height:1px;overflow:hidden;user-select:none}" +
      ".rymzh-bsub::before{content:'（'}.rymzh-bsub::after{content:'）'}" +
      ".rymzh-bsub.rymzh-show{display:inline}";
    document.documentElement.appendChild(st);
    markNames(document.body);
    // 仅标题复用本机已安装的翻译模型。正文由用户自己的翻译工具处理。
    if (settings.titles) { started.t = true; watchTitles(document.body); }
  }

  // ============ 启动 ============
  var started = { p: false, t: false };
  function startAll() {
    var wantP = settings.paragraphs && (engineReady("intro") || engineReady("review"));
    if (wantP && !started.p) {
      started.p = true; startParagraphs();
    }
    if (settings.titles && !started.t) {
      started.t = true; watchTitles(document.body);
    }
  }
  new MutationObserver(function (muts) {
    muts.forEach(function (m) {
      m.addedNodes.forEach(function (n) {
        if (n.nodeType !== 1 || (n.classList && (n.classList.contains("rymzh-sub") || n.classList.contains("rymzh-toggle") || n.classList.contains("rymzh-bsub")))) return;
        if (browserMode) markNames(n);
        if (started.p) watchBlocks(n);
        if (started.t) watchTitles(n);
      });
    });
  }).observe(document.documentElement, { childList: true, subtree: true });

  chrome.runtime.onMessage.addListener(function (msg, sender, reply) {
    if (msg && msg.type === "rymzh-para-status") reply({ status: status, langs: langStatus, settings: settings });
  });

  chrome.storage.sync.get({ enabled: true, paragraphs: true, titles: true }, function (s) {
    settings = s;
    chrome.storage.local.get({ profiles: [], activeProfile: "offline" }, async function (l) {
      if (s.enabled && l.activeProfile === "browser") { status = "browser"; startBrowserMode(); return; }
      if (!s.enabled || (!s.paragraphs && !s.titles)) { status = "off"; return; }
      addStyle();
      var find = function (id) { return l.profiles.find(function (x) { return x.id === id; }) || null; };
      engines.intro = engines.review = find(l.activeProfile);

      // 有用途要用 Chrome 离线模型时，检查模型状态
      var needOffline = (s.paragraphs || s.titles) && !engines.intro;
      if (needOffline) {
        for (var lg of ["en", "ja", "ko"]) {
          try { langStatus[lg] = await call("availability", null, lg); } catch (e) { langStatus[lg] = "unsupported"; }
          if (langStatus[lg] === "available") {
            try { await call("create", null, lg); } catch (e) { langStatus[lg] = "downloadable"; }
          }
        }
      }
      status = needOffline ? langStatus.en : "llm";
      startAll();
      if (!needOffline) return;
      // 页面上有需要翻译的内容、且模型还没下载时，在右下角给一个下载按钮
      var titles = Array.from(document.querySelectorAll(TITLE_SEL)).map(titleText);
      fabLangs = Object.keys(langStatus).filter(function (lg) {
        if (langStatus[lg] !== "downloadable" && langStatus[lg] !== "downloading") return false;
        var blocks = Array.from(document.querySelectorAll(BLOCK_SEL));
        var titlesOffline = s.titles && !engines.intro;
        if (lg === "en") {
          return (s.paragraphs && blocks.length > 0) ||
            (titlesOffline && titles.some(function (t) { return titleLang(t) === "latin"; }));
        }
        return titlesOffline && titles.some(function (t) { return titleLang(t) === lg; });
      });
      if (fabLangs.length) {
        setButton("点此下载离线翻译模型（" + fabLangs.map(langName).join("、") +
          "→中文），只需下载一次。想要效果更好：在插件弹窗的“翻译引擎设置”里配置免费的大模型。", false);
      }
    });
  });
})();
