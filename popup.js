var DEFAULTS = { enabled: true, basics: true, paragraphs: true, titles: true };
var keys = Object.keys(DEFAULTS);

chrome.storage.sync.get(DEFAULTS, function (s) {
  keys.forEach(function (k) {
    var box = document.getElementById(k);
    box.checked = !!s[k];
    box.addEventListener("change", function () {
      var o = {}; o[k] = box.checked;
      chrome.storage.sync.set(o);
    });
  });
});

chrome.storage.local.get({ profiles: [], activeProfile: "offline" }, function (st) {
  var p = st.profiles.find(function (x) { return x.id === st.activeProfile; });
  document.getElementById("engineName").textContent = "当前：" + (p ? p.name + (p.model ? "（" + p.model + "）" : "") :
    st.activeProfile === "browser" ? "浏览器翻译（用“翻译此页”或翻译插件翻正文）" : "Chrome 离线模型（免费、不出本机）");
});
document.getElementById("openOptions").addEventListener("click", function () { chrome.runtime.openOptionsPage(); });
