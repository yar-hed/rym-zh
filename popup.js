var DEFAULTS = { enabled: true, basics: true, paragraphs: true, titles: true };
var keys = Object.keys(DEFAULTS);

function syncGroups() {
  var on = document.getElementById("enabled").checked;
  document.getElementById("dictGroup").disabled = !on;
  document.getElementById("modelGroup").disabled = !on;
}

chrome.storage.sync.get(DEFAULTS, function (s) {
  keys.forEach(function (k) {
    var box = document.getElementById(k);
    box.checked = !!s[k];
    box.addEventListener("change", function () {
      var o = {}; o[k] = box.checked;
      chrome.storage.sync.set(o);
      if (k === "enabled") syncGroups();
    });
  });
  syncGroups();
});

chrome.storage.local.get({ profiles: [], activeProfile: "offline" }, function (st) {
  var p = st.profiles.find(function (x) { return x.id === st.activeProfile; });
  document.getElementById("engineName").textContent = p ? p.name + (p.model ? "（" + p.model + "）" : "") :
    st.activeProfile === "browser" ? "浏览器翻译（翻译此页 / 翻译插件）" : "Chrome 离线模型（免费、不出本机）";
});
document.getElementById("openOptions").addEventListener("click", function () { chrome.runtime.openOptionsPage(); });
