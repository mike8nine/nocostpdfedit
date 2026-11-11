// Made by build.mjs. Picks the visitor's language on the first visit, and remembers a manual choice.
(function () {
  var others = ["es","de","fr","pl","cs","ru","zh","pt","it"], key = "ncpe-lang";
  var path = location.pathname, m = path.match(/^\/([a-z]{2})(?=\/|$)/), here = m && others.indexOf(m[1]) >= 0 ? m[1] : "en", choice = null;
  try { choice = localStorage.getItem(key); } catch (e) {}
  if (!choice && here === "en") {
    var list = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || "en"];
    for (var i = 0; i < list.length; i++) {
      var c = String(list[i]).slice(0, 2).toLowerCase();
      if (c === "en") break;
      if (others.indexOf(c) >= 0) { location.replace("/" + c + path + location.search + location.hash); return; }
    }
  }
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[data-lang]");
    if (a) { try { localStorage.setItem(key, a.getAttribute("data-lang")); } catch (e) {} }
  });
})();
