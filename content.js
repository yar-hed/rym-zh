// RYM 简体中文汉化 —— 内容脚本
(function () {
  "use strict";
  // RYM 链接有相对路径（/release/...）和完整网址两种写法
  function hrefSel(paths) {
    return paths.map(function (p) { return "a[href^='/" + p + "'], a[href*='rateyourmusic.com/" + p + "']"; }).join(", ");
  }

  var DEFAULTS = { enabled: true, basics: true };
  var settings = Object.assign({}, DEFAULTS);

  // 永不翻译的区域：用户写的文字、输入框、代码
  var HARD_SKIP = [
    "script", "style", "noscript", "textarea", "input", "code", "pre",
    "[contenteditable]", "[contenteditable=true]",
    ".rendered_text", ".page_review_feature_body_inner", ".page_review_feature_title",
    ".comment_body", ".msg_body", ".list_description", ".bio", ".artist_bio",
    ".header_profile_link", ".ui_name_locale",
    ".notranslate", "[translate=no]",
    // 其他翻译插件（陪读蛙、沉浸式翻译等）插入的译文，不再动它
    ".read-frog-translated-content-wrapper", "[data-read-frog-translation-only]",
    ".immersive-translate-target-wrapper"
  ].join(",");

  // 词典翻好的元素加上这个类名，方便陪读蛙等翻译插件用“站点规则”跳过，不再重复翻译
  var DONE_CLASS = "rymzh-done";
  var NO_MARK = /^(BODY|HTML|OPTION|SELECT|TITLE|TEXTAREA)$/;

  // 指向专辑 / 艺人 / 片单 / 用户 / 厂牌 / 歌曲的链接：链接文字基本都是名字，默认不翻
  var NAME_LINKS = [
    // 只认路径开头的链接，避免把 /recommendations/xxx/release/ 这类页面当成专辑名
    hrefSel(["release/", "artist/", "list/", "~", "label/", "song/", "film/", "concert/", "venue/"]),
    ".album", ".artist", ".song", ".user", ".release_title", ".album_title",
    ".tracklist_title", ".page_release_title", ".artist_name_hdr", ".subject"
  ].join(",");

  // 虽然指向用户页等，但其实是按钮或页内标签页的链接（如个人主页的 "ratings [0]"、"Set" 按钮），按界面文字翻译
  var UI_LINKS = "a.btn, a.ui_button, a[href*='#'][onclick]";
  function nameLink(el) {
    var nl = el.closest(NAME_LINKS);
    return !!nl && !nl.matches(UI_LINKS);
  }
  if (typeof window !== "undefined") window.__rymzhUiLinks = UI_LINKS;

  // 名字链接里也允许翻译的固定标签（例如艺人页的"Credits"标签页）
  var LINK_SAFE = {
    "Credits": 1, "Concerts": 1, "Lists": 1, "Reviews": 1, "Ratings": 1, "Discography": 1,
    "Show all": 1, "Show all issues": 1, "Show all releases": 1, "More": 1, "More...": 1,
    "Edit": 1, "Issues": 1, "Songs": 1, "Top songs": 1, "Related Artists": 1,
    "Appears On": 1, "Appears on": 1, "Edit history": 1, "Comments": 1, "Overview": 1,
    "Catalog": 1, "Wishlist": 1, "Profile": 1, "Messages": 1, "Friends": 1, "Charts": 1,
    "Next": 1, "Previous": 1, "Prev": 1, "Write a review": 1, "Add release": 1, "Vote": 1,
    "Artists": 1, "People": 1
  };

  var LINK_SAFE_L = lowerMap(LINK_SAFE);
  function isLinkLabel(t) { return has(LINK_SAFE, t) || has(LINK_SAFE_L, t.toLowerCase()); }
  // 让 para.js 在“浏览器翻译”模式下不把这些标签链接标成“不翻译”
  if (typeof window !== "undefined") window.__rymzhIsLinkLabel = isLinkLabel;

  var GENRE_LINK = hrefSel(["genre/"]) + ", a.genre";
  var GENRE_CTX = ".genre, [class*='_genres'], [class*='genres_'], .genre_name, .page_genre_name";
  var DESC_CTX = "[class*='descriptors'], a[href*='/descriptor/'], .descriptor";

  function lowerMap(src) {
    var m = {};
    for (var k in src) if (Object.prototype.hasOwnProperty.call(src, k)) m[k.toLowerCase()] = src[k];
    return m;
  }
  var UI = typeof RYM_UI !== "undefined" ? RYM_UI : {};
  var UI_L = lowerMap(UI);
  var GENRES = typeof RYM_GENRES !== "undefined" ? RYM_GENRES : {};
  var GENRES_L = lowerMap(GENRES);
  var DESCS_L = lowerMap(typeof RYM_DESCRIPTORS !== "undefined" ? RYM_DESCRIPTORS : {});
  var PATTERNS = typeof RYM_PATTERNS !== "undefined" ? RYM_PATTERNS : [];
  // 只在特定位置生效的词条：[CSS 选择器, {英文: 中文}]
  var SCOPED = typeof RYM_SCOPED !== "undefined" ? RYM_SCOPED : [];
  function scopedLookup(el, key) {
    // 末尾带括号的也认，例如时区 "China Coastal Time (GMT +08:00)" -> "中国沿海时间（GMT +08:00）"
    var paren = key.match(/^(.+?)\s*\(([^()]*)\)$/);
    for (var i = 0; i < SCOPED.length; i++) {
      var map = SCOPED[i][1];
      if (Object.prototype.hasOwnProperty.call(map, key)) {
        if (el.closest(SCOPED[i][0])) return map[key];
      } else if (paren && Object.prototype.hasOwnProperty.call(map, paren[1]) && el.closest(SCOPED[i][0])) {
        return map[paren[1]] + "（" + paren[2] + "）";
      }
    }
    return null;
  }

  var LATIN = /[A-Za-z]/;
  var done = new WeakMap();      // 文本节点 -> 翻译后的值
  var attrDone = new WeakMap();  // 元素 -> {属性: 翻译后的值}
  var isGenrePage = /^\/genre\//.test(location.pathname);

  function lookupUI(key) {
    if (Object.prototype.hasOwnProperty.call(UI, key)) return UI[key];
    var l = key.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(UI_L, l)) return UI_L[l];
    return null;
  }

  var MODS_L = lowerMap(typeof RYM_GENRE_MODIFIERS !== "undefined" ? RYM_GENRE_MODIFIERS : {});
  function has(m, k) { return Object.prototype.hasOwnProperty.call(m, k); }

  function lookupGenre(key) {
    var l = key.toLowerCase();
    if (has(GENRES_L, l)) return GENRES_L[l];
    return composeGenre(l);
  }

  // 词典里没有的复合流派名，按"修饰词 + 已知流派"拼出来，例如
  // Atmospheric Sludge Metal -> 氛围 + 污泥金属，Hungarian Folk Music -> 匈牙利 + 民间音乐
  function composeGenre(l) {
    var m = l.match(/^(.+) revival$/);
    if (m) { var r = lookupGenre(m[1]); return r ? r + "复兴" : null; }
    m = l.match(/^(post|neo|proto)-(.+)$/);
    if (m) {
      var base = lookupGenre(m[2]);
      if (base) return { post: "后", neo: "新", proto: "原始" }[m[1]] + base;
    }
    var words = l.split(" ");
    if (words.length < 2) return null;
    for (var i = 1; i < words.length; i++) {
      var tail = words.slice(i).join(" ");
      if (!has(GENRES_L, tail)) continue;
      var head = words.slice(0, i), parts = [], ok = true;
      for (var j = 0; j < head.length && ok; ) {
        // 多个词的修饰语优先（如 indigenous north american、shetland & orkney）
        var hit = false;
        for (var n = Math.min(4, head.length - j); n >= 1 && !hit; n--) {
          var phrase = head.slice(j, j + n).join(" ");
          if (has(MODS_L, phrase)) { parts.push(MODS_L[phrase]); j += n; hit = true; }
          else if (n === 1 && has(GENRES_L, phrase)) { parts.push(GENRES_L[phrase]); j += 1; hit = true; }
        }
        if (!hit) ok = false;
      }
      if (ok) return parts.join("") + GENRES_L[tail];
    }
    return null;
  }

  function applyPatterns(key) {
    var out = key, hit = false;
    for (var i = 0; i < PATTERNS.length; i++) {
      var re = PATTERNS[i][0];
      re.lastIndex = 0;
      if (re.test(out)) {
        re.lastIndex = 0;
        out = out.replace(re, PATTERNS[i][1]);
        hit = true;
      }
    }
    return hit ? out : null;
  }

  // 翻译一段已去掉首尾空白的文字；ctx: "ui" | "genre" | "desc" | "link"
  function translateKey(key, ctx) {
    if (ctx === "desc") {
      var parts = key.split(/\s*,\s*/), changed = false;
      var out = parts.map(function (p) {
        var l = p.toLowerCase();
        if (Object.prototype.hasOwnProperty.call(DESCS_L, l)) { changed = true; return DESCS_L[l]; }
        return p;
      });
      if (changed) return out.join("，");
      return lookupUI(key) || applyPatterns(key);
    }
    if (ctx === "genre") {
      var g = lookupGenre(key);
      if (g) return g;
      // "Rock, Pop" 这种逗号分隔
      if (key.indexOf(",") > 0) {
        var gp = key.split(/\s*,\s*/), gc = false;
        var go = gp.map(function (p) { var t = lookupGenre(p); if (t) { gc = true; return t; } return p; });
        if (gc) return go.join("，");
      }
    }
    if (ctx === "link") {
      return isLinkLabel(key) ? lookupUI(key) : null;
    }
    var t = lookupUI(key);
    if (t) return t;
    // 带冒号的标签："Released:" -> "发行日期："
    var m = key.match(/^(.+?)\s*:$/);
    if (m) { t = lookupUI(m[1]); if (t) return t + "："; }
    return applyPatterns(key);
  }

  var FEATURE_HEADING = ".page_featured_items_section h4, #page_featured_items_section h4, .page_home_section_featured_content h4";
  function contextOf(el) {
    // 首页的专题标题有时包在 .rendered_text 内，评论正文仍然跳过。
    if (el && el.closest(FEATURE_HEADING) && !el.closest(".notranslate,[translate=no]")) {
      if (el.closest(GENRE_LINK)) return settings.basics ? "genre" : null;
      return nameLink(el) ? "link" : "ui";
    }
    if (!el || el.closest(HARD_SKIP)) return null;
    if (el.closest(GENRE_LINK)) return settings.basics ? "genre" : null;
    if (nameLink(el)) return "link";
    if (el.closest(DESC_CTX)) return settings.basics ? "desc" : null;
    if (el.closest(GENRE_CTX)) return settings.basics ? "genre" : null;
    if (isGenrePage && el.closest("h1, .ui_breadcrumb")) return settings.basics ? "genre" : null;
    return "ui";
  }

  // 处理前后的标点："Electronic," "• 51 releases"
  function translateWithPunct(key, ctx) {
    var t = translateKey(key, ctx);
    if (t != null) return t;
    var m = key.match(/^([•·|]\s*)?(.+?)(\s*,)?$/);
    if (m && (m[1] || m[3])) {
      t = translateKey(m[2], ctx);
      if (t != null) return (m[1] || "") + t + (m[3] ? "，" : "");
    }
    return null;
  }

  function translateTextNode(node) {
    var val = node.nodeValue;
    if (!val || done.get(node) === val) return;
    var key = val.trim();
    if (!key || key.length > 800 || (!LATIN.test(key) && key !== "&")) return;
    var ctx = contextOf(node.parentElement);
    if (!ctx) return;
    var el = node.parentElement;
    var normalized = key.replace(/\s+/g, " ");
    var t = (ctx === "ui" && scopedLookup(el, normalized)) || translateWithPunct(normalized, ctx);
    if (t == null && ctx === "ui") {
      // 带计数的标签页："ratings [0]"、"ratings ["（数字在另一个元素里）
      var br = normalized.match(/^(.+?)\s*(\[\s*(?:[\d,]+\s*\])?)$/);
      if (br) {
        var bt = scopedLookup(el, br[1]) || translateWithPunct(br[1], ctx);
        if (bt != null) t = bt + " " + br[2];
      }
    }
    if (ctx === "ui" && el.matches(".timeago")) {
      var age = key.match(/^(\d+)([smhdwy])$/);
      if (age) t = age[1] + ({s:" 秒", m:" 分钟", h:" 小时", d:" 天", w:" 周", y:" 年"})[age[2]] + "前";
    }
    if (ctx === "ui" && el.closest(FEATURE_HEADING)) {
      if (key === "RIP") t = "悼念";
      if (key === "Exploring") t = "探索";
      if (key === "&") t = "与";
    }
    // 保留英文的流派也标为已处理，避免整页翻译把 Drill 等再按字面翻译。
    if (ctx === "genre" && t && LATIN.test(t) && el.matches(GENRE_LINK) &&
        el.textContent.trim() === key && lookupGenre(normalized) === t) {
      el.setAttribute("translate", "no");
      el.classList.add(DONE_CLASS);
    }
    if (t == null || t === key) return;
    var lead = val.match(/^\s*/)[0], trail = val.match(/\s*$/)[0];
    var nv = lead + t + trail;
    done.set(node, nv);
    node.nodeValue = nv;
    changedNodes.push(node);
    markDone(node.parentElement);
  }

  // 译文和相邻的中文之间不留英文排版用的空格：“请考虑 订阅 本站” -> “请考虑订阅本站”
  // 和英文、数字相邻时保留空格。只改插件自己翻过的文字。
  var CJK = /[\u3000-\u303f\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef]/;
  var BLOCK_TAG = /^(BR|HR|DIV|P|UL|OL|LI|TABLE|TR|TD|TH|SELECT|INPUT|TEXTAREA|BUTTON|IMG|H[1-6]|FORM|FIELDSET|LABEL)$/;
  var changedNodes = [];
  function edgeChar(n, last) {
    if (!n) return null;
    var t;
    if (n.nodeType === 3) t = n.nodeValue;
    else if (n.nodeType === 1 && !BLOCK_TAG.test(n.tagName)) t = n.textContent;
    else return null;
    t = t.trim();
    if (!t) return null;
    return last ? t.charAt(t.length - 1) : t.charAt(0);
  }
  function tidyChanged() {
    var list = changedNodes; changedNodes = [];
    list.forEach(function (node) {
      if (!node.isConnected) return;
      var v = node.nodeValue, core = v.trim();
      if (!core || done.get(node) !== v) return;
      var nv = v;
      if (/^\s/.test(v) && CJK.test(core.charAt(0)) && CJK.test(edgeChar(node.previousSibling, true) || "")) nv = nv.replace(/^\s+/, "");
      if (/\s$/.test(v) && CJK.test(core.charAt(core.length - 1)) && CJK.test(edgeChar(node.nextSibling, false) || "")) nv = nv.replace(/\s+$/, "");
      if (nv !== v) { done.set(node, nv); node.nodeValue = nv; }
      // 句子以译好的链接结尾时，后面单独的英文句号改成中文句号："点击这里." -> "点击这里。"
      if (CJK.test(core.charAt(core.length - 1))) {
        var n = node;
        while (n && !n.nextSibling && n.parentNode && n.parentNode.nodeType === 1 && !BLOCK_TAG.test(n.parentNode.tagName)) n = n.parentNode;
        var nx = n && n.nextSibling;
        // 跳过已经是中文的行内元素（例如已译好的“这里”链接）
        while (nx && nx.nodeType === 1 && !BLOCK_TAG.test(nx.tagName) && !LATIN.test(nx.textContent) && CJK.test(edgeChar(nx, true) || "")) nx = nx.nextSibling;
        if (nx && nx.nodeType === 3 && /^\s*\.(?![.\w])/.test(nx.nodeValue)) {
          var pv = nx.nodeValue.replace(/^\s*\./, "。");
          done.set(nx, pv); nx.nodeValue = pv;
        }
      }
    });
  }

  // 只有父元素里已经没有英文（全是中文、数字、标点）时才标记，
  // 这样翻译插件仍然会翻含有英文的整句；不改动页面结构
  function markDone(el) {
    if (!el || NO_MARK.test(el.tagName) || el.classList.contains(DONE_CLASS)) return;
    if (LATIN.test(el.textContent)) return;
    el.classList.add(DONE_CLASS);
  }

  var ATTRS = ["placeholder", "title", "aria-label"];
  function translateAttrs(el) {
    if (el.getAttribute("title") === "Your profile page" && el.matches(".header_profile_main")) {
      el.setAttribute("title", "你的个人主页");
    }
    if (el.closest(HARD_SKIP + "," + NAME_LINKS) && el.tagName !== "INPUT") return;
    var rec = attrDone.get(el) || {};
    var list = ATTRS.slice();
    if (el.tagName === "INPUT" && /^(submit|button|reset)$/i.test(el.type)) list.push("value");
    for (var i = 0; i < list.length; i++) {
      var a = list[i];
      var v = el.getAttribute(a);
      if (!v || rec[a] === v || !LATIN.test(v)) continue;
      var t = translateKey(v.trim(), "ui");
      if (t && t !== v) { rec[a] = t; el.setAttribute(a, t); }
    }
    attrDone.set(el, rec);
  }

  // ===== 流派简介：固定文字，用内置词典翻译，不交给模型 =====
  var GDESC = typeof RYM_GENRE_DESC !== "undefined" ? RYM_GENRE_DESC : {};
  var GDESC_SEL = [
    ".hierarchy_list_item_details > p",
    ".page_genre_index_hierarchy_item_description",
    ".page_genre_index_hierarchy_item_description_expanded",
    ".page_genre_description_short > .rendered_text",
    ".page_genre_index_news_item_main_body"
  ].join(",");
  function normDesc(t) { return t.replace(/\s+/g, " ").trim(); }
  function descLookup(t) {
    if (typeof rymDescKey !== "function") return null;
    var k = rymDescKey(t);
    return has(GDESC, k) ? GDESC[k] : null;
  }
  // 把原来的链接（流派名）按中文名放回译文里
  function relinkWord(el, word, a) {
    if (!word) return;
    var tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), n;
    while ((n = tw.nextNode())) {
      if (n.parentElement && n.parentElement.closest("a")) continue;
      var i = n.nodeValue.indexOf(word);
      if (i < 0) continue;
      var mid = n.splitText(i);
      mid.splitText(word.length);
      var link = a.cloneNode(false);
      link.textContent = word;
      mid.parentNode.replaceChild(link, mid);
      return;
    }
  }
  function translateDesc(el) {
    if (el.dataset.rymzhDesc) return;
    var text = normDesc(el.textContent), zh = descLookup(text), prefix = null;
    // 歌单动态包含片单名、流派和两个外链，按原节点保留名称和链接。
    if (el.matches(".page_genre_index_news_item_main_body") &&
        text.includes("based on RYM / Sonemic community favorites")) {
      var list = el.querySelector("a.list"), genre = el.querySelector("a.genre");
      var spotify = el.querySelector('a[href*="open.spotify.com/"]');
      var apple = el.querySelector('a[href*="music.apple.com/"]');
      if (list && genre && spotify && apple && el.querySelectorAll("a").length === 4) {
        genre.textContent = lookupGenre(genre.textContent.trim()) || genre.textContent;
        spotify.textContent = "Spotify";
        el.replaceChildren(list, "：根据 RYM / Sonemic 社区的喜好精选", genre,
          "，现可在 ", spotify, " 和 ", apple, " 上收听。");
        el.dataset.rymzhDesc = "1";
        el.classList.add(DONE_CLASS);
        return;
      }
    }
    if (!zh) {
      // 新闻栏：“Tokyo Rockers: Short-lived ...”
      var m = text.match(/^(.{1,80}?): (.+)$/);
      if (m && (zh = descLookup(m[2]))) prefix = m[1];
    }
    if (!zh) return;
    var links = Array.from(el.querySelectorAll("a"));
    el.dataset.rymzhDesc = "1";
    el.textContent = (prefix ? (lookupGenre(prefix) || prefix) + "：" : "") + zh;
    links.forEach(function (a) {
      var name = normDesc(a.textContent);
      relinkWord(el, lookupGenre(name) || name, a);
    });
    if (LATIN.test(el.textContent)) el.setAttribute("translate", "no");
    el.classList.add(DONE_CLASS);
  }
  function translateDescs(root) {
    if (!settings.basics || !root.querySelectorAll) return;
    if (root.matches && root.matches(GDESC_SEL)) translateDesc(root);
    root.querySelectorAll(GDESC_SEL).forEach(translateDesc);
  }

  // 评论、片单简介里的剧透块（粉色框 "spoiler: click to read"）在用户文字区里，
  // 词典平时不碰；这里只改那一行字，不动元素和样式
  var SPOILER_RE = /^\s*spoiler: click to read\s*$/i;
  function fixSpoilerText(t) {
    if (t.nodeType !== 3 || !SPOILER_RE.test(t.nodeValue)) return;
    var el = t.parentElement;
    if (!el || !el.closest(".spoiler")) return;
    var nv = t.nodeValue.replace(/spoiler: click to read/i, "剧透：点击查看");
    done.set(t, nv); t.nodeValue = nv; markDone(el);
  }
  function translateSpoilers(root) {
    if (root.nodeType === 3) { fixSpoilerText(root); return; }
    if (!root.querySelectorAll) return;
    var list = Array.from(root.querySelectorAll(".spoiler"));
    if (root.nodeType === 1 && root.matches(".spoiler")) list.push(root);
    list.forEach(function (el) {
      var tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), t;
      while ((t = tw.nextNode())) fixSpoilerText(t);
    });
  }

  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { translateSpoilers(root); translateTextNode(root); tidyChanged(); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    translateDescs(root);
    translateSpoilers(root);
    if (root.nodeType === 1) {
      if (root.matches(HARD_SKIP) && root.tagName !== "INPUT") return;
      translateAttrs(root);
    }
    var tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    var n;
    while ((n = tw.nextNode())) {
      if (n.nodeType === 3) translateTextNode(n);
      else if (n.hasAttribute && (n.hasAttribute("placeholder") || n.hasAttribute("title") ||
               n.hasAttribute("aria-label") || n.tagName === "INPUT")) translateAttrs(n);
    }
    tidyChanged();
  }

  // ===== 浏览器标签页标题 =====
  var TITLES = typeof RYM_TITLES !== "undefined" ? RYM_TITLES : {};
  var TITLE_PATTERNS = typeof RYM_TITLE_PATTERNS !== "undefined" ? RYM_TITLE_PATTERNS : [];
  var lastTitle = null;
  function titleSeg(seg) {
    var s = seg.trim(), wrap = s.match(/^\(\((.+)\)\)$/);
    if (wrap) s = wrap[1];
    if (has(TITLES, s)) return TITLES[s];
    for (var i = 0; i < TITLE_PATTERNS.length; i++) {
      if (TITLE_PATTERNS[i][0].test(s)) return s.replace(TITLE_PATTERNS[i][0], TITLE_PATTERNS[i][1]);
    }
    // 专辑页："OK Computer by Radiohead (Album, Alternative Rock): Reviews, Ratings, Credits, Song list"
    var rel = s.match(/^(.+) \(([^()]+)\): Reviews, Ratings, Credits, Song list$/);
    if (rel) {
      var parts = rel[2].split(/\s*,\s*/).map(function (p, i) { return (i === 0 ? lookupUI(p) : lookupGenre(p)) || p; });
      return rel[1] + "（" + parts.join("，") + "）：评论、评分、制作人员、曲目";
    }
    return lookupUI(s) || applyPatterns(s);
  }
  function translateTitle() {
    var t = document.title;
    if (!t || t === lastTitle) return;
    var m = t.match(/^(.*?)(\s+[-\u2013]\s+Rate Your Music)$/);
    if (!m) return;
    var segs = m[1].split(" - "), out;
    if (segs.length > 1 && segs[segs.length - 1] === "Music genre") {
      // 流派页："Tokyo Rockers - Music genre"
      out = segs.map(function (seg, i) { return i === segs.length - 1 ? titleSeg(seg) : (settings.basics ? lookupGenre(seg) || seg : seg); });
    } else {
      out = [titleSeg(m[1]) || m[1]];
    }
    var nt = out.join(" - ") + m[2];
    lastTitle = nt;
    if (nt !== t) document.title = nt;
  }

  // ===== 动态内容 =====
  var pending = new Set(), scheduled = false;
  function flush() {
    scheduled = false;
    var items = Array.from(pending);
    pending.clear();
    items.forEach(function (n) { if (n.isConnected) walk(n); });
    translateTitle();
  }
  function queue(n) {
    pending.add(n);
    if (!scheduled) { scheduled = true; setTimeout(flush, 30); }
  }
  var observer = new MutationObserver(function (muts) {
    for (var i = 0; i < muts.length; i++) {
      var m = muts[i];
      if (m.type === "childList") m.addedNodes.forEach(queue);
      else if (m.type === "characterData") queue(m.target);
      else if (m.type === "attributes") queue(m.target);
    }
  });

  function start() {
    walk(document.body);
    translateTitle();
    var titleEl = document.querySelector("head > title");
    if (titleEl) new MutationObserver(translateTitle).observe(titleEl, { childList: true, characterData: true, subtree: true });
    observer.observe(document.body, {
      childList: true, subtree: true, characterData: true,
      attributes: true, attributeFilter: ATTRS.concat(["value"])
    });
  }

  chrome.storage.onChanged.addListener(function (changes, area) {
    if (area === "sync" || (area === "local" && (changes.profiles || changes.activeProfile))) location.reload();
  });

  chrome.storage.sync.get(DEFAULTS, function (s) {
    settings = Object.assign({}, DEFAULTS, s || {});
    if (settings.enabled) start();
  });

  // 供测试使用
  if (typeof window !== "undefined") window.__rymzhTranslateKey = translateKey;
})();
