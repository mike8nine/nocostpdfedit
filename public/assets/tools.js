// nocostpdfedit – the single-purpose tools (merge, split, organize, compress, convert, watermark, page numbers).
// Everything here runs in this browser tab. No file, and no part of a file, is sent anywhere.

const $ = (s, r = document) => r.querySelector(s);
const icon = n => `<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Math.random().toString(36).slice(2, 10);
const fmtSize = b => b < 1024 ? b + " B" : b < 1048576 ? (b / 1024).toFixed(0) + " KB" : (b / 1048576).toFixed(b < 10485760 ? 2 : 1) + " MB";
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const baseName = n => n.replace(/\.[^.]+$/, "");
const pad = (n, len) => String(n).padStart(len, "0");
const dpr = () => Math.min(2, window.devicePixelRatio || 1);

/* ------------------------------------------------------------------ libraries (loaded only when a file is added) */
let _lib, _js, _fontkit;
const pdfLib = () => _lib ||= import("/vendor/pdf-lib.esm.min.js");
const pdfJs = () => _js ||= import("/vendor/pdf.min.mjs").then(m => { m.GlobalWorkerOptions.workerSrc = "/vendor/pdf.worker.min.mjs"; return m; });
const PDFJS_OPTS = { cMapUrl: "/vendor/cmaps/", cMapPacked: true, standardFontDataUrl: "/vendor/standard_fonts/", isEvalSupported: false };
const fontkit = () => _fontkit ||= new Promise((res, rej) => {
  if (window.fontkit) return res(window.fontkit);
  const s = document.createElement("script"); s.src = "/vendor/fontkit.umd.min.js";
  s.onload = () => res(window.fontkit); s.onerror = () => rej(new Error("A part of this page did not load. Reload the page and try again."));
  document.head.appendChild(s);
});
const lockedMsg = name => `“${name}” is locked with a password. This tool cannot open locked files. Remove the password first, then try again.`;

async function openJs(bytes, name) {
  const js = await pdfJs();
  try { return await js.getDocument({ ...PDFJS_OPTS, data: bytes.slice() }).promise; }
  catch (e) {
    if (e && e.name === "PasswordException") throw new Error(lockedMsg(name));
    throw new Error(`“${name}” cannot be opened. The file is damaged or it is not a PDF.`);
  }
}
async function openLib(it) {
  const { PDFDocument } = await pdfLib();
  try { return await PDFDocument.load(it.bytes, { updateMetadata: false }); }
  catch (e) {
    if (/encrypt/i.test(String(e && e.message))) throw new Error(lockedMsg(it.name));
    throw new Error(`“${it.name}” cannot be read. The file is damaged or it is not a PDF.`);
  }
}
async function embedSans(doc) {
  doc.registerFontkit(await fontkit());
  const data = await (await fetch("/fonts/DejaVuSans.ttf")).arrayBuffer();
  return doc.embedFont(data, { subset: true });
}
const canvasBlob = (c, type, q) => new Promise(res => c.toBlob(res, type, q));
async function renderPage(doc, n, scale, maxPx = 5000) {
  const page = await doc.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const s = Math.min(scale, maxPx / Math.max(base.width, base.height));
  const vp = page.getViewport({ scale: s });
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(vp.width)); c.height = Math.max(1, Math.round(vp.height));
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  return { canvas: c, w: base.width, h: base.height };
}

/* ------------------------------------------------------------------ zip (store only, no compression: PDFs and JPGs are already compressed) */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function zip(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  let off = 0;
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.bytes), n = f.bytes.length;
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint16(10, 0, true); h.setUint16(12, 33, true); h.setUint32(14, crc, true); h.setUint32(18, n, true); h.setUint32(22, n, true);
    h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
    c.setUint16(12, 0, true); c.setUint16(14, 33, true); c.setUint32(16, crc, true); c.setUint32(20, n, true); c.setUint32(24, n, true);
    c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    parts.push(h.buffer, name, f.bytes); central.push(c.buffer, name);
    off += 30 + name.length + n;
  }
  const size = central.reduce((a, p) => a + p.byteLength, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, e.buffer], { type: "application/zip" });
}

/* ------------------------------------------------------------------ text placement that respects page rotation
   (u, v) is a point on the page as the reader sees it, measured from the bottom-left corner. */
function placeText(page, lib, text, font, size, color, opacity, u, v, angle = 0, align = 0.5, vCenter = false) {
  const box = page.getCropBox(), W = box.width, H = box.height;
  const r = ((page.getRotation().angle % 360) + 360) % 360;
  const w = font.widthOfTextAtSize(text, size), t = angle * Math.PI / 180;
  const dx = w * align, dy = vCenter ? size * 0.35 : 0;
  u -= dx * Math.cos(t) - dy * Math.sin(t);
  v -= dx * Math.sin(t) + dy * Math.cos(t);
  let x = u, y = v;
  if (r === 90) { x = W - v; y = u; } else if (r === 180) { x = W - u; y = H - v; } else if (r === 270) { x = v; y = H - u; }
  page.drawText(text, { x: box.x + x, y: box.y + y, size, font, color, opacity, rotate: lib.degrees(angle + r) });
}
const shownSize = page => { const b = page.getCropBox(), r = page.getRotation().angle % 180; return r ? [b.height, b.width] : [b.width, b.height]; };
const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

function parseRanges(str, n) {
  const out = [];
  for (const part of String(str).replace(/\s/g, "").split(",")) {
    if (!part) continue;
    const m = part.match(/^(\d+)(?:-(\d+))?$/);
    if (!m) throw new Error(`“${part}” is not a page or a range. Write pages like this: 1-3, 5, 8-10.`);
    const a = +m[1], b = m[2] ? +m[2] : a;
    if (a < 1 || b > n || a > b) throw new Error(`“${part}” is outside this file. It has pages 1 to ${n}.`);
    for (let k = a; k <= b; k++) out.push(k - 1);
  }
  if (!out.length) throw new Error("Write which pages you want. Example: 1-3, 5.");
  return out;
}

/* ------------------------------------------------------------------ option forms */
const choice = (name, value, title, text, extra = "", checked = false) =>
  `<label class="choice"><input type="radio" name="${name}" value="${value}"${checked ? " checked" : ""}><div><b>${title}</b><span>${text}</span>${extra}</div></label>`;

const WATERMARK_FORM = `<div class="fields">
  <label><span class="lab">Watermark text</span><input class="input" name="text" value="CONFIDENTIAL" maxlength="80"></label>
  <div class="row">
    <label><span class="lab">Size</span><input class="input" type="number" name="size" min="8" max="300" value="60"></label>
    <label><span class="lab">Direction</span><select class="input" name="angle"><option value="45">Diagonal up</option><option value="-45">Diagonal down</option><option value="0">Flat</option><option value="90">Upright</option></select></label>
    <label><span class="lab">Colour</span><input class="input" type="color" name="color" value="#c62f2f"></label>
  </div>
  <label><span class="lab">How solid it looks</span><input type="range" name="opacity" min="5" max="100" value="25"></label>
  <label class="check"><input type="checkbox" name="tile"> Repeat it across the page</label>
</div>`;
const NUMBERS_FORM = `<div class="fields">
  <div class="row">
    <label><span class="lab">Where</span><select class="input" name="pos">
      <option value="b-c">Bottom centre</option><option value="b-r">Bottom right</option><option value="b-l">Bottom left</option>
      <option value="t-c">Top centre</option><option value="t-r">Top right</option><option value="t-l">Top left</option></select></label>
    <label><span class="lab">Style</span><select class="input" name="fmt">
      <option value="n">1</option><option value="n/t">1 / 12</option><option value="p">Page 1</option><option value="pt">Page 1 of 12</option></select></label>
  </div>
  <div class="row">
    <label><span class="lab">First number</span><input class="input" type="number" name="start" min="0" max="99999" value="1"></label>
    <label><span class="lab">Size</span><input class="input" type="number" name="size" min="6" max="48" value="11"></label>
  </div>
  <label class="check"><input type="checkbox" name="skip"> Put no number on the first page</label>
</div>`;
const numLabel = (fmt, n, total) => ({ n: `${n}`, "n/t": `${n} / ${total}`, p: `Page ${n}`, pt: `Page ${n} of ${total}` }[fmt]);

/* ------------------------------------------------------------------ the tools */
const TOOLS = {
  merge: {
    kind: "pdf", many: true, min: 2, go: "Merge PDFs", pick: "Choose PDF files",
    hint: "Add two or more files. Drag the rows to set the order.",
    async run(items, o, tick) {
      const { PDFDocument } = await pdfLib(), out = await PDFDocument.create();
      for (let i = 0; i < items.length; i++) {
        const src = await openLib(items[i]);
        (await out.copyPages(src, src.getPageIndices())).forEach(p => out.addPage(p));
        tick(i + 1, items.length);
      }
      return { name: "merged.pdf", bytes: await out.save(), detail: plural(out.getPageCount(), "page") };
    },
  },

  split: {
    kind: "pdf", go: "Split PDF", pick: "Choose a PDF",
    opts: () => `<fieldset><legend>How do you want to split it?</legend>
      ${choice("mode", "pick", "Pull out pages", "Make one new PDF from the pages you choose.", `<input class="input" name="ranges" placeholder="Example: 1-3, 5, 8-10" autocomplete="off">`, true)}
      ${choice("mode", "each", "One file per page", "Every page becomes its own PDF. You get them in one ZIP file.")}
      ${choice("mode", "every", "Cut into equal parts", "A new PDF starts after this number of pages. You get the parts in one ZIP file.", `<input class="input" type="number" name="n" min="1" value="2" style="max-width:120px">`)}
    </fieldset>`,
    async run([it], o, tick) {
      const { PDFDocument } = await pdfLib(), src = await openLib(it), n = src.getPageCount(), base = baseName(it.name);
      const make = async idx => { const d = await PDFDocument.create(); (await d.copyPages(src, idx)).forEach(p => d.addPage(p)); return d.save(); };
      if (o.mode === "pick") {
        const idx = parseRanges(o.ranges, n);
        return { name: `${base}-pages.pdf`, bytes: await make(idx), detail: plural(idx.length, "page") };
      }
      const step = o.mode === "each" ? 1 : Math.max(1, parseInt(o.n) || 1), files = [], count = Math.ceil(n / step), len = String(count).length;
      for (let k = 0; k < count; k++) {
        const idx = []; for (let p = k * step; p < Math.min(n, (k + 1) * step); p++) idx.push(p);
        files.push({ name: `${base}-${step === 1 ? "page" : "part"}-${pad(k + 1, len)}.pdf`, bytes: await make(idx) });
        tick(k + 1, count);
      }
      return { name: `${base}-split.zip`, blob: zip(files), title: "Your PDFs are ready", detail: plural(files.length, "PDF file") };
    },
  },

  organize: {
    kind: "pdf", go: "Save PDF", pick: "Choose a PDF", grid: true,
    hint: "Drag pages to move them. Use the buttons under a page to turn it or remove it.",
    async run([it], o, tick) {
      const lib = await pdfLib(), src = await openLib(it), keep = it.pages.filter(p => !p.gone);
      if (!keep.length) throw new Error("Every page is marked for removal. Keep one page or more.");
      const out = await lib.PDFDocument.create();
      (await out.copyPages(src, keep.map(p => p.p))).forEach((pg, k) => {
        pg.setRotation(lib.degrees((pg.getRotation().angle + keep[k].rot) % 360));
        out.addPage(pg);
      });
      tick(1, 1);
      return { name: `${baseName(it.name)}-organized.pdf`, bytes: await out.save(), detail: plural(keep.length, "page") };
    },
  },

  compress: {
    kind: "pdf", go: "Compress PDF", pick: "Choose a PDF",
    opts: () => `<fieldset><legend>How small do you want it?</legend>
      ${choice("level", "balanced", "Smaller", "Good for email. Pages stay easy to read.", "", true)}
      ${choice("level", "strong", "Smallest", "Pictures and small text look softer.")}
      ${choice("level", "tidy", "Keep text selectable", "Only cleans up the file. The saving is small.")}
    </fieldset>
    <p class="note">“Smaller” and “Smallest” turn each page into a picture. After that you cannot select or search the text. They work best on scans and photos.</p>`,
    async run([it], o, tick) {
      const { PDFDocument } = await pdfLib();
      let bytes;
      if (o.level === "tidy") { bytes = await (await openLib(it)).save({ useObjectStreams: true }); tick(1, 1); }
      else {
        const [dpi, q] = o.level === "strong" ? [96, 0.5] : [130, 0.68], out = await PDFDocument.create();
        for (let n = 1; n <= it.doc.numPages; n++) {
          const { canvas, w, h } = await renderPage(it.doc, n, dpi / 72);
          const jpg = await out.embedJpg(await (await canvasBlob(canvas, "image/jpeg", q)).arrayBuffer());
          out.addPage([w, h]).drawImage(jpg, { x: 0, y: 0, width: w, height: h });
          canvas.width = canvas.height = 0;
          tick(n, it.doc.numPages);
        }
        bytes = await out.save();
      }
      const saved = 1 - bytes.length / it.size;
      if (saved < 0.02) return { name: it.name, bytes: it.bytes, title: "This file is already small", detail: "We could not make it smaller. Keep your original file.", noDownload: true };
      return { name: `${baseName(it.name)}-compressed.pdf`, bytes, detail: `${Math.round(saved * 100)}% smaller. Before: ${fmtSize(it.size)}.` };
    },
  },

  "pdf-to-jpg": {
    kind: "pdf", go: "Convert to pictures", pick: "Choose a PDF",
    opts: () => `<div class="fields"><div class="row">
      <label><span class="lab">Picture type</span><select class="input" name="type"><option value="jpg">JPG (smaller files)</option><option value="png">PNG (sharpest)</option></select></label>
      <label><span class="lab">Sharpness</span><select class="input" name="dpi"><option value="96">For screens</option><option value="150" selected>Good</option><option value="300">For printing</option></select></label>
    </div></div>`,
    async run([it], o, tick) {
      const png = o.type === "png", ext = png ? "png" : "jpg", base = baseName(it.name), n = it.doc.numPages, len = String(n).length, files = [];
      for (let k = 1; k <= n; k++) {
        const { canvas } = await renderPage(it.doc, k, (+o.dpi || 150) / 72, 8000);
        const blob = await canvasBlob(canvas, png ? "image/png" : "image/jpeg", 0.9);
        files.push({ name: `${base}-page-${pad(k, len)}.${ext}`, bytes: new Uint8Array(await blob.arrayBuffer()), type: blob.type });
        canvas.width = canvas.height = 0;
        tick(k, n);
      }
      if (n === 1) return { name: files[0].name, blob: new Blob([files[0].bytes], { type: files[0].type }), title: "Your picture is ready", detail: "1 picture" };
      return { name: `${base}-pictures.zip`, blob: zip(files), title: "Your pictures are ready", detail: `${n} pictures in one ZIP file` };
    },
  },

  "jpg-to-pdf": {
    kind: "image", many: true, min: 1, go: "Make PDF", pick: "Choose pictures",
    hint: "Each picture becomes one page. Drag the rows to set the order.",
    opts: () => `<div class="fields"><div class="row">
      <label><span class="lab">Page size</span><select class="input" name="size"><option value="fit">Same as the picture</option><option value="a4">A4</option><option value="letter">US Letter</option></select></label>
      <label><span class="lab">White edge</span><select class="input" name="margin"><option value="0">None</option><option value="24">Small</option><option value="56">Large</option></select></label>
    </div></div>`,
    async run(items, o, tick) {
      const { PDFDocument } = await pdfLib(), out = await PDFDocument.create(), m = +o.margin || 0;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        let bmp;
        try { bmp = await createImageBitmap(it.file); } catch { throw new Error(`“${it.name}” cannot be read as a picture.`); }
        const s = Math.min(1, 6000 / Math.max(bmp.width, bmp.height));
        const c = document.createElement("canvas"); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
        const jpeg = /jpe?g/i.test(it.file.type), ctx = c.getContext("2d");
        if (jpeg) { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); }
        ctx.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
        const data = await (await canvasBlob(c, jpeg ? "image/jpeg" : "image/png", 0.92)).arrayBuffer();
        const img = jpeg ? await out.embedJpg(data) : await out.embedPng(data);
        const iw = c.width * 0.75, ih = c.height * 0.75;   // 96 pixels per inch -> 72 points per inch
        let pw, ph;
        if (o.size === "fit") { pw = iw + 2 * m; ph = ih + 2 * m; }
        else { [pw, ph] = o.size === "a4" ? [595.28, 841.89] : [612, 792]; if (iw > ih) [pw, ph] = [ph, pw]; }
        const k = Math.min((pw - 2 * m) / iw, (ph - 2 * m) / ih), w = iw * k, h = ih * k;
        out.addPage([pw, ph]).drawImage(img, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
        tick(i + 1, items.length);
      }
      return { name: "pictures.pdf", bytes: await out.save(), detail: plural(items.length, "page") };
    },
  },

  watermark: {
    kind: "pdf", go: "Add watermark", pick: "Choose a PDF", preview: true,
    opts: () => WATERMARK_FORM,
    marks(o, W, H) {
      if (!o.tile) return [[W / 2, H / 2]];
      const out = []; for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) out.push([W * (i + 0.5) / 3, H * (j + 0.5) / 4]);
      return out;
    },
    drawPreview(o, box, W, H, k) {
      const text = (o.text || "").trim(); if (!text) return;
      for (const [u, v] of this.marks(o, W, H)) {
        const s = document.createElement("span"); s.textContent = text;
        s.style.cssText = `left:${u * k}px;top:${(H - v) * k}px;font-size:${(+o.size || 60) * k}px;color:${o.color};opacity:${(+o.opacity || 25) / 100};transform:translate(-50%,-50%) rotate(${-(+o.angle || 0)}deg)`;
        box.appendChild(s);
      }
    },
    async run([it], o, tick) {
      const text = (o.text || "").trim();
      if (!text) throw new Error("Write the watermark text first.");
      const lib = await pdfLib(), doc = await openLib(it), font = await embedSans(doc), pages = doc.getPages();
      const color = lib.rgb(...hexRgb(o.color)), size = Math.max(8, +o.size || 60), opacity = Math.min(1, Math.max(0.05, (+o.opacity || 25) / 100));
      pages.forEach((page, i) => {
        const [W, H] = shownSize(page);
        for (const [u, v] of this.marks(o, W, H)) placeText(page, lib, text, font, size, color, opacity, u, v, +o.angle || 0, 0.5, true);
        tick(i + 1, pages.length);
      });
      return { name: `${baseName(it.name)}-watermark.pdf`, bytes: await doc.save(), detail: plural(pages.length, "page") };
    },
  },

  "page-numbers": {
    kind: "pdf", go: "Add page numbers", pick: "Choose a PDF", preview: true,
    opts: () => NUMBERS_FORM,
    spot(o, W, H, size) {
      const [vert, hor] = (o.pos || "b-c").split("-"), m = 28;
      return { u: hor === "l" ? m : hor === "r" ? W - m : W / 2, v: vert === "b" ? m : H - m - size * 0.72, align: hor === "l" ? 0 : hor === "r" ? 1 : 0.5 };
    },
    drawPreview(o, box, W, H, k, total) {
      if (o.skip && total > 1) { const n = document.createElement("span"); n.textContent = ""; box.appendChild(n); }
      const size = +o.size || 11, start = parseInt(o.start) || 0, p = this.spot(o, W, H, size);
      const s = document.createElement("span"); s.textContent = numLabel(o.fmt || "n", start + (o.skip ? 1 : 0), start + total - 1);
      s.style.cssText = `left:${p.u * k}px;top:${(H - p.v) * k}px;font-size:${Math.max(size * k, 5)}px;color:#000;transform:translate(${-p.align * 100}%,-100%)`;
      box.appendChild(s);
    },
    async run([it], o, tick) {
      const lib = await pdfLib(), doc = await openLib(it), font = await embedSans(doc), pages = doc.getPages();
      const size = Math.min(48, Math.max(6, +o.size || 11)), start = parseInt(o.start) || 0, total = start + pages.length - 1, black = lib.rgb(0, 0, 0);
      pages.forEach((page, i) => {
        tick(i + 1, pages.length);
        if (o.skip && i === 0) return;
        const [W, H] = shownSize(page), p = this.spot(o, W, H, size);
        placeText(page, lib, numLabel(o.fmt || "n", start + i, total), font, size, black, 1, p.u, p.v, 0, p.align);
      });
      return { name: `${baseName(it.name)}-numbered.pdf`, bytes: await doc.save(), detail: plural(pages.length, "page") };
    },
  },
};

/* ------------------------------------------------------------------ page wiring */
const work = $("#work"), T = work && TOOLS[work.dataset.tool];
if (T) init();

function init() {
  const drop = $("#drop"), stage = $("#stage"), fileIn = $("#fileIn");
  let items = [], resultUrl = null, busy = false, dragFrom = -1;

  stage.innerHTML = `
    ${T.hint ? `<p class="muted" style="margin:2px 4px 12px">${T.hint}</p>` : ""}
    <ul class="files" id="list"></ul>
    ${T.grid ? `<div class="bar"><button type="button" class="btn" id="rotL">${icon("rotl")}Turn all left</button><button type="button" class="btn" id="rotR">${icon("rotate")}Turn all right</button></div><div class="pages" id="grid"></div>` : ""}
    ${T.opts ? `<form class="opts${T.preview ? " with-preview" : ""}" id="opts" autocomplete="off">${T.opts()}${T.preview ? `<figure class="preview"><div class="pv" id="pv"></div><figcaption>Preview of page 1</figcaption></figure>` : ""}</form>` : ""}
    <div id="msg" role="alert"></div>
    <div class="go">
      <button type="button" class="btn primary big" id="go">${T.go}</button>
      ${T.many ? `<button type="button" class="btn" id="add">${icon("plus")}Add more files</button>` : ""}
      <div class="progress" id="prog" hidden><i></i></div>
      <span class="grow"></span>
      <button type="button" class="btn" id="reset">Start again</button>
    </div>`;
  const done = document.createElement("div"); done.hidden = true; stage.after(done);
  const list = $("#list"), msg = $("#msg"), go = $("#go"), prog = $("#prog"), opts = $("#opts");

  // A landing page can pick form values in advance (for example PNG on the "PDF to PNG" page).
  try {
    const pre = JSON.parse(work.dataset.preset || "{}");
    if (opts) for (const [k, v] of Object.entries(pre)) {
      const el = opts.elements[k];
      if (!el) continue;
      if (el.type === "checkbox") el.checked = !!v; else el.value = v;
    }
  } catch {}

  const say = t => { msg.innerHTML = t ? `<div class="alert">${esc(t)}</div>` : ""; };
  const readOpts = () => { const o = {}; if (opts) new FormData(opts).forEach((v, k) => o[k] = v); return o; };
  const accepts = f => T.kind === "pdf" ? (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) : /^image\//.test(f.type);

  /* ---- adding files */
  async function addFiles(fileList) {
    if (busy) return;
    const files = [...fileList], good = files.filter(accepts);
    say(good.length < files.length ? (T.kind === "pdf" ? "Some files are not PDFs. They were left out." : "Some files are not pictures. They were left out.") : "");
    if (!good.length) return;
    if (!T.many) { clearItems(); good.length = 1; }
    showStage(true);
    for (const f of good) {
      const it = { id: uid(), file: f, name: f.name, size: f.size };
      try {
        if (T.kind === "pdf") {
          it.bytes = new Uint8Array(await f.arrayBuffer());
          it.doc = await openJs(it.bytes, f.name);
          it.n = it.doc.numPages;
          if (T.grid) it.pages = Array.from({ length: it.n }, (_, p) => ({ id: uid(), p, rot: 0, gone: false }));
        } else it.url = URL.createObjectURL(f);
        items.push(it);
      } catch (e) { say(e.message); }
    }
    if (!items.length) return showStage(false);
    renderList();
    if (T.grid) renderGrid();
    if (T.preview) buildPreview();
  }
  function clearItems() {
    items.forEach(it => { it.doc && it.doc.destroy(); it.url && URL.revokeObjectURL(it.url); });
    items = [];
  }
  function showStage(on) { drop.hidden = on; stage.hidden = !on; done.hidden = true; }
  function reset() {
    clearItems(); say(""); if (resultUrl) { URL.revokeObjectURL(resultUrl); resultUrl = null; }
    list.innerHTML = ""; showStage(false);
  }

  /* ---- file rows */
  function renderList() {
    list.innerHTML = "";
    items.forEach((it, i) => {
      const li = document.createElement("li");
      li.className = "file" + (T.many ? "" : " solo");
      const meta = T.kind === "pdf" ? `${plural(it.n, "page")}, ${fmtSize(it.size)}` : fmtSize(it.size);
      li.innerHTML = `${T.many ? `<span class="grip" title="Drag to move">${icon("grip")}</span>` : ""}
        <span class="pic">${it.url ? `<img src="${it.url}" alt="">` : ""}</span>
        <span><div class="name">${esc(it.name)}</div><div class="meta">${meta}</div></span>
        <span class="acts">${T.many ? `<button type="button" class="icon-btn" data-a="up" aria-label="Move ${esc(it.name)} up"${i ? "" : " disabled"}>${icon("up")}</button>
          <button type="button" class="icon-btn" data-a="down" aria-label="Move ${esc(it.name)} down"${i < items.length - 1 ? "" : " disabled"}>${icon("down")}</button>` : ""}
          <button type="button" class="icon-btn danger" data-a="del" aria-label="Remove ${esc(it.name)}">${icon("x")}</button></span>`;
      if (it.doc) {
        if (!it.thumb) it.thumb = renderPage(it.doc, 1, 0.2 * dpr(), 240).then(r => r.canvas).catch(() => null);
        it.thumb.then(c => c && li.querySelector(".pic").replaceChildren(c));
      }
      li.addEventListener("click", e => {
        const a = e.target.closest("[data-a]")?.dataset.a; if (!a || busy) return;
        if (a === "del") { it.doc && it.doc.destroy(); it.url && URL.revokeObjectURL(it.url); items.splice(i, 1); if (!items.length) return reset(); }
        else { const j = i + (a === "up" ? -1 : 1); [items[i], items[j]] = [items[j], items[i]]; }
        renderList();
      });
      if (T.many) {
        li.draggable = true;
        li.addEventListener("dragstart", e => { dragFrom = i; li.classList.add("dragging"); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", "row"); });
        li.addEventListener("dragend", () => { dragFrom = -1; li.classList.remove("dragging"); });
        li.addEventListener("dragover", e => { if (dragFrom >= 0) { e.preventDefault(); e.stopPropagation(); } });
        li.addEventListener("drop", e => {
          if (dragFrom < 0) return;
          e.preventDefault(); e.stopPropagation();
          const [m] = items.splice(dragFrom, 1); items.splice(i, 0, m); dragFrom = -1; renderList();
        });
      }
      list.appendChild(li);
    });
    go.disabled = items.length < (T.min || 1);
  }

  /* ---- page grid (organize) */
  function renderGrid() {
    const grid = $("#grid"), it = items[0];
    grid.innerHTML = "";
    it.pages.forEach((pg, i) => {
      if (!pg.el) {
        pg.el = document.createElement("div"); pg.el.className = "pg"; pg.el.draggable = true;
        pg.el.innerHTML = `<div class="thumb"></div><div class="num"></div><div class="acts">
          <button type="button" class="icon-btn" data-a="left" aria-label="Move earlier">${icon("left")}</button>
          <button type="button" class="icon-btn" data-a="right" aria-label="Move later">${icon("right")}</button>
          <button type="button" class="icon-btn" data-a="rot" aria-label="Turn right">${icon("rotate")}</button>
          <button type="button" class="icon-btn danger" data-a="del" aria-label="Remove or keep page">${icon("trash")}</button></div>`;
        renderPage(it.doc, pg.p + 1, 120 * dpr() / 72 / 11, 120 * dpr()).then(({ canvas }) => {
          canvas.style.width = canvas.width / dpr() + "px"; pg.canvas = canvas; canvas.style.transform = `rotate(${pg.rot}deg)`;
          pg.el.querySelector(".thumb").appendChild(canvas);
        }).catch(() => {});
        pg.el.addEventListener("click", e => {
          const a = e.target.closest("[data-a]")?.dataset.a; if (!a || busy) return;
          const k = it.pages.indexOf(pg);
          if (a === "rot") pg.rot = (pg.rot + 90) % 360;
          else if (a === "del") pg.gone = !pg.gone;
          else { const j = k + (a === "left" ? -1 : 1); if (j < 0 || j >= it.pages.length) return; [it.pages[k], it.pages[j]] = [it.pages[j], it.pages[k]]; }
          renderGrid();
          pg.el.querySelector(`[data-a="${a}"]`).focus();
        });
        pg.el.addEventListener("dragstart", e => { dragFrom = it.pages.indexOf(pg); pg.el.classList.add("dragging"); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", "page"); });
        pg.el.addEventListener("dragend", () => { dragFrom = -1; pg.el.classList.remove("dragging"); });
        pg.el.addEventListener("dragover", e => { if (dragFrom >= 0) { e.preventDefault(); e.stopPropagation(); } });
        pg.el.addEventListener("drop", e => {
          if (dragFrom < 0) return;
          e.preventDefault(); e.stopPropagation();
          const [m] = it.pages.splice(dragFrom, 1); it.pages.splice(it.pages.indexOf(pg), 0, m); dragFrom = -1; renderGrid();
        });
      }
      pg.el.classList.toggle("gone", pg.gone);
      pg.el.querySelector(".num").textContent = pg.gone ? "Removed" : `Page ${pg.p + 1}`;
      if (pg.canvas) pg.canvas.style.transform = `rotate(${pg.rot}deg)`;
      pg.el.querySelector('[data-a="left"]').disabled = i === 0;
      pg.el.querySelector('[data-a="right"]').disabled = i === it.pages.length - 1;
      grid.appendChild(pg.el);
    });
  }
  if (T.grid) {
    const turn = d => { if (!items[0] || busy) return; items[0].pages.forEach(p => p.rot = (p.rot + d + 360) % 360); renderGrid(); };
    $("#rotL").onclick = () => turn(-90); $("#rotR").onclick = () => turn(90);
  }

  /* ---- live preview (watermark, page numbers) */
  let pv = null;
  async function buildPreview() {
    const box = $("#pv"), it = items[0]; box.innerHTML = ""; pv = null;
    try {
      const { canvas, w, h } = await renderPage(it.doc, 1, 198 * dpr() / 72 / 8.27, 198 * dpr());
      if (items[0] !== it) return;
      const k = 198 / Math.max(w, h);
      canvas.style.width = w * k + "px"; canvas.style.height = h * k + "px";
      const layer = document.createElement("div"); layer.style.cssText = "position:absolute;inset:0";
      box.append(canvas, layer);
      pv = { layer, w, h, k, total: it.n };
      await document.fonts.load("12px FolioSans").catch(() => {});
      drawPreview();
    } catch {}
  }
  function drawPreview() { if (pv) { pv.layer.innerHTML = ""; T.drawPreview(readOpts(), pv.layer, pv.w, pv.h, pv.k, pv.total); } }
  if (T.preview) opts.addEventListener("input", drawPreview);
  if (opts) opts.addEventListener("submit", e => { e.preventDefault(); run(); });

  /* ---- running */
  async function run() {
    if (busy || items.length < (T.min || 1)) return;
    busy = true; say(""); go.disabled = true; go.textContent = "Working…"; prog.hidden = false; prog.firstElementChild.style.width = "0";
    const tick = (k, n) => { prog.firstElementChild.style.width = Math.round(k / n * 100) + "%"; if (n > 1) go.textContent = `Working… ${k} of ${n}`; };
    try {
      await new Promise(r => setTimeout(r, 30));   // let the button repaint before heavy work
      const r = await T.run(items, readOpts(), tick);
      const blob = r.blob || new Blob([r.bytes], { type: "application/pdf" });
      if (resultUrl) URL.revokeObjectURL(resultUrl);
      resultUrl = URL.createObjectURL(blob);
      done.innerHTML = `<div class="done">
        ${icon(r.noDownload ? "info" : "check")}
        <h2>${esc(r.title || "Your PDF is ready")}</h2>
        <p>${r.noDownload ? esc(r.detail) : `${esc(r.name)}, ${fmtSize(blob.size)}. ${esc(r.detail || "")}`}</p>
        <div class="row">
          ${r.noDownload ? "" : `<a class="btn primary big" id="dl" href="${resultUrl}" download="${esc(r.name)}">${icon("download")}Download</a>`}
          <button type="button" class="btn" id="back">Change settings</button>
          <button type="button" class="btn" id="again">Start again</button>
        </div></div>`;
      stage.hidden = true; done.hidden = false;
      $("#back").onclick = () => { done.hidden = true; stage.hidden = false; };
      $("#again").onclick = reset;
      (done.querySelector("#dl") || $("#back")).focus();
    } catch (e) {
      console.error(e);
      say(e && e.message ? e.message : "Something went wrong. Try again with a different file.");
    } finally {
      busy = false; go.textContent = T.go; go.disabled = items.length < (T.min || 1); prog.hidden = true;
    }
  }

  /* ---- events */
  go.onclick = run;
  $("#reset").onclick = reset;
  $("#pick").onclick = () => fileIn.click();
  if (T.many) $("#add").onclick = () => fileIn.click();
  fileIn.onchange = () => { addFiles(fileIn.files); fileIn.value = ""; };
  let depth = 0;
  const hasFiles = e => [...(e.dataTransfer?.types || [])].includes("Files");
  work.addEventListener("dragenter", e => { if (hasFiles(e)) { e.preventDefault(); depth++; work.classList.add("over"); } });
  work.addEventListener("dragover", e => { if (hasFiles(e)) e.preventDefault(); });
  work.addEventListener("dragleave", () => { if (--depth <= 0) { depth = 0; work.classList.remove("over"); } });
  work.addEventListener("drop", e => { if (!hasFiles(e)) return; e.preventDefault(); depth = 0; work.classList.remove("over"); addFiles(e.dataTransfer.files); });
}
