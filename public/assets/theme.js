// Sets light or dark before the page paints (no flash), and handles the theme button.
// First visit follows the device setting. After a click, the choice is kept on this device.
(function () {
  var key = "ncpe-theme", root = document.documentElement, saved = null;
  try { saved = localStorage.getItem(key); } catch (e) {}
  root.dataset.theme = saved === "dark" || saved === "light" ? saved
    : (window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-theme-toggle]");
    if (!b) return;
    var next = root.dataset.theme === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    try { localStorage.setItem(key, next); } catch (e) {}
  });
})();
