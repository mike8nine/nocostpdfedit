window.FOLIO_ADS={"client":"","slots":{"top":"","side":"","inline":"","editor-rail":"","editor-foot":""}};
// Fills every <div class="ad" data-ad="name"> with an AdSense unit.
// The build puts `window.FOLIO_ADS = {client, slots}` above this code (values come from site.config.mjs).
//
// Rules this file keeps:
//  - Every slot has its size reserved in CSS, so the page never jumps when an ad loads.
//  - A slot that is hidden on this screen size is skipped (AdSense rejects zero-width slots).
//  - With no publisher ID: live site hides all slots; localhost shows labelled empty boxes for layout work.
(function () {
  var cfg = window.FOLIO_ADS || {};
  var root = document.documentElement;
  var local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  var slots = document.querySelectorAll(".ad[data-ad]");
  if (!slots.length) return;

  if (!cfg.client) {
    if (local) root.classList.add("ads-demo"); else root.classList.add("no-ads");
    return;
  }

  var s = document.createElement("script");
  s.async = true;
  s.crossOrigin = "anonymous";
  s.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + encodeURIComponent(cfg.client);
  document.head.appendChild(s);

  slots.forEach(function (box) {
    var id = (cfg.slots || {})[box.dataset.ad];
    if (!id || box.offsetParent === null) { box.hidden = true; return; }
    var ins = document.createElement("ins");
    ins.className = "adsbygoogle";
    ins.setAttribute("data-ad-client", cfg.client);
    ins.setAttribute("data-ad-slot", id);
    var size = (box.dataset.adSize || "").split("x");
    if (size.length === 2) {
      ins.style.cssText = "display:inline-block;width:" + (+size[0]) + "px;height:" + (+size[1]) + "px";
    } else {
      ins.style.display = "block";
      ins.setAttribute("data-ad-format", "auto");
      ins.setAttribute("data-full-width-responsive", "true");
    }
    box.appendChild(ins);
    (window.adsbygoogle = window.adsbygoogle || []).push({});
  });
})();
