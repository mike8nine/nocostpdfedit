// nocostpdfedit – small script for every page: menu behavior and "open this file in the editor".
// Files never leave the browser. The hand-off to the editor goes through IndexedDB on this device.

const I = window.I18N || { base: "", js: {} };
const t = k => I.js[k] || k;
const isPdf = f => f && (f.type === "application/pdf" || /\.pdf$/i.test(f.name));

function saveHandoff(file) {
  return new Promise(async (res, rej) => {
    try {
      const bytes = await file.arrayBuffer();
      const req = indexedDB.open("folio", 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains("handoff")) req.result.createObjectStore("handoff"); };
      req.onerror = () => rej(req.error);
      req.onsuccess = () => {
        const tx = req.result.transaction("handoff", "readwrite");
        tx.objectStore("handoff").put({ name: file.name, bytes }, "pending");
        tx.oncomplete = () => { req.result.close(); res(); };
        tx.onerror = () => rej(tx.error);
      };
    } catch (e) { rej(e); }
  });
}

// A zone with data-handoff="<editor tool key or empty>" takes one PDF and opens it in the editor.
document.querySelectorAll("[data-handoff]").forEach(zone => {
  const input = zone.querySelector("input[type=file]");
  const msg = zone.querySelector("[data-msg]");
  const say = t => { if (msg) { msg.textContent = t; msg.hidden = !t; } };
  const go = async file => {
    if (!isPdf(file)) return say(t("handoff.notPdf"));
    say(t("handoff.opening"));
    const tool = zone.dataset.handoff;
    try { await saveHandoff(file); } catch { /* private mode can block storage: the editor then asks for the file again */ }
    location.href = I.base + "/editor/" + (tool ? "?tool=" + encodeURIComponent(tool) : "");
  };
  zone.querySelector("[data-pick]").addEventListener("click", () => input.click());
  input.addEventListener("change", () => { if (input.files[0]) go(input.files[0]); });
  let depth = 0;
  zone.addEventListener("dragenter", e => { e.preventDefault(); depth++; zone.classList.add("over"); });
  zone.addEventListener("dragover", e => e.preventDefault());
  zone.addEventListener("dragleave", () => { if (--depth <= 0) { depth = 0; zone.classList.remove("over"); } });
  zone.addEventListener("drop", e => { e.preventDefault(); depth = 0; zone.classList.remove("over"); go(e.dataTransfer.files[0]); });
});

// Header menus ("All tools", language): close on outside click and on Escape.
const menus = [...document.querySelectorAll("details.all, details.lang")];
document.addEventListener("click", e => { for (const d of menus) if (d.open && !d.contains(e.target)) d.open = false; });
document.addEventListener("keydown", e => { if (e.key === "Escape") for (const d of menus) if (d.open) { d.open = false; d.querySelector("summary").focus(); } });
