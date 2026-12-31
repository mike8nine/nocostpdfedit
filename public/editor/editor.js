// nocostpdfedit – a PDF editor that runs entirely in the browser.
// No file is ever uploaded: reading, editing and saving all happen on this device.
import * as pdfjsLib from "/vendor/pdf.min.mjs";
import { PDFDocument, rgb, degrees, BlendMode, LineCapStyle, PDFHexString, PDFName, PDFArray, PDFDict, PDFStream, PDFRef, PDFPageLeaf } from "/vendor/pdf-lib.esm.min.js";

const I = window.I18N || {lang: "en", base: "", editor: {}};
const T = (k, v) => { let s = I.editor[k] ?? k; if (v) for (const [a, b] of Object.entries(v)) s = s.replaceAll("{" + a + "}", String(b)); return s; };
// Apply the translations to the static markup (runs once, before anything reads the DOM text).
(function applyI18n() {
  document.documentElement.lang = I.lang;
  const each = (attr, fn) => document.querySelectorAll(`[${attr}]`).forEach(el => { const k = el.getAttribute(attr); if (k in I.editor) fn(el, T(k)); });
  each("data-i18n", (el, s) => { el.textContent = s; });
  each("data-i18n-title", (el, s) => { el.title = s; });
  each("data-i18n-placeholder", (el, s) => { el.placeholder = s; });
  each("data-i18n-aria-label", (el, s) => { el.setAttribute("aria-label", s); });
  document.querySelectorAll("[data-base-href]").forEach(el => { el.setAttribute("href", I.base + el.getAttribute("data-base-href")); });
})();

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("/vendor/pdf.worker.min.mjs", location.origin).href;
const PDFJS_OPTS = {
  cMapUrl: new URL("/vendor/cmaps/", location.origin).href, cMapPacked: true,
  standardFontDataUrl: new URL("/vendor/standard_fonts/", location.origin).href, isEvalSupported: false,
};

const $ = s => document.querySelector(s);
const NS = "http://www.w3.org/2000/svg";
const icon = n => `<svg class="i"><use href="#i-${n}"/></svg>`;
const uid = () => Math.random().toString(36).slice(2, 10);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const clone = o => JSON.parse(JSON.stringify(o));

const TOOLS = [
  ["select", "select", T("tool.select.name"), "V", T("tool.select.hint")],
  ["hand", "hand", T("tool.hand.name"), "H", T("tool.hand.hint")],
  "-",
  ["text", "text", T("tool.text.name"), "T", T("tool.text.hint")],
  ["highlight", "highlight", T("tool.highlight.name"), "L", T("tool.highlight.hint")],
  ["underline", "underline", T("tool.underline.name"), "U", T("tool.underline.hint")],
  ["strike", "strike", T("tool.strike.name"), "K", T("tool.strike.hint")],
  "-",
  ["draw", "draw", T("tool.draw.name"), "D", T("tool.draw.hint")],
  ["rect", "rect", T("tool.rect.name"), "R", T("tool.rect.hint")],
  ["ellipse", "ellipse", T("tool.ellipse.name"), "E", T("tool.ellipse.hint")],
  "-",
  ["note", "note", T("tool.note.name"), "N", T("tool.note.hint")],
  ["image", "image", T("tool.image.name"), "I", T("tool.image.hint")],
  "-",
  ["redact", "redact", T("tool.redact.name"), "X", T("tool.redact.hint")],
];
const COLORS = {text: "#000000", highlight: "#ffeb3b", underline: "#2667ff", strike: "#e62626", draw: "#1a40bf", rect: "#e62626", ellipse: "#e62626", note: "#ffcc1a"};
const FONTS = {
  sans: {css: "FolioSans", file: "/fonts/DejaVuSans.ttf"},
  serif: {css: "FolioSerif", file: "/fonts/DejaVuSerif.ttf"},
  mono: {css: "FolioMono", file: "/fonts/DejaVuSansMono.ttf"},
};
const ASC = 0.93, LINE = 1.2, DESC = 0.24, NOTE = 18;
const ITEM_NAMES = {text: T("item.text"), hl: T("item.highlight"), ul: T("item.underline"), st: T("item.strikethrough"), ink: T("item.drawing"), rect: T("item.rectangle"), ell: T("item.ellipse"), note: T("item.note"), img: T("item.image"), redact: T("item.redaction")};

/* ================================================================== state */
// D = the open document. pages[] describes the page order and every edit on each page.
let D = null;
// ?tool= picks the tool for the first document opened in this page load.
// "image" is ignored: its file picker must not open without a user gesture.
let startTool = new URLSearchParams(location.search).get("tool");
if (!["text", "draw", "redact", "highlight"].includes(startTool)) startTool = null;
const S = {
  z: 1, tool: "select", colors: {...COLORS}, width: 2, font: "sans", size: 12,
  cur: 0, sel: null, hits: [], hitIdx: -1, lastQ: "", pendingImage: null,
  els: [], thumbs: [], lockScroll: 0, pageCache: new Map(), textCache: new Map(),
};

/* ================================================================== small UI helpers */
let busyN = 0;
function busy(on) { busyN = Math.max(0, busyN + (on ? 1 : -1)); $("#busy").classList.toggle("on", busyN > 0); }
let toastT;
function toast(msg, err = false) {
  const t = $("#toast"); t.textContent = msg; t.classList.toggle("err", err); t.classList.add("on");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), err ? 5000 : 3000);
}
function modal(title, bodyHTML, {ok = T("ui.ok"), cancel = T("ui.cancel"), danger = false, init} = {}) {
  return new Promise(res => {
    const bd = document.createElement("div"); bd.className = "backdrop";
    bd.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><h3></h3><div class="mb">${bodyHTML}</div>
      <div class="acts">${cancel ? `<button class="c">${esc(cancel)}</button>` : ""}<button class="${danger ? "danger" : "ok"}">${esc(ok)}</button></div></div>`;
    bd.querySelector("h3").textContent = title;
    document.body.appendChild(bd);
    const m = bd.querySelector(".modal");
    const collect = () => { const o = {}; m.querySelectorAll("[name]").forEach(e => o[e.name] = e.value); return o; };
    const done = v => { bd.remove(); document.removeEventListener("keydown", key, true); res(v); };
    const key = e => {
      if (e.key === "Escape") { e.stopPropagation(); done(null); }
      else if (e.key === "Enter" && (e.ctrlKey || e.target.tagName !== "TEXTAREA")) { e.preventDefault(); e.stopPropagation(); done(collect()); }
    };
    document.addEventListener("keydown", key, true);
    m.querySelector(".ok,.danger").onclick = () => done(collect());
    const c = m.querySelector(".c"); if (c) c.onclick = () => done(null);
    bd.addEventListener("mousedown", e => { if (e.target === bd) done(null); });
    if (init) init(m);
    const f = m.querySelector("textarea,input"); if (f) setTimeout(() => { f.focus(); if (f.select) f.select(); }, 30);
  });
}
const confirmBox = (title, text, ok = T("ui.yes"), danger = false) => modal(title, `<p class="muted" style="margin:0">${esc(text)}</p>`, {ok, danger});
async function promptBox(title, label, value = "", type = "text") {
  const r = await modal(title, `<label style="display:block;margin:0 0 8px">${esc(label)}</label><input class="field wide" name="v" type="${type}" value="${esc(value)}">`);
  return r ? r.v : null;
}
let openMenu = null;
function closeMenu() { if (openMenu) { openMenu.remove(); openMenu = null; } }
function menu(anchor, items, at) {
  closeMenu();
  const m = document.createElement("div"); m.className = "menu";
  for (const it of items) {
    if (it === "-") { m.appendChild(document.createElement("hr")); continue; }
    const b = document.createElement("button");
    b.innerHTML = `${icon(it.icon || "plus")}<span></span>${it.kbd ? `<kbd>${it.kbd}</kbd>` : ""}`;
    b.querySelector("span").textContent = it.label;
    b.disabled = !!it.disabled;
    b.onclick = () => { closeMenu(); it.run(); };
    m.appendChild(b);
  }
  document.body.appendChild(m);
  let x, y;
  if (at) ({x, y} = at); else { const r = anchor.getBoundingClientRect(); x = r.left; y = r.bottom + 4; }
  m.style.left = Math.max(8, Math.min(x, innerWidth - m.offsetWidth - 8)) + "px";
  m.style.top = Math.max(8, Math.min(y, innerHeight - m.offsetHeight - 8)) + "px";
  openMenu = m;
}
document.addEventListener("mousedown", e => { if (openMenu && !openMenu.contains(e.target)) closeMenu(); }, true);

/* ================================================================== geometry */
const totalRot = m => ((m.baseRot + m.rot) % 360 + 360) % 360;
const dispSize = m => totalRot(m) % 180 ? [m.H, m.W] : [m.W, m.H];
function rotMatrix(m) {
  const r = totalRot(m), W = m.W, H = m.H;
  return {0: "matrix(1,0,0,1,0,0)", 90: `matrix(0,1,-1,0,${H},0)`, 180: `matrix(-1,0,0,-1,${W},${H})`, 270: `matrix(0,-1,1,0,0,${W})`}[r];
}
function toUnrot(m, u, v) {
  const r = totalRot(m);
  if (r === 90) return [v, m.H - u];
  if (r === 180) return [m.W - u, m.H - v];
  if (r === 270) return [m.W - v, u];
  return [u, v];
}
const norm = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
function rotL(px, py, a) { const t = a * Math.PI / 180, c = Math.cos(t), s = Math.sin(t); return [px * c + py * s, -px * s + py * c]; }
const hexRgb = h => { h = (h || "#000000").replace("#", ""); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255); };
const pdfRgb = h => rgb(...hexRgb(h));

const measureCtx = document.createElement("canvas").getContext("2d");
function measure(text, size, font) {
  measureCtx.font = `${size}px ${FONTS[font].css}`;
  const lines = text.split("\n");
  const w = Math.max(...lines.map(l => measureCtx.measureText(l).width), size * 0.3);
  return [w, size * (ASC + DESC) + (lines.length - 1) * size * LINE];
}
function bbox(it) {
  switch (it.t) {
    case "text": {
      const pts = [[0, 0], [it.tw, 0], [0, it.th], [it.tw, it.th]].map(([x, y]) => rotL(x, y, it.rot));
      const xs = pts.map(p => p[0] + it.x), ys = pts.map(p => p[1] + it.y);
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    }
    case "note": return [it.x, it.y, it.x + NOTE, it.y + NOTE];
    case "ink": {
      const xs = it.pts.map(p => p[0]), ys = it.pts.map(p => p[1]), h = it.w / 2;
      return [Math.min(...xs) - h, Math.min(...ys) - h, Math.max(...xs) + h, Math.max(...ys) + h];
    }
    case "hl": case "ul": case "st": {
      return it.rects.reduce((a, r) => [Math.min(a[0], r[0]), Math.min(a[1], r[1]), Math.max(a[2], r[2]), Math.max(a[3], r[3])], [1e9, 1e9, -1e9, -1e9]);
    }
    default: return it.r;
  }
}
function translate(it, dx, dy) {
  if ("x" in it) { it.x += dx; it.y += dy; }
  if (it.r) it.r = [it.r[0] + dx, it.r[1] + dy, it.r[2] + dx, it.r[3] + dy];
  if (it.rects) it.rects = it.rects.map(r => [r[0] + dx, r[1] + dy, r[2] + dx, r[3] + dy]);
  if (it.pts) it.pts = it.pts.map(p => [p[0] + dx, p[1] + dy]);
}

/* ================================================================== pdf.js helpers */
async function loadSource(bytes, name) {
  const task = pdfjsLib.getDocument({...PDFJS_OPTS, data: bytes.slice()});
  let cancelled = false;
  task.onPassword = async (update, reason) => {
    const p = await promptBox(T("modal.password.title"), reason === pdfjsLib.PasswordResponses.INCORRECT_PASSWORD
      ? T("modal.password.wrong") : T("modal.password.body", {name}), "", "password");
    if (p == null) { cancelled = true; task.destroy(); } else update(p);
  };
  try {
    const doc = await task.promise;
    return {doc, bytes, n: doc.numPages, name};
  } catch (e) {
    if (!cancelled) toast(T("toast.cantopen"), true);
    return null;
  }
}
function getPage(m) {
  const k = m.s + ":" + m.p;
  if (!S.pageCache.has(k)) S.pageCache.set(k, D.srcs[m.s].doc.getPage(m.p + 1));
  return S.pageCache.get(k);
}
async function pagesFrom(s) {
  const src = D.srcs[s], out = [];
  for (let p = 0; p < src.n; p++) {
    const pg = await getPage({s, p});
    const v = pg.view;
    out.push({id: uid(), s, p, W: v[2] - v[0], H: v[3] - v[1], view: [...v], baseRot: pg.rotate || 0, rot: 0, items: []});
  }
  return out;
}
const blankPage = (W = 595, H = 842) => ({id: uid(), s: -1, p: 0, W, H, view: [0, 0, W, H], baseRot: 0, rot: 0, items: []});

// Text runs of a page in unrotated top-left coordinates (for highlight + search).
async function textRuns(m) {
  if (m.s < 0) return [];
  const k = m.s + ":" + m.p;
  if (!S.textCache.has(k)) {
    S.textCache.set(k, (async () => {
      const pg = await getPage(m);
      const vp = pg.getViewport({scale: 1, rotation: 0});
      const tc = await pg.getTextContent();
      const runs = [];
      for (const it of tc.items) {
        if (!it.str || !it.str.trim() || !it.width) continue;
        const tx = pdfjsLib.Util.transform(vp.transform, it.transform);
        if (Math.abs(tx[1]) > 0.01 || Math.abs(tx[2]) > 0.01) continue; // only horizontal text
        const h = Math.hypot(tx[2], tx[3]) || Math.abs(tx[3]) || 10;
        runs.push({str: it.str, x0: tx[4], x1: tx[4] + it.width, y0: tx[5] - h * 0.85, y1: tx[5] + h * 0.22});
      }
      return runs;
    })());
  }
  return S.textCache.get(k);
}

/* ================================================================== document lifecycle */
function newState(name) {
  return {name, handle: null, srcs: [], pages: [], images: {}, undo: [], redo: [], dirty: false, revision: 0};
}
async function openFile(file, handle = null) {
  if (!(await guardUnsaved())) return;
  busy(true);
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const src = await loadSource(bytes, file.name);
    if (!src) return;
    resetCaches();
    D = newState(file.name);
    D.handle = handle;
    D.srcs.push(src);
    D.pages = await pagesFrom(0);
    afterOpen();
  } finally { busy(false); }
}
function newDoc() {
  guardUnsaved().then(ok => {
    if (!ok) return;
    resetCaches();
    D = newState(T("ui.newdoc.filename"));
    D.pages = [blankPage()];
    afterOpen();
    setDirty(true);
  });
}
function resetCaches() {
  if (D) D.srcs.forEach(s => s.doc && s.doc.destroy());
  S.pageCache.clear(); S.textCache.clear();
  S.hits = []; S.lastQ = ""; S.sel = null; S.cur = 0; S.pendingImage = null;
  $("#searchIn").value = ""; $("#searchLbl").textContent = "";
}
function afterOpen() {
  updateChrome();
  rebuild();
  setTool("select");
  fitWidth();
  $("#viewer").scrollTop = 0;
  if (startTool) { const k = startTool; startTool = null; setTool(k); }
}
async function closeDoc() {
  if (!(await guardUnsaved())) return;
  resetCaches(); D = null; rebuild(); updateChrome();
}
async function guardUnsaved() {
  if (!D || !D.dirty) return true;
  return !!(await confirmBox(T("modal.unsaved.title"), T("modal.unsaved.body"), T("modal.unsaved.ok"), true));
}
function setDirty(v = true) {
  if (!D) return;
  if (v) D.revision++;
  D.dirty = v;
  updateChrome();
}

/* ================================================================== undo */
function checkpoint() {
  D.undo.push(JSON.stringify(D.pages));
  if (D.undo.length > 80) D.undo.shift();
  D.redo = [];
  setDirty(true);
}
const structKey = () => D.pages.map(m => m.id + "/" + totalRot(m)).join(",");
function restore(json) {
  const before = structKey();
  D.pages = JSON.parse(json);
  clearSel();
  if (structKey() === before) D.pages.forEach((_, i) => refreshItems(i)); else rebuild();
  setDirty(true);
}
function undo() { if (D && D.undo.length) { D.redo.push(JSON.stringify(D.pages)); restore(D.undo.pop()); } }
function redo() { if (D && D.redo.length) { D.undo.push(JSON.stringify(D.pages)); restore(D.redo.pop()); } }

/* ================================================================== rendering */
const dpr = () => window.devicePixelRatio || 1;
const io = new IntersectionObserver(entries => {
  for (const e of entries) { e.target._vis = e.isIntersecting; if (e.isIntersecting) renderPage(e.target._i); }
}, {root: $("#viewer"), rootMargin: "1000px 0px"});

function svgEl(tag, attrs, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}
function rebuild() {
  const box = $("#pages");
  io.disconnect(); box.innerHTML = ""; S.els = [];
  if (!D) { $("#thumbs").innerHTML = ""; S.thumbs = []; return; }
  D.pages.forEach((m, i) => {
    const [Wd, Hd] = dispSize(m);
    const el = document.createElement("div"); el.className = "page"; el._i = i;
    const cv = document.createElement("canvas");
    const ov = svgEl("svg", {class: "ov", viewBox: `0 0 ${Wd} ${Hd}`, preserveAspectRatio: "none"});
    const tr = rotMatrix(m);
    el._items = svgEl("g", {class: "items", transform: tr}, ov);
    el._fx = svgEl("g", {class: "fx", transform: tr}, ov);
    el._disp = svgEl("g", {class: "disp"}, ov);
    el.append(cv, ov); el._cv = cv; el._ov = ov;
    ov.addEventListener("pointerdown", e => onDown(e, i));
    ov.addEventListener("touchstart", e => onTouchStart(e, i), {passive: false});
    ov.addEventListener("dblclick", e => onDbl(e, i));
    box.appendChild(el); S.els.push(el); io.observe(el);
    el._items.innerHTML = itemsSVG(m);
  });
  sizePages(false);
  buildThumbs();
  drawHits();
  updateChrome();
}
function sizePages(keep = true) {
  const v = $("#viewer");
  const frac = keep && v.scrollHeight ? (v.scrollTop + v.clientHeight / 2) / v.scrollHeight : null;
  D && D.pages.forEach((m, i) => {
    const [Wd, Hd] = dispSize(m), el = S.els[i];
    el.style.width = Wd * S.z + "px"; el.style.height = Hd * S.z + "px";
  });
  if (frac != null) v.scrollTop = frac * v.scrollHeight - v.clientHeight / 2;
  $("#zoomLbl").textContent = Math.round(S.z * 100) + "%";
  clearTimeout(sizePages.t);
  sizePages.t = setTimeout(() => S.els.forEach(el => { if (el._vis) renderPage(el._i); }), 160);
}
async function renderPage(i) {
  const el = S.els[i], m = D && D.pages[i];
  if (!el || !m) return;
  const scale = Math.min(S.z * dpr(), 6), key = scale + "/" + totalRot(m);
  if (el._key === key) return;
  el._key = key;
  if (el._task) { try { el._task.cancel(); } catch {} }
  const [Wd, Hd] = dispSize(m);
  if (m.s < 0) { const c = el._cv; c.width = Math.ceil(Wd * scale); c.height = Math.ceil(Hd * scale); return; }
  const pg = await getPage(m);
  if (el._key !== key) return;
  const vp = pg.getViewport({scale, rotation: totalRot(m)});
  const c = document.createElement("canvas");
  c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
  const task = pg.render({canvasContext: c.getContext("2d"), viewport: vp});
  el._task = task;
  try {
    await task.promise;
    if (el._key !== key) return;
    c.className = ""; el._cv.replaceWith(c); el._cv = c;
  } catch (e) { if (e && e.name !== "RenderingCancelledException") console.warn(e); }
}

// Redactions are always the top layer, even if a new item was placed afterwards.
// A note's contents cannot be partially masked. Discard the whole annotation if
// any part of its icon touches the mask, and show that same result in the editor.
const hasRedactions = m => m.items.some(it => it.t === "redact");
function touchesMask(it, masks) {
  const [l, t, r, b] = bbox(it);
  return masks.some(({r: [x0, y0, x1, y1]}) => l <= x1 && t <= y1 && r >= x0 && b >= y0);
}
function pageLayers(m) {
  const masks = m.items.filter(it => it.t === "redact");
  if (!masks.length) return {edits: m.items, masks};
  const edits = m.items.filter(it => it.t !== "redact" && (it.t !== "note" || !touchesMask(it, masks)));
  return {edits, masks};
}
function itemsSVG(m) {
  let s = "";
  const {edits, masks} = pageLayers(m);
  for (const it of [...edits, ...masks]) {
    const hideText = masks.length && it.t === "text" && touchesMask(it, masks);
    s += `<g data-id="${it.id}"${hideText ? ' aria-hidden="true"' : ""}>`;
    switch (it.t) {
      case "text": {
        const lines = it.text.split("\n");
        s += `<g transform="translate(${it.x},${it.y}) rotate(${-it.rot})"><text font-family="${FONTS[it.font].css}" font-size="${it.size}" fill="${it.color}">`;
        lines.forEach((l, k) => { s += `<tspan x="0" y="${it.size * ASC + k * it.size * LINE}">${esc(l) || " "}</tspan>`; });
        s += `</text></g>`;
        break;
      }
      case "hl": for (const r of it.rects) s += `<rect class="hlr" x="${r[0]}" y="${r[1]}" width="${r[2] - r[0]}" height="${r[3] - r[1]}" fill="${it.color}" fill-opacity="0.45"/>`; break;
      case "ul": case "st":
        for (const r of it.rects) {
          const h = r[3] - r[1], y = it.t === "ul" ? r[3] - h * 0.1 : (r[1] + r[3]) / 2 + h * 0.05;
          s += `<line x1="${r[0]}" y1="${y}" x2="${r[2]}" y2="${y}" stroke="${it.color}" stroke-width="${Math.max(0.8, h * 0.08)}"/>`;
        }
        break;
      case "ink": s += `<polyline points="${it.pts.map(p => p.join(",")).join(" ")}" fill="none" stroke="${it.color}" stroke-width="${it.w}" stroke-linecap="round" stroke-linejoin="round"/>`; break;
      case "rect": { const r = it.r; s += `<rect x="${r[0]}" y="${r[1]}" width="${r[2] - r[0]}" height="${r[3] - r[1]}" fill="none" stroke="${it.color}" stroke-width="${it.w}"/>`; break; }
      case "ell": { const r = it.r; s += `<ellipse cx="${(r[0] + r[2]) / 2}" cy="${(r[1] + r[3]) / 2}" rx="${(r[2] - r[0]) / 2}" ry="${(r[3] - r[1]) / 2}" fill="none" stroke="${it.color}" stroke-width="${it.w}"/>`; break; }
      case "note": s += `<g transform="translate(${it.x},${it.y})"><rect width="${NOTE}" height="${NOTE}" rx="3" fill="${it.color}" stroke="#7a5d00" stroke-width="0.8"/><path d="M4 5h10M4 9h10M4 13h6" stroke="#5a4500" stroke-width="1.3" stroke-linecap="round"/><title>${esc(it.text)}</title></g>`; break;
      case "img": { const r = it.r, im = D.images[it.img]; if (im) s += `<image href="${im.data}" x="${r[0]}" y="${r[1]}" width="${r[2] - r[0]}" height="${r[3] - r[1]}" preserveAspectRatio="none"/>`; break; }
      case "redact": { const r = it.r; s += `<rect x="${r[0]}" y="${r[1]}" width="${r[2] - r[0]}" height="${r[3] - r[1]}" fill="#000"/>`; break; }
    }
    s += `</g>`;
  }
  return s;
}
function refreshItems(i) {
  const m = D.pages[i];
  if (S.els[i]) S.els[i]._items.innerHTML = itemsSVG(m);
  const t = S.thumbs[i]; if (t) t._svg.innerHTML = itemsSVG(m);
  if (S.sel && S.sel.i === i) { const it = m.items.find(x => x.id === S.sel.id); if (it) select(i, it.id); else clearSel(); }
}

/* ---- thumbnails */
function buildThumbs() {
  const box = $("#thumbs"); box.innerHTML = ""; S.thumbs = [];
  if (!D) return;
  const tio = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { renderThumb(e.target._i); tio.unobserve(e.target); } }), {root: box, rootMargin: "400px"});
  D.pages.forEach((m, i) => {
    const [Wd, Hd] = dispSize(m), sc = 150 / Math.max(Wd, Hd);
    const d = document.createElement("div"); d.className = "thumb"; d._i = i;
    d.innerHTML = `<div class="tb" style="width:${Wd * sc}px;height:${Hd * sc}px"><canvas></canvas></div><span>${i + 1}</span>`;
    const svg = svgEl("svg", {viewBox: `0 0 ${Wd} ${Hd}`, preserveAspectRatio: "none"}, d.querySelector(".tb"));
    d._svg = svgEl("g", {transform: rotMatrix(m)}, svg);
    d._svg.innerHTML = itemsSVG(m);
    d.onclick = () => { scrollToPage(i); $("#app").classList.remove("pages-open"); };
    d.oncontextmenu = e => { e.preventDefault(); setCur(i, true); pageMenu(null, {x: e.clientX, y: e.clientY}); };
    box.appendChild(d); S.thumbs.push(d); tio.observe(d);
  });
  setCur(Math.min(S.cur, D.pages.length - 1), true);
}
async function renderThumb(i) {
  const m = D.pages[i], d = S.thumbs[i];
  if (!m || !d || m.s < 0) return;
  const pg = await getPage(m), [Wd, Hd] = dispSize(m);
  const vp = pg.getViewport({scale: 150 / Math.max(Wd, Hd) * dpr(), rotation: totalRot(m)});
  const c = d.querySelector("canvas"); c.width = vp.width; c.height = vp.height;
  pg.render({canvasContext: c.getContext("2d"), viewport: vp}).promise.catch(() => {});
}

/* ---- page tracking, zoom */
function setCur(i, force) {
  if (i === S.cur && !force) return;
  S.cur = i; $("#pageIn").value = i + 1;
  S.thumbs.forEach((t, k) => t.classList.toggle("on", k === i));
  if (S.thumbs[i]) S.thumbs[i].scrollIntoView({block: "nearest"});
}
function scrollToPage(i) {
  if (!S.els[i]) return;
  S.lockScroll = Date.now() + 400;
  $("#viewer").scrollTop = S.els[i].offsetTop - 18;
  setCur(i, true);
}
$("#viewer").addEventListener("scroll", () => {
  if (Date.now() < S.lockScroll || !S.els.length) return;
  const v = $("#viewer"), line = v.scrollTop + v.clientHeight * 0.35;
  let k = 0; for (let i = 0; i < S.els.length; i++) if (S.els[i].offsetTop <= line) k = i;
  setCur(k);
});
function setZoom(z) { S.z = Math.max(0.25, Math.min(6, z)); if (D) sizePages(); }
function fitWidth() {
  if (!D) return;
  const w = Math.max(...D.pages.map(m => dispSize(m)[0]));
  setZoom(($("#viewer").clientWidth - (isPhone() ? 24 : 100)) / w);
}
function updateChrome() {
  const o = !!D;
  $("#welcome").classList.toggle("hidden", o);
  for (const id of ["#rail", "#side", "#opt"]) $(id).classList.toggle("hidden", !o);
  for (const id of ["#bSave", "#bZout", "#bZin", "#bFit", "#pageIn", "#searchIn"]) $(id).disabled = !o;
  $("#bUndo").disabled = !(o && D.undo.length); $("#bRedo").disabled = !(o && D.redo.length);
  $("#pageTotal").textContent = "/ " + (o ? D.pages.length : 0);
  document.title = o ? (D.dirty ? "• " : "") + T("ui.title.doc", {name: D.name}) : T("ui.title.app");
}

/* ================================================================== tools UI */
const SHORT = {select: T("short.select"), hand: T("short.hand"), text: T("short.text"), highlight: T("short.highlight"), underline: T("short.underline"), strike: T("short.strike"), draw: T("short.draw"), rect: T("short.rect"), ellipse: T("short.ellipse"), note: T("short.note"), image: T("short.image"), redact: T("short.redact")};
const isPhone = () => matchMedia("(max-width:820px)").matches;
function buildRail() {
  const rail = $("#rail");
  for (const t of TOOLS) {
    if (t === "-") { rail.appendChild(document.createElement("hr")); continue; }
    const [key, ic, name, sc] = t;
    const b = document.createElement("button");
    b.className = "tool"; b.dataset.tool = key; b.title = `${name} (${sc})`; b.setAttribute("aria-label", name);
    b.innerHTML = icon(ic) + `<span class="tl">${esc(SHORT[key] || name)}</span>`;
    b.onclick = () => { $("#app").classList.remove("pages-open"); setTool(key); };
    rail.appendChild(b);
  }
  const g = document.createElement("div"); g.className = "grow"; rail.appendChild(g);
  const p = document.createElement("button"); p.className = "tool pages-btn"; p.title = T("ui.pages.toggle"); p.setAttribute("aria-label", T("ui.pages"));
  p.innerHTML = icon("panel") + `<span class="tl">${esc(T("short.pages"))}</span>`;
  // Desktop: the pages panel is a column. Phone: it is a sheet that slides up over the document.
  p.onclick = () => { if (isPhone()) $("#app").classList.toggle("pages-open"); else $("#side").classList.toggle("hidden"); };
  rail.appendChild(p);
}
function setTool(key) {
  if (!D) return;
  if (key === "image" && S.tool !== "image") S.pendingImage = null;
  S.tool = key;
  document.querySelectorAll("#rail .tool").forEach(b => b.classList.toggle("on", b.dataset.tool === key));
  const cur = document.querySelector("#rail .tool.on"); if (cur && isPhone()) cur.scrollIntoView({inline: "center", block: "nearest"});
  const t = TOOLS.find(x => x[0] === key);
  $("#toolName").textContent = t[2]; $("#hint").textContent = t[4];
  const hasColor = key in COLORS;
  document.querySelectorAll(".o-color").forEach(e => e.classList.toggle("hidden", !hasColor));
  document.querySelectorAll(".o-width").forEach(e => e.classList.toggle("hidden", !["draw", "rect", "ellipse"].includes(key)));
  document.querySelectorAll(".o-font").forEach(e => e.classList.toggle("hidden", key !== "text"));
  if (hasColor) $("#colorIn").value = S.colors[key];
  $("#viewer").className = "t-" + key;
  if (key !== "select") clearSel();
  if (key === "image" && !S.pendingImage) $("#imgIn").click();
}
$("#colorIn").oninput = e => { S.colors[S.tool] = e.target.value; };
$("#widthIn").oninput = e => { S.width = parseFloat(e.target.value) || 2; };
$("#fontIn").onchange = e => { S.font = e.target.value; };
$("#sizeIn").oninput = e => { S.size = parseInt(e.target.value) || 12; };

/* ================================================================== selection & hits */
function clearSel() { if (S.sel && S.sel.el) S.sel.el.remove(); S.sel = null; }
function select(i, id) {
  clearSel();
  const it = D.pages[i].items.find(x => x.id === id);
  if (!it) return;
  const b = bbox(it), el = svgEl("rect", {class: "sel"}, S.els[i]._fx);
  setRect(el, [b[0] - 3, b[1] - 3, b[2] + 3, b[3] + 3]);
  S.sel = {i, id, el, b};
  $("#hint").textContent = ["text", "note"].includes(it.t) ? T("hint.selected.editable", {item: ITEM_NAMES[it.t]}) : T("hint.selected", {item: ITEM_NAMES[it.t]});
}
function setRect(el, r) { el.setAttribute("x", r[0]); el.setAttribute("y", r[1]); el.setAttribute("width", Math.max(0, r[2] - r[0])); el.setAttribute("height", Math.max(0, r[3] - r[1])); }
function hitItem(m, p) {
  const {edits, masks} = pageLayers(m), stack = [...edits, ...masks];
  for (let k = stack.length - 1; k >= 0; k--) {
    const b = bbox(stack[k]);
    if (p[0] >= b[0] - 3 && p[0] <= b[2] + 3 && p[1] >= b[1] - 3 && p[1] <= b[3] + 3) return stack[k];
  }
  return null;
}
function drawHits() {
  S.els.forEach(el => el._fx.querySelectorAll(".hit").forEach(h => h.remove()));
  S.hits.forEach((h, n) => { const el = S.els[h.i]; if (el) setRect(svgEl("rect", {class: "hit" + (n === S.hitIdx ? " cur" : "")}, el._fx), h.r); });
}

/* ================================================================== editing operations */
function addItem(i, it) {
  checkpoint();
  it.id = uid();
  D.pages[i].items.push(it);
  refreshItems(i);
  return it;
}
async function markup(i, kind, r, click) {
  const runs = await textRuns(D.pages[i]);
  const small = r[2] - r[0] < 3 && r[3] - r[1] < 3, rects = [];
  for (const run of runs) {
    const n = run.str.length, cw = (run.x1 - run.x0) / n;
    if (small) {
      if (click[0] < run.x0 || click[0] > run.x1 || click[1] < run.y0 || click[1] > run.y1) continue;
      let k = Math.floor((click[0] - run.x0) / cw), a = k, b = k + 1;
      while (a > 0 && !/\s/.test(run.str[a - 1])) a--;
      while (b < n && !/\s/.test(run.str[b])) b++;
      rects.push([run.x0 + a * cw, run.y0, run.x0 + b * cw, run.y1]);
      continue;
    }
    if (run.y1 < r[1] - 1 || run.y0 > r[3] + 1 || run.x1 < r[0] || run.x0 > r[2]) continue;
    let a = Math.max(0, Math.floor((Math.max(r[0], run.x0) - run.x0) / cw));
    let b = Math.min(n, Math.ceil((Math.min(r[2], run.x1) - run.x0) / cw));
    while (a < b && /\s/.test(run.str[a])) a++;
    while (b > a && /\s/.test(run.str[b - 1])) b--;
    if (b > a) rects.push([run.x0 + a * cw, run.y0, run.x0 + b * cw, run.y1]);
  }
  if (!rects.length) {
    if (kind === "hl" && !small && r[3] - r[1] > 4) rects.push(r);
    else return toast(T("toast.notext"));
  }
  addItem(i, {t: kind, rects, color: S.colors[{hl: "highlight", ul: "underline", st: "strike"}[kind]]});
}
async function textDialog(title, text, size, font, color) {
  await document.fonts.load(`16px ${FONTS[font].css}`).catch(() => {});
  return modal(title, `
    <textarea class="field" name="t" placeholder="${esc(T("modal.text.placeholder"))}" style="font-family:${FONTS[font].css}">${esc(text)}</textarea>
    <label>${esc(T("ui.font"))} <select class="field" name="font">
      <option value="sans">${esc(T("font.sans"))}</option><option value="serif">${esc(T("font.serif"))}</option><option value="mono">${esc(T("font.mono"))}</option></select></label>
    <label>${esc(T("ui.size"))} <input class="field" type="number" name="size" min="4" max="144" value="${size}" style="width:80px"></label>
    <label>${esc(T("ui.color"))} <input type="color" class="swatch" name="color" value="${color}"></label>
    <p class="note">${esc(T("modal.text.confirmhint"))}</p>`,
    {ok: T("modal.text.ok"), init: m => {
      const f = m.querySelector("[name=font]"); f.value = font;
      f.onchange = () => m.querySelector("textarea").style.fontFamily = FONTS[f.value].css;
    }});
}
async function makeText(v) {
  const size = Math.max(4, Math.min(144, +v.size || 12));
  await Promise.all(Object.values(FONTS).map(f => document.fonts.load(`${size}px ${f.css}`))).catch(() => {});
  const [tw, th] = measure(v.t, size, v.font);
  return {text: v.t, size, font: v.font, color: v.color, tw, th};
}
async function deleteSelected() {
  if (!S.sel) return;
  const {i, id} = S.sel;
  clearSel(); checkpoint();
  D.pages[i].items = D.pages[i].items.filter(x => x.id !== id);
  refreshItems(i);
}
async function editItem(i, it) {
  if (it.t === "text") {
    const v = await textDialog(T("modal.edittext.title"),it.text, it.size, it.font, it.color);
    if (!v || !v.t.trim()) return;
    const n = await makeText(v);
    checkpoint(); Object.assign(it, n); refreshItems(i); select(i, it.id);
  } else if (it.t === "note") {
    const r = await modal(T("modal.editnote.title"), `<textarea class="field" name="t">${esc(it.text)}</textarea>`, {ok: T("modal.editnote.ok")});
    if (r) { checkpoint(); it.text = r.t; refreshItems(i); }
  }
}

/* ================================================================== pointer interaction */
let drag = null, pan = null;
function dispPt(e, i) {
  const r = S.els[i].getBoundingClientRect(), [Wd, Hd] = dispSize(D.pages[i]);
  return [Math.max(0, Math.min(Wd, (e.clientX - r.left) / S.z)), Math.max(0, Math.min(Hd, (e.clientY - r.top) / S.z))];
}
const unPt = (i, p) => toUnrot(D.pages[i], p[0], p[1]);
function unRect(i, a, b) { const r = norm(a, b); return norm(unPt(i, [r[0], r[1]]), unPt(i, [r[2], r[3]])); }

async function onDown(e, i) {
  if (e.button === 1 || (S.tool === "hand" && e.button === 0)) {
    e.preventDefault();
    const v = $("#viewer"); pan = {x: e.clientX, y: e.clientY, sl: v.scrollLeft, st: v.scrollTop}; v.classList.add("panning");
    return;
  }
  if (e.button !== 0) return;
  const el = S.els[i], m = D.pages[i], p = dispPt(e, i);
  setCur(i);
  if (S.tool === "select") {
    const it = hitItem(m, unPt(i, p));
    if (!it) { clearSel(); $("#hint").textContent = TOOLS[0][4]; return; }
    select(i, it.id);
    if (e.pointerType === "touch") {
      const last = S.lastTap; S.lastTap = {id: it.id, t: Date.now()};
      if (last && last.id === it.id && Date.now() - last.t < 450) { S.lastTap = null; editItem(i, it); return; }
    }
    el._ov.setPointerCapture(e.pointerId);
    drag = {kind: "move", i, start: p, it, node: el._items.querySelector(`[data-id="${it.id}"]`)};
    return;
  }
  if (S.tool === "note") {
    const r = await modal(T("modal.newnote.title"), `<textarea class="field" name="t" placeholder="${esc(T("modal.newnote.placeholder"))}"></textarea>`, {ok: T("modal.newnote.ok")});
    if (r && r.t.trim()) { const [x, y] = unPt(i, p); addItem(i, {t: "note", x, y, text: r.t, color: S.colors.note}); }
    return;
  }
  if (S.tool === "image" && !S.pendingImage) { $("#imgIn").click(); return; }
  el._ov.setPointerCapture(e.pointerId);
  if (S.tool === "draw") {
    const node = svgEl("polyline", {fill: "none", stroke: S.colors.draw, "stroke-width": S.width, "stroke-linecap": "round", "stroke-linejoin": "round", points: p.join(",")}, el._disp);
    drag = {kind: "ink", i, pts: [p], node};
    return;
  }
  const node = svgEl("rect", {class: "drag" + (S.tool === "redact" ? " red" : "")}, el._disp);
  setRect(node, [p[0], p[1], p[0], p[1]]);
  drag = {kind: "rect", i, start: p, node};
}
window.addEventListener("pointermove", e => {
  if (pan) { const v = $("#viewer"); v.scrollLeft = pan.sl - (e.clientX - pan.x); v.scrollTop = pan.st - (e.clientY - pan.y); return; }
  if (!drag) return;
  const p = dispPt(e, drag.i);
  if (drag.kind === "rect") setRect(drag.node, norm(drag.start, p));
  else if (drag.kind === "ink") { drag.pts.push(p); drag.node.setAttribute("points", drag.pts.map(q => q.join(",")).join(" ")); }
  else if (drag.kind === "move" && S.sel) {
    const a = unPt(drag.i, drag.start), b = unPt(drag.i, p), dx = b[0] - a[0], dy = b[1] - a[1];
    if (drag.node) drag.node.setAttribute("transform", `translate(${dx},${dy})`);
    const s = S.sel.b; setRect(S.sel.el, [s[0] - 3 + dx, s[1] - 3 + dy, s[2] + 3 + dx, s[3] + 3 + dy]);
  }
});
// Touch: let one finger scroll the document, except when it starts on an item (Select) or a drawing tool is active.
function onTouchStart(e, i) {
  if (!D || e.touches.length !== 1 || S.tool === "hand") return;
  if (S.tool === "select" && !hitItem(D.pages[i], unPt(i, dispPt(e.touches[0], i)))) return;
  e.preventDefault();
}
// The browser took over the gesture (scroll): drop any half-finished drag.
window.addEventListener("pointercancel", () => {
  if (pan) { pan = null; $("#viewer").classList.remove("panning"); }
  if (drag) { const d = drag; drag = null; if (d.node && d.kind !== "move") d.node.remove(); refreshItems(d.i); }
});
window.addEventListener("pointerup", async e => {
  if (pan) { pan = null; $("#viewer").classList.remove("panning"); return; }
  if (!drag) return;
  const d = drag; drag = null;
  const i = d.i, p = dispPt(e, i);
  if (d.kind === "ink") {
    d.node.remove();
    if (d.pts.length > 1) addItem(i, {t: "ink", pts: d.pts.map(q => unPt(i, q)), color: S.colors.draw, w: S.width});
    return;
  }
  if (d.kind === "move") {
    const a = unPt(i, d.start), b = unPt(i, p), dx = b[0] - a[0], dy = b[1] - a[1];
    if (Math.abs(dx) + Math.abs(dy) > 1) { checkpoint(); translate(d.it, dx, dy); }
    refreshItems(i);
    return;
  }
  d.node.remove();
  const dr = norm(d.start, p), small = dr[2] - dr[0] < 4 && dr[3] - dr[1] < 4;
  const r = unRect(i, d.start, p), t = S.tool;
  if (t === "text") {
    const v = await textDialog(T("modal.addtext.title"), "",S.size, S.font, S.colors.text);
    if (!v || !v.t.trim()) return;
    S.size = +v.size; S.font = v.font; S.colors.text = v.color;
    $("#sizeIn").value = v.size; $("#fontIn").value = v.font; $("#colorIn").value = v.color;
    const [x, y] = unPt(i, [dr[0], dr[1]]);
    const it = addItem(i, {t: "text", x, y, rot: totalRot(D.pages[i]), ...(await makeText(v))});
    setTool("select"); select(i, it.id);
  } else if (t === "highlight") markup(i, "hl", r, unPt(i, d.start));
  else if (t === "underline") markup(i, "ul", r, unPt(i, d.start));
  else if (t === "strike") markup(i, "st", r, unPt(i, d.start));
  else if (t === "rect" || t === "ellipse") { if (!small) addItem(i, {t: t === "rect" ? "rect" : "ell", r, color: S.colors[t], w: S.width}); }
  else if (t === "redact") {
    if (small || r[2] <= r[0] || r[3] <= r[1]) return;
    addItem(i, {t: "redact", r});
    if (!S.redactTold) { S.redactTold = true; toast(T("toast.redactinfo")); }
  } else if (t === "image" && S.pendingImage) {
    const im = D.images[S.pendingImage];
    let rr = r;
    if (small) {
      const sc = Math.min(1, 220 / Math.max(im.w, im.h)), [x, y] = unPt(i, d.start);
      rr = [x, y, x + im.w * sc, y + im.h * sc];
    } else {
      const bw = r[2] - r[0], bh = r[3] - r[1], sc = Math.min(bw / im.w, bh / im.h);
      rr = [r[0], r[1], r[0] + im.w * sc, r[1] + im.h * sc];
    }
    addItem(i, {t: "img", r: rr, img: S.pendingImage});
  }
});
async function onDbl(e, i) {
  if (S.tool !== "select" || !D) return;
  const it = hitItem(D.pages[i], unPt(i, dispPt(e, i)));
  if (it) editItem(i, it);
}

/* ================================================================== images */
const readDataURL = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
function loadImage(src) { return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; }); }
$("#imgIn").onchange = async e => {
  const f = e.target.files[0]; e.target.value = "";
  if (!f) { if (!S.pendingImage) setTool("select"); return; }
  try {
    let data = await readDataURL(f);
    const im = await loadImage(data);
    let type = "jpg";
    if (!/^data:image\/jpe?g/i.test(data)) {   // anything else -> PNG (keeps transparency)
      const c = document.createElement("canvas"); c.width = im.naturalWidth; c.height = im.naturalHeight;
      c.getContext("2d").drawImage(im, 0, 0); data = c.toDataURL("image/png"); type = "png";
    }
    const id = uid();
    D.images[id] = {data, type, w: im.naturalWidth, h: im.naturalHeight};
    S.pendingImage = id;
    $("#hint").textContent = T("hint.placeimage");
  } catch { toast(T("toast.cantloadimage"), true); }
};

/* ================================================================== building the output PDF */
const dataBytes = d => Uint8Array.from(atob(d.split(",")[1]), c => c.charCodeAt(0));
// Draw visible edits directly into pixels. Embedding the original text or image
// in the output, even behind an opaque PDF drawing, would leave it recoverable.
async function paintEdit(ctx, it, images) {
  ctx.save();
  try {
    ctx.fillStyle = ctx.strokeStyle = it.color || "#000";
    ctx.lineWidth = it.w || 1;
    ctx.lineCap = ctx.lineJoin = "round";
    if (it.t === "text") {
      const font = `${it.size}px ${FONTS[it.font].css}`;
      await document.fonts.load(font);
      ctx.font = font;
      ctx.translate(it.x, it.y);
      ctx.rotate(-it.rot * Math.PI / 180);
      it.text.split("\n").forEach((line, k) => ctx.fillText(line, 0, it.size * (ASC + k * LINE)));
    } else if (it.t === "img") {
      const [x, y, right, bottom] = it.r;
      const img = new Image();
      img.src = images[it.img].data;
      await img.decode();
      ctx.drawImage(img, x, y, right - x, bottom - y);
    } else if (it.t === "hl") {
      ctx.globalCompositeOperation = "multiply";
      ctx.globalAlpha = 0.45;
      for (const [x, y, right, bottom] of it.rects) ctx.fillRect(x, y, right - x, bottom - y);
    } else if (it.t === "ul" || it.t === "st") {
      for (const [left, top, right, bottom] of it.rects) {
        const h = bottom - top, y = it.t === "ul" ? bottom - h * 0.1 : top + h * 0.55;
        ctx.lineWidth = Math.max(0.8, h * 0.08);
        ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke();
      }
    } else if (it.t === "ink") {
      ctx.beginPath();
      for (const [x, y] of it.pts) ctx.lineTo(x, y);
      ctx.stroke();
    } else if (it.t === "rect" || it.t === "ell") {
      const [x, y, right, bottom] = it.r, w = right - x, h = bottom - y;
      if (it.t === "rect") ctx.strokeRect(x, y, w, h);
      else {
        ctx.beginPath(); ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, 2 * Math.PI); ctx.stroke();
      }
    } else throw new Error("Unsupported page edit");
  } finally { ctx.restore(); }
}
async function rasterize(m, edits, masks, images) {
  // The SVG overlay uses unrotated crop-box coordinates. PDF.js also applies
  // /UserUnit, so use the actual viewport and map both layers to identical pixels.
  const scale = Math.min(3, 5000 / Math.max(m.W, m.H), Math.sqrt(15e6 / (m.W * m.H)));
  const c = document.createElement("canvas");
  c.width = Math.ceil(m.W * scale); c.height = Math.ceil(m.H * scale);
  const sx = c.width / m.W, sy = c.height / m.H;
  try {
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    if (m.s >= 0) {
      const pg = await getPage(m);
      const vp = pg.getViewport({scale: scale / pg.userUnit, rotation: 0});
      await pg.render({canvasContext: ctx, viewport: vp, intent: "display",
        transform: [c.width / vp.width, 0, 0, c.height / vp.height, 0, 0]}).promise;
    }
    ctx.setTransform(sx, 0, 0, sy, 0, 0);
    for (const it of edits) if (it.t !== "note") await paintEdit(ctx, it, images);
    ctx.resetTransform();
    ctx.fillStyle = "#000";
    // Outward rounding prevents anti-aliased edges retaining partial source pixels.
    for (const {r} of masks) {
      const [l, t, right, bottom] = r;
      if (!r.every(Number.isFinite) || !(right > l && bottom > t && right > 0 && bottom > 0 && l < m.W && t < m.H))
        throw new Error("Invalid redaction area");
      const x = Math.floor(l * sx), y = Math.floor(t * sy);
      ctx.fillRect(x, y, Math.ceil(right * sx) - x, Math.ceil(bottom * sy) - y);
    }
    const blob = await new Promise(res => c.toBlob(res, "image/jpeg", 0.92));
    if (!blob || ctx.isContextLost?.()) throw new Error("Page rendering failed");
    return new Uint8Array(await blob.arrayBuffer());
  } finally { c.width = c.height = 0; }
}
// copyPages follows indirect references. An ordinary page's link, widget or
// shared image dictionary can otherwise pull the original masked page back
// into the file. Flatten that page too if the copy would include such data.
function unsafePageCopy(doc, marked) {
  if (!marked.size) return () => false;
  const protectedObjects = new Set();
  const protectImages = resources => {
    const objects = resources?.lookup(PDFName.of("XObject"));
    if (objects instanceof PDFDict) for (const key of objects.keys()) protect(objects.lookup(key));
  };
  const protect = value => {
    if (!value || protectedObjects.has(value)) return;
    protectedObjects.add(value);
    if (value instanceof PDFArray) for (let i = 0; i < value.size(); i++) protect(value.lookup(i));
    if (value instanceof PDFStream) {
      // Scans can be inside nested Form XObjects, or split into an image and a mask.
      protectImages(value.dict.lookup(PDFName.of("Resources")));
      for (const k of ["Mask", "SMask"]) {
        const mask = value.dict.lookup(PDFName.of(k));
        if (mask instanceof PDFStream) protect(mask);
      }
    }
  };
  for (const index of marked) {
    const node = doc.getPage(index).node;
    protect(node);
    for (const key of ["Contents", "Annots", "Thumb", "Metadata"]) protect(node.lookup(PDFName.of(key)));
    protectImages(node.Resources());
  }
  const cache = new Map();
  return index => {
    if (cache.has(index)) return cache.get(index);
    const seen = new Set(), stack = [doc.getPage(index).node];
    while (stack.length) {
      const current = stack.pop();
      const obj = current instanceof PDFRef ? doc.context.lookup(current) : current;
      if (!obj || seen.has(obj)) continue;
      if (protectedObjects.has(obj)) { cache.set(index, true); return true; }
      seen.add(obj);
      if (obj instanceof PDFStream) stack.push(obj.dict);
      else if (obj instanceof PDFArray) {
        for (let i = 0; i < obj.size(); i++) stack.push(obj.get(i));
      } else if (obj instanceof PDFDict) {
        // Match PDFObjectCopier: pages inherit resources but omit the page tree.
        const isPage = obj instanceof PDFPageLeaf;
        if (isPage) stack.push(obj.Resources());
        for (const [k, value] of obj.entries()) if (!isPage || k !== PDFName.of("Parent")) stack.push(value);
      }
    }
    cache.set(index, false); return false;
  };
}
async function buildPdf(pages) {
  const out = await PDFDocument.create();
  out.registerFontkit(window.fontkit);
  const libs = {}, unsafe = {}, fonts = {}, imgs = {};
  const lib = async s => {
    if (!(s in libs)) {
      try {
        const d = await PDFDocument.load(D.srcs[s].bytes, {ignoreEncryption: true, updateMetadata: false});
        libs[s] = d.isEncrypted ? null : d;
      } catch { libs[s] = null; }
      if (!libs[s]) toast(T("toast.protected"));
      else unsafe[s] = unsafePageCopy(libs[s], new Set(D.pages.filter(m => m.s === s && hasRedactions(m)).map(m => m.p)));
    }
    return libs[s];
  };
  const font = async f => fonts[f] ||= await out.embedFont(new Uint8Array(await (await fetch(FONTS[f].file)).arrayBuffer()), {subset: true});
  const image = async id => imgs[id] ||= (D.images[id].type === "jpg" ? out.embedJpg(dataBytes(D.images[id].data)) : out.embedPng(dataBytes(D.images[id].data)));

  for (const m of pages) {
    const {edits, masks} = pageLayers(m);
    let page, view = m.view;
    const L = m.s >= 0 && !masks.length ? await lib(m.s) : null;
    if (masks.length || (m.s >= 0 && (!L || unsafe[m.s](m.p)))) {
      const jpg = await out.embedJpg(await rasterize(m, masks.length ? edits : [], masks, D.images));
      page = out.addPage([m.W, m.H]); view = [0, 0, m.W, m.H];
      page.drawImage(jpg, {x: 0, y: 0, width: m.W, height: m.H});
      const unit = m.s >= 0 ? (await getPage(m)).userUnit : 1;
      if (unit !== 1) page.node.set(PDFName.of("UserUnit"), out.context.obj(unit));
    } else if (m.s < 0) {
      page = out.addPage([m.W, m.H]); view = [0, 0, m.W, m.H];
    } else {
      [page] = await out.copyPages(L, [m.p]);
      out.addPage(page);
    }
    page.setRotation(degrees(totalRot(m)));
    const X = x => view[0] + x, Y = y => view[3] - y;
    for (const it of edits) {
      // Only notes entirely outside all masks can remain interactive.
      if (masks.length && it.t !== "note") continue;
      const col = it.color ? pdfRgb(it.color) : undefined;
      if (it.t === "text") {
        const f = await font(it.font);
        it.text.split("\n").forEach((line, k) => {
          if (!line) return;
          const [ox, oy] = rotL(0, it.size * ASC + k * it.size * LINE, it.rot);
          page.drawText(line, {x: X(it.x + ox), y: Y(it.y + oy), size: it.size, font: f, color: col, rotate: degrees(it.rot)});
        });
      } else if (it.t === "hl") {
        for (const r of it.rects) page.drawRectangle({x: X(r[0]), y: Y(r[3]), width: r[2] - r[0], height: r[3] - r[1], color: col, opacity: 0.45, blendMode: BlendMode.Multiply});
      } else if (it.t === "ul" || it.t === "st") {
        for (const r of it.rects) {
          const h = r[3] - r[1], y = it.t === "ul" ? r[3] - h * 0.1 : (r[1] + r[3]) / 2 + h * 0.05;
          page.drawLine({start: {x: X(r[0]), y: Y(y)}, end: {x: X(r[2]), y: Y(y)}, thickness: Math.max(0.8, h * 0.08), color: col});
        }
      } else if (it.t === "ink") {
        const path = "M " + it.pts.map(p => `${p[0]} ${p[1]}`).join(" L ");
        page.drawSvgPath(path, {x: view[0], y: view[3], borderColor: col, borderWidth: it.w, borderLineCap: LineCapStyle.Round});
      } else if (it.t === "rect") {
        const r = it.r;
        page.drawRectangle({x: X(r[0]), y: Y(r[3]), width: r[2] - r[0], height: r[3] - r[1], borderColor: col, borderWidth: it.w});
      } else if (it.t === "ell") {
        const r = it.r;
        page.drawEllipse({x: X((r[0] + r[2]) / 2), y: Y((r[1] + r[3]) / 2), xScale: (r[2] - r[0]) / 2, yScale: (r[3] - r[1]) / 2, borderColor: col, borderWidth: it.w});
      } else if (it.t === "img") {
        const r = it.r, im = await image(it.img);
        page.drawImage(im, {x: X(r[0]), y: Y(r[3]), width: r[2] - r[0], height: r[3] - r[1]});
      } else if (it.t === "note") {
        const [cr, cg, cb] = hexRgb(it.color);
        const annot = out.context.obj({
          Type: "Annot", Subtype: "Text", Name: "Comment", F: 4, Open: false,
          Rect: [X(it.x), Y(it.y + NOTE), X(it.x + NOTE), Y(it.y)],
          Contents: PDFHexString.fromText(it.text), T: PDFHexString.fromText("nocostpdfedit"), C: [cr, cg, cb],
        });
        page.node.addAnnot(out.context.register(annot));
      }
    }
  }
  out.setProducer("nocostpdfedit"); out.setCreator("nocostpdfedit");
  return out.save();
}

/* ================================================================== save / export */
function download(blob, name) {
  const u = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 10000);
}
async function makeBlob(pages = D.pages) {
  const doc = D, revision = D.revision;
  busy(true);
  try {
    // Never hand out a stale or partially updated copy if a mark changed mid-export.
    if (drag) throw new Error("Finish the current edit before saving.");
    const bytes = await buildPdf(pages);
    if (doc !== D || doc.revision !== revision || drag) throw new Error("Document changed. Save again.");
    return new Blob([bytes], {type: "application/pdf"});
  }
  catch (e) { console.error(e); toast(T("toast.savefailed", {error: e.message || e}), true); return null; }
  finally { busy(false); }
}
async function writeTo(handle, blob, redacted = false) {
  const doc = D, revision = D.revision;
  const w = await handle.createWritable(); await w.write(blob); await w.close();
  if (doc !== D) return;
  // An Undo in the original editing session must not overwrite a redacted copy.
  D.handle = redacted ? null : handle;
  if (!redacted) D.name = handle.name;
  if (revision === D.revision) setDirty(false);
  toast(T("toast.saved", {name: handle.name}));
}
async function save() {
  if (!D) return;
  if (D.pages.some(hasRedactions)) return saveAs();
  if (D.handle && D.handle.createWritable) {
    const blob = await makeBlob(); if (!blob) return;
    try { return await writeTo(D.handle, blob); } catch (e) { if (e.name === "AbortError" || e.name === "NotAllowedError") return; }
  }
  return saveAs();
}
async function saveAs() {
  if (!D) return;
  const doc = D, revision = D.revision;
  const redacted = D.pages.some(hasRedactions);
  const suggestedName = redacted ? D.name.replace(/(?:-redacted)?\.pdf$/i, "") + "-redacted.pdf" : D.name;
  let handle = null;
  if (window.showSaveFilePicker) {
    try { handle = await showSaveFilePicker({suggestedName, types: [{description: "PDF", accept: {"application/pdf": [".pdf"]}}]}); }
    catch (e) { if (e.name === "AbortError") return; }
  }
  if (doc !== D || doc.revision !== revision) return;
  const blob = await makeBlob(); if (!blob) return;
  if (handle) return writeTo(handle, blob, redacted);
  if (redacted) D.handle = null;
  download(blob, suggestedName); setDirty(false); toast(T("toast.downloading"));
}
async function extractPages() {
  const n = D.pages.length;
  const v = await promptBox(T("modal.extract.title"), T("modal.extract.body", {n}),String(S.cur + 1));
  if (!v) return;
  const idx = [];
  for (const part of v.replace(/\s/g, "").split(",")) {
    if (!part) continue;
    const [a, b] = part.split("-").map(x => parseInt(x));
    if (isNaN(a)) continue;
    for (let k = a; k <= (isNaN(b) ? a : b); k++) if (k >= 1 && k <= n) idx.push(k - 1);
  }
  if (!idx.length) return toast(T("toast.badpages"), true);
  const blob = await makeBlob(idx.map(k => D.pages[k]));
  if (blob) download(blob, "selected-pages.pdf");
}
async function exportPng() {
  const m = D.pages[S.cur];
  const blob = await makeBlob([m]); if (!blob) return;
  busy(true);
  try {
    const doc = await pdfjsLib.getDocument({...PDFJS_OPTS, data: new Uint8Array(await blob.arrayBuffer())}).promise;
    const pg = await doc.getPage(1), vp = pg.getViewport({scale: 3});
    const c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height;
    await pg.render({canvasContext: c.getContext("2d"), viewport: vp, intent: "print"}).promise;
    c.toBlob(b => download(b, `page-${S.cur + 1}.png`), "image/png");
    doc.destroy();
  } finally { busy(false); }
}

/* ================================================================== page operations */
function pageOp(fn) { if (!D) return; checkpoint(); clearSel(); const go = fn(S.cur); rebuild(); if (go != null) scrollToPage(go); }
const rotatePage = deg => pageOp(i => { const m = D.pages[i]; m.rot = ((m.rot + deg) % 360 + 360) % 360; return i; });
async function deletePage() {
  if (!D) return;
  if (D.pages.length === 1) return toast(T("toast.lastpage"), true);
  if (await confirmBox(T("modal.deletepage.title"), T("modal.deletepage.body", {n: S.cur + 1}), T("modal.deletepage.ok"), true))
    pageOp(i => { D.pages.splice(i, 1); return Math.min(i, D.pages.length - 1); });
}
const insertBlank = () => pageOp(i => { const m = D.pages[i]; D.pages.splice(i + 1, 0, blankPage(m.W, m.H)); return i + 1; });
const duplicatePage = () => pageOp(i => {
  const c = clone(D.pages[i]); c.id = uid(); c.items.forEach(it => it.id = uid());
  D.pages.splice(i + 1, 0, c); return i + 1;
});
const movePage = d => pageOp(i => {
  const j = i + d; if (j < 0 || j >= D.pages.length) return i;
  const [m] = D.pages.splice(i, 1); D.pages.splice(j, 0, m); return j;
});
async function mergeFiles(files) {
  for (const f of files) {
    const src = await loadSource(new Uint8Array(await f.arrayBuffer()), f.name);
    if (!src) continue;
    D.srcs.push(src);
    const add = await pagesFrom(D.srcs.length - 1);
    checkpoint();
    D.pages.push(...add);
  }
  rebuild();
  if (files.length) toast(T("toast.merged"));
}
function pageMenu(anchor, at) {
  menu(anchor, [
    {icon: "rotate", label: T("page.rotateright"), run: () => rotatePage(90)},
    {icon: "rotl", label: T("page.rotateleft"), run: () => rotatePage(-90)},
    "-",
    {icon: "up", label: T("page.moveup"), disabled: S.cur === 0, run: () => movePage(-1)},
    {icon: "down", label: T("page.movedown"), disabled: S.cur >= D.pages.length - 1, run: () => movePage(1)},
    "-",
    {icon: "file-plus", label: T("page.insertblank"), run: insertBlank},
    {icon: "copy", label: T("page.duplicate"), run: duplicatePage},
    {icon: "png", label: T("page.saveimage"), run: exportPng},
    "-",
    {icon: "trash", label: T("page.delete"), run: deletePage},
  ], at);
}

/* ================================================================== search */
async function findNext(back = false) {
  const q = $("#searchIn").value.trim().toLowerCase();
  if (!D || !q) return;
  if (q !== S.lastQ) {
    S.lastQ = q; S.hits = []; S.hitIdx = 0;
    busy(true);
    try {
      for (let i = 0; i < D.pages.length; i++) {
        for (const run of await textRuns(D.pages[i])) {
          const s = run.str.toLowerCase(), cw = (run.x1 - run.x0) / s.length;
          for (let k = s.indexOf(q); k >= 0; k = s.indexOf(q, k + 1))
            S.hits.push({i, r: [run.x0 + k * cw, run.y0, run.x0 + (k + q.length) * cw, run.y1]});
        }
      }
    } finally { busy(false); }
  } else if (S.hits.length) S.hitIdx = (S.hitIdx + (back ? -1 : 1) + S.hits.length) % S.hits.length;
  if (!S.hits.length) { $("#searchLbl").textContent = T("search.none"); drawHits(); return; }
  $("#searchLbl").textContent = T("search.count", {n: S.hitIdx + 1, total: S.hits.length});
  drawHits();
  const h = S.hits[S.hitIdx], el = S.els[h.i], v = $("#viewer"), node = el._fx.querySelector(".hit.cur");
  if (node) {
    const br = node.getBoundingClientRect(), vr = v.getBoundingClientRect();
    v.scrollTop += br.top - vr.top - v.clientHeight / 2;
    v.scrollLeft += br.left - vr.left - v.clientWidth / 2;
  }
}
$("#searchIn").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); findNext(e.shiftKey); } });
$("#searchIn").addEventListener("input", e => { if (!e.target.value) { S.hits = []; S.lastQ = ""; $("#searchLbl").textContent = ""; drawHits(); } });

/* ================================================================== files & menus */
async function openDialog() {
  if (window.showOpenFilePicker) {
    try {
      const [h] = await showOpenFilePicker({types: [{description: "PDF", accept: {"application/pdf": [".pdf"]}}]});
      return openFile(await h.getFile(), h);
    } catch (e) { if (e.name === "AbortError") return; }
  }
  $("#fileIn").click();
}
$("#fileIn").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (f) openFile(f); };
$("#mergeIn").onchange = e => { const f = [...e.target.files]; e.target.value = ""; if (f.length) mergeFiles(f); };
function mainMenu(anchor) {
  const o = !!D;
  menu(anchor, [
    {icon: "file-plus", label: T("menu.new"), run: newDoc},
    {icon: "open", label: T("menu.open"), kbd: "Ctrl+O", run: openDialog},
    "-",
    {icon: "save", label: T("menu.save"), kbd: "Ctrl+S", disabled: !o, run: save},
    {icon: "saveas", label: T("menu.saveas"), kbd: "Ctrl+Shift+S", disabled: !o, run: saveAs},
    "-",
    {icon: "merge", label: T("menu.merge"), disabled: !o, run: () => $("#mergeIn").click()},
    {icon: "scissors", label: T("menu.extract"), disabled: !o, run: extractPages},
    {icon: "png", label: T("page.saveimage"), disabled: !o, run: exportPng},
    "-",
    {icon: "x", label: T("menu.close"), disabled: !o, run: closeDoc},
  ]);
}
$("#bMenu").onclick = e => mainMenu(e.currentTarget);
$("#bOpen").onclick = openDialog; $("#wOpen").onclick = openDialog; $("#wNew").onclick = newDoc;
$("#bSave").onclick = save;
$("#bUndo").onclick = undo; $("#bRedo").onclick = redo;
$("#bZin").onclick = () => setZoom(S.z * 1.2); $("#bZout").onclick = () => setZoom(S.z / 1.2); $("#bFit").onclick = fitWidth;
$("#bRot").onclick = () => rotatePage(90); $("#bDel").onclick = deletePage; $("#bMore").onclick = e => pageMenu(e.currentTarget);
$("#pageIn").addEventListener("keydown", e => { if (e.key === "Enter") { const n = parseInt(e.target.value) - 1; if (n >= 0 && n < S.els.length) scrollToPage(n); } });

/* ================================================================== keyboard, wheel, drop */
document.addEventListener("keydown", e => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || document.querySelector(".backdrop");
  const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey;
  if (document.querySelector(".backdrop")) return;
  if (c && k === "o") { e.preventDefault(); openDialog(); return; }
  if (c && k === "s") { e.preventDefault(); e.shiftKey ? saveAs() : save(); return; }
  if (c && k === "f") { e.preventDefault(); $("#searchIn").focus(); $("#searchIn").select(); return; }
  if (c && (k === "=" || k === "+")) { e.preventDefault(); setZoom(S.z * 1.2); return; }
  if (c && k === "-") { e.preventDefault(); setZoom(S.z / 1.2); return; }
  if (c && k === "0") { e.preventDefault(); fitWidth(); return; }
  if (typing) return;
  if (c && k === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (c && k === "y") { e.preventDefault(); redo(); return; }
  if (!D || c || e.altKey) return;
  if ((e.key === "Delete" || e.key === "Backspace") && S.sel) { e.preventDefault(); deleteSelected(); return; }
  if (e.key === "Escape") { clearSel(); setTool("select"); return; }
  if (e.key === "PageDown") { e.preventDefault(); scrollToPage(Math.min(S.cur + 1, S.els.length - 1)); return; }
  if (e.key === "PageUp") { e.preventDefault(); scrollToPage(Math.max(S.cur - 1, 0)); return; }
  const t = TOOLS.find(x => x !== "-" && x[3].toLowerCase() === k);
  if (t) setTool(t[0]);
});
$("#viewer").addEventListener("wheel", e => { if (e.ctrlKey) { e.preventDefault(); setZoom(S.z * (e.deltaY < 0 ? 1.1 : 1 / 1.1)); } }, {passive: false});
let dragDepth = 0;
const hasFiles = e => [...(e.dataTransfer?.types || [])].includes("Files");
window.addEventListener("dragenter", e => { if (hasFiles(e)) { dragDepth++; $("#drop").classList.add("on"); } });
window.addEventListener("dragleave", () => { if (--dragDepth <= 0) { dragDepth = 0; $("#drop").classList.remove("on"); } });
window.addEventListener("dragover", e => e.preventDefault());
window.addEventListener("drop", e => {
  e.preventDefault(); dragDepth = 0; $("#drop").classList.remove("on");
  const f = [...e.dataTransfer.files].find(f => /\.pdf$/i.test(f.name) || f.type === "application/pdf");
  if (f) openFile(f); else if (e.dataTransfer.files.length) toast(T("toast.dropnotpdf"), true);
});
window.addEventListener("beforeunload", e => { if (D && D.dirty) { e.preventDefault(); e.returnValue = ""; } });
window.addEventListener("resize", () => { if (D) S.els.forEach(el => { el._key = null; if (el._vis) renderPage(el._i); }); });

buildRail();
updateChrome();
/* ================================================================== hand-off from the home page */
// The home page can leave a file in IndexedDB (db "folio", store "handoff", key "pending").
// Take it once, then open it like a dropped file. Fails silently if anything is missing.
async function takeHandoff() {
  try {
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open("folio", 1);
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains("handoff")) r.result.createObjectStore("handoff"); };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
      r.onblocked = () => rej(new Error("blocked"));
    });
    let v;
    try {
      v = await new Promise((res, rej) => {
        const tx = db.transaction("handoff", "readwrite"), st = tx.objectStore("handoff");
        let val;
        const g = st.get("pending");
        g.onsuccess = () => { val = g.result; if (val !== undefined) st.delete("pending"); };
        tx.oncomplete = () => res(val);
        tx.onerror = () => rej(tx.error);
        tx.onabort = () => rej(tx.error);
      });
    } finally { db.close(); }
    if (v && typeof v.name === "string" && v.bytes) await openFile(new File([v.bytes], v.name, {type: "application/pdf"}));
  } catch {}
}
takeHandoff();
