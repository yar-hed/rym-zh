// 运行在页面主环境（MAIN world），只负责调用 Chrome 内置的离线翻译接口（Translator API），
// 通过 postMessage 和插件的 para.js 通信。翻译结果只会以纯文本插入页面。
(function () {
  "use strict";
  if (window.__rymzhBridge) return;
  window.__rymzhBridge = true;

  var translators = {}, creating = {}, detector = null;
  function opts(src) { return { sourceLanguage: src || "en", targetLanguage: "zh" }; }

  function send(msg) { window.postMessage(Object.assign({ __rymzh: "res" }, msg), location.origin); }

  window.addEventListener("message", async function (e) {
    if (e.source !== window || !e.data || e.data.__rymzh !== "req") return;
    var d = e.data, src = d.src || "en";
    try {
      if (d.cmd === "availability") {
        if (typeof Translator === "undefined") return send({ id: d.id, ok: true, data: "unsupported" });
        return send({ id: d.id, ok: true, data: await Translator.availability(opts(src)) });
      }
      if (d.cmd === "create") {
        if (!translators[src]) {
          if (!creating[src]) {
            creating[src] = Translator.create(Object.assign({
              monitor: function (m) {
                m.addEventListener("downloadprogress", function (ev) {
                  window.postMessage({ __rymzh: "progress", src: src, loaded: ev.loaded }, location.origin);
                });
              }
            }, opts(src)));
          }
          translators[src] = await creating[src];
        }
        return send({ id: d.id, ok: true, data: "ready" });
      }
      if (d.cmd === "detect") {
        if (typeof LanguageDetector === "undefined") return send({ id: d.id, ok: true, data: null });
        if (!detector) {
          if ((await LanguageDetector.availability()) !== "available") return send({ id: d.id, ok: true, data: null });
          detector = await LanguageDetector.create();
        }
        var r = await detector.detect(d.text);
        return send({ id: d.id, ok: true, data: r && r[0] && r[0].confidence > 0.6 ? r[0].detectedLanguage : null });
      }
      if (d.cmd === "translate") {
        if (!translators[src]) throw new Error("translator not ready: " + src);
        return send({ id: d.id, ok: true, data: await translators[src].translate(d.text) });
      }
    } catch (err) {
      if (d.cmd === "create") creating[src] = null;
      send({ id: d.id, ok: false, data: String((err && (err.name + ": " + err.message)) || err) });
    }
  });
})();
