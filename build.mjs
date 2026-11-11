// Builds the static pages into public/. Run:  npm run build
// Page text lives in content.mjs. Settings live in site.config.mjs. Icons live in sprite.mjs.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import cfg from "./site.config.mjs";
import { TOOLS, GUIDES } from "./content.mjs";
import { SPRITE } from "./sprite.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const out = (p, s) => { const f = join(here, "public", p); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, s); };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const icon = n => `<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const rich = s => esc(s).replace(/\[([^\]]+)\]\((\/[a-z0-9-]*)\)/g, '<a href="$2">$1</a>');   // [words](/page) -> link
const plain = s => String(s).replace(/\[([^\]]+)\]\(\/[a-z0-9-]*\)/g, "$1");
const today = new Date().toISOString().slice(0, 10);
const abs = p => cfg.url ? `${cfg.url}/${p}` : "";
const warn = [];

const MAIN = TOOLS.filter(t => !t.landing);
const LANDING = TOOLS.filter(t => t.landing);
const bySlug = Object.fromEntries(TOOLS.map(t => [t.slug, t]));
const GROUPS = [...new Set(MAIN.map(t => t.group))];
const NAV = ["edit-pdf", "merge-pdf", "split-pdf", "compress-pdf"].map(s => bySlug[s]);
const TAG = { "Edit and sign": "editor", "Pages": "pages", "Convert and shrink": "convert", "Finish": "finish" };

for (const t of [...TOOLS, ...GUIDES]) {
  if (t.title.length > 60) warn.push(`title over 60 characters: /${t.slug} (${t.title.length})`);
  if (t.desc.length > 155) warn.push(`description over 155 characters: /${t.slug} (${t.desc.length})`);
}

/* ------------------------------------------------------------------ shared pieces */
const ad = (name, cls, size = "") => `<div class="ad ${cls}" data-ad="${name}"${size ? ` data-ad-size="${size}"` : ""}><span class="ad-label">Advertisement</span></div>`;
const wordmark = esc(cfg.name).replace(/pdf/i, m => `<b>${m}</b>`);
const brand = `<a class="brand" href="/" aria-label="${esc(cfg.name)} home"><img src="/favicon.svg" alt="" width="30" height="30"><span>${wordmark}</span></a>`;

const header = cur => `<a class="skip" href="#main">Skip to content</a>
<header class="top"><div class="wrap">
  ${brand}
  <nav class="nav" aria-label="Tools">
    ${NAV.map(t => `<a href="/${t.slug}"${cur === t.slug ? ' aria-current="page"' : ""}>${t.name.replace(" PDF", "")}</a>`).join("")}
    <details class="all"><summary>All tools ${icon("chev")}</summary>
      <div class="all-panel">${MAIN.map(t => `<a href="/${t.slug}">${icon(t.icon)}${t.name}</a>`).join("")}</div>
    </details>
  </nav>
  <span class="grow"></span>
  <span class="pill" title="Your files are opened and changed in this browser tab. They are never uploaded.">files stay on this device</span>
  <button type="button" class="theme-btn" data-theme-toggle aria-label="Switch between light and dark mode"><svg class="i sun" aria-hidden="true"><use href="#i-sun"/></svg><svg class="i moon" aria-hidden="true"><use href="#i-moon"/></svg></button>
</div></header>`;

const hasContact = !!cfg.contactEmail;
const footer = () => `<footer class="foot"><div class="wrap">
  <div>${brand}<p>Free PDF tools that work inside your browser. No account. Your files are never uploaded. Ads pay for the site.</p></div>
  ${GROUPS.reduce((cols, g, i) => { (cols[Math.min(i, 2)] ||= []).push(...MAIN.filter(t => t.group === g)); return cols; }, [])
    .map((list, i) => `<div><b>${["Edit", "Pages and files", "More"][i]}</b><ul>${list.map(t => `<li><a href="/${t.slug}">${t.name}</a></li>`).join("")}${i === 2
      ? `<li><a href="/about">About</a></li>${hasContact ? `<li><a href="/contact">Contact</a></li>` : ""}<li><a href="/privacy">Privacy</a></li><li><a href="/terms">Terms of use</a></li>` : ""}</ul></div>`).join("")}
</div>
<div class="wrap foot-jobs"><b>Popular jobs</b><ul>${LANDING.map(t => `<li><a href="/${t.slug}">${t.name}</a></li>`).join("")}${GUIDES.map(g => `<li><a href="/${g.slug}">${esc(g.h1)}</a></li>`).join("")}</ul></div>
</footer>`;

const ld = o => `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", ...o }).replace(/</g, "\\u003c")}</script>`;
const crumbs = (name, path) => cfg.url ? ld({ "@type": "BreadcrumbList", itemListElement: [
  { "@type": "ListItem", position: 1, name: "Home", item: cfg.url + "/" }, { "@type": "ListItem", position: 2, name, item: abs(path) }] }) : "";
const faqLd = list => ld({ "@type": "FAQPage", mainEntity: list.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: plain(a) } })) });

const pages = [];   // for the sitemap
function page({ path, title, desc, cur = "", body, scripts = "", jsonld = "", noindex = false, type = "website" }) {
  const url = abs(path === "index" ? "" : path);
  if (!noindex) pages.push(path === "index" ? "" : path);
  out(path + ".html", `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
${noindex ? '<meta name="robots" content="noindex">' : url ? `<link rel="canonical" href="${url}">` : ""}
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="${esc(cfg.name)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
${url ? `<meta property="og:url" content="${url}">\n<meta property="og:image" content="${cfg.url}/og.png">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">` : ""}
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#FAF9F7" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#110D0B" media="(prefers-color-scheme: dark)">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon-48.png" type="image/png" sizes="48x48">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="preload" href="/assets/fonts/geist-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<script src="/assets/theme.js"></script>
<link rel="stylesheet" href="/assets/fonts.css">
<link rel="stylesheet" href="/assets/site.css">
<script src="/assets/ads.js" defer></script>
<script type="module" src="/assets/site.js"></script>
${scripts}
${jsonld}
</head>
<body>
${header(cur)}
${body}
${footer()}
${SPRITE}
</body>
</html>
`);
}

const steps = list => `<ol class="steps">${list.map(s => `<li><div>${esc(s)}</div></li>`).join("")}</ol>`;
const faq = list => `<div class="faq">${list.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${rich(a)}</p></details>`).join("")}</div>`;
const keep = `<p class="keep">${icon("lock")}Your file stays on this device. Nothing is uploaded.</p>`;
const chips = list => `<ul class="more">${list.map(o => `<li><a href="/${o.slug}">${icon(o.icon)}${o.name}</a></li>`).join("")}</ul>`;

/* ------------------------------------------------------------------ home */
const HOME_FAQ = [
  ["Is it safe to edit a PDF online?", "On this site, yes: your file is not uploaded. It is opened, changed and saved inside your browser. For sites that do upload, see [Are online PDF tools safe?](/are-online-pdf-tools-safe)"],
  ["Is this PDF editor really free, with no watermark?", "Yes. Every tool is free and adds nothing to your file. Ads next to the tools pay for the site."],
  ["Do I need an account or an email address?", "No. There are no accounts. We do not ask for your name or your email address."],
  ["Is there a file size or daily limit?", "We set no limit. The work happens in your computer's memory, so very large files need a device with enough free memory."],
  ["How can I check that my file is not uploaded?", "Press F12 and open the Network panel. Then use a tool. You will see no request that carries your file."],
  ["Does it work on a phone?", "Yes. All tools work on a phone, and the editor has its own phone layout with the tools at the bottom."],
];
page({
  path: "index",
  title: `Free PDF Editor Without Upload, No Sign-Up | ${cfg.name}`,
  desc: "Edit, sign, redact, merge, split and compress PDFs in your browser. No upload, no account, no watermark. Your files stay on your device.",
  jsonld: [
    ld({ "@type": "WebSite", name: cfg.name, ...(cfg.url ? { url: cfg.url + "/" } : {}) }),
    cfg.url ? ld({ "@type": "Organization", name: cfg.name, url: cfg.url + "/", logo: cfg.url + "/apple-touch-icon.png" }) : "",
    faqLd(HOME_FAQ),
  ].join("\n"),
  body: `<main id="main">
<div class="wrap">
  <section class="hero" data-handoff="">
    <div class="hero-text">
      <span class="tag">runs in your browser tab</span>
      <h1>Free PDF editor that never uploads your file</h1>
      <p class="lead">Other PDF sites send your file to their servers. ${esc(cfg.name)} does the work on this device, so contracts, bank papers and IDs stay with you.</p>
      <div class="cta">
        <button type="button" class="btn primary big" data-pick>${icon("upload")}Choose a PDF</button>
        <a class="btn big" href="#tools">See all ${MAIN.length} tools</a>
      </div>
      <p class="hint">Or drop a PDF here. It opens in the editor.</p>
      <p data-msg role="alert" hidden></p>
      <ul class="facts"><li>no upload</li><li>no account</li><li>no watermark</li><li>free</li></ul>
      <input type="file" accept="application/pdf,.pdf" hidden>
    </div>
    <div class="mock" aria-hidden="true">
      <div class="mock-bar"><i></i><i></i><i></i><span>contract.pdf</span><span class="grow"></span><span>page 1 / 3</span></div>
      <div class="mock-body">
        <div class="mock-rail"><span>${icon("text")}</span><span class="on">${icon("edit")}</span><span>${icon("image")}</span><span>${icon("redact")}</span></div>
        <div class="mock-page">
          <b>Service agreement</b>
          <u></u><u style="width:92%"></u><u class="hl" style="width:70%"></u><u style="width:86%"></u><u class="rd" style="width:44%"></u><u style="width:78%"></u>
          <small>Signature</small>
          <svg viewBox="0 0 220 56"><path d="M6 40c14-26 24-34 30-30s-10 36 0 36 12-22 22-22 2 18 12 18 14-26 24-26-2 26 10 26 22-18 36-20 30 6 70 4" fill="none" stroke="#D4380D" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </div>
      </div>
    </div>
  </section>
</div>
<div class="ad-band">${ad("top", "ad-top")}</div>
<div class="wrap">
  <section class="section" id="tools" aria-label="All tools">
    <div class="tools-head"><h2>Pick a tool</h2><p>${MAIN.length} tools. All of them work without an upload.</p></div>
    <ul class="cards">
      ${MAIN.map(t => `<li><a class="tool" href="/${t.slug}"><span class="tool-top"><span class="ic">${icon(t.icon)}</span><span class="kind">${TAG[t.group]}</span></span><span><b>${t.name}</b><span class="txt">${t.short}</span></span></a></li>`).join("")}
    </ul>
    <h2 class="jobs-h">Popular jobs</h2>
    ${chips(LANDING)}
  </section>
  ${ad("inline", "ad-inline")}
  <section class="proof">
    <div><h2>How your file stays private</h2>
      <p>Your browser reads the file from your disk into this tab. The tools change it in your computer's memory and give it back as a download. No step sends it over the internet. To check, press F12 and watch the network panel while you work.</p></div>
    <div class="netlog"><div class="dim">network log while you edit</div><div>GET  /editor/ <span class="ok">200</span></div><div>GET  /vendor/pdf.min.mjs <span class="ok">200</span></div><div>POST your-file.pdf <span class="no">never sent</span></div></div>
  </section>
  <section class="section prose">
    <h2>No watermark, no sign-up, no limit</h2>
    <p>Many free PDF sites limit how many files you can handle in a day, ask for an account, or stamp a mark on the result. Here there is no paid plan to push you toward. Your own device does the work, so each file costs us nothing, and we have no reason to count your files.</p>
    <h2>What pays for the site</h2>
    <p>The tools are free because the pages show ads. The ad boxes sit apart from the tools and are marked “Advertisement”. Ad companies can use cookies, but they never see your files. The <a href="/privacy">privacy page</a> has the details.</p>
    <h2>Is an online PDF tool safe for private papers?</h2>
    <p>That depends on whether the tool uploads your file. Our guide <a href="/are-online-pdf-tools-safe">Are online PDF tools safe?</a> explains what happens to a file on an upload-based site and how to test any site in one minute.</p>
    <h2>Questions</h2>
    ${faq(HOME_FAQ)}
  </section>
</div>
</main>`,
});

/* ------------------------------------------------------------------ tool and landing pages */
for (const t of TOOLS) {
  const kids = LANDING.filter(o => o.parent === t.slug);
  const related = t.landing
    ? [bySlug[t.parent], ...LANDING.filter(o => o !== t && o.parent === t.parent), ...MAIN.filter(o => o.group === t.group && o.slug !== t.parent)].slice(0, 6)
    : [...kids, ...MAIN.filter(o => o !== t && (o.group === t.group || o.kind === "editor"))].slice(0, 7);
  const accept = t.accept === "image" ? "image/*" : "application/pdf,.pdf";
  const workArea = t.kind === "editor"
    ? `<section class="work" data-handoff="${t.handoff}">
        <div class="drop">
          ${icon("upload")}
          <button type="button" class="btn primary big" data-pick>Choose a PDF</button>
          <p>or drop it here</p>
          <p data-msg role="alert" hidden></p>
          <input type="file" accept="application/pdf,.pdf" hidden>
        </div>
        ${keep}
        <p class="muted" style="margin:10px 4px 0">No file at hand? <a href="/editor/${t.handoff ? "?tool=" + t.handoff : ""}" rel="nofollow">Open the editor</a> and start with a blank page.</p>
      </section>`
    : `<section class="work" id="work" data-tool="${t.tool}"${t.preset ? ` data-preset="${esc(JSON.stringify(t.preset))}"` : ""}>
        <div class="drop" id="drop">
          ${icon("upload")}
          <button type="button" class="btn primary big" id="pick">${t.pick}</button>
          <p>${t.dropText}</p>
        </div>
        <div id="stage" hidden></div>
        ${keep}
        <input type="file" id="fileIn" accept="${accept}"${t.multiple ? " multiple" : ""} hidden>
      </section>`;
  const crumbName = t.name.toLowerCase();
  page({
    path: t.slug, cur: t.landing ? t.parent : t.slug,
    title: t.title, desc: t.desc,
    scripts: t.kind === "tool" ? `<script type="module" src="/assets/tools.js"></script>\n<style>@font-face{font-family:FolioSans;src:url(/fonts/DejaVuSans.ttf) format("truetype");font-display:swap}</style>` : "",
    jsonld: [
      ld({ "@type": "WebApplication", name: `${t.name} - ${cfg.name}`, description: t.desc, ...(cfg.url ? { url: abs(t.slug) } : {}),
        applicationCategory: "UtilitiesApplication", operatingSystem: "Any", browserRequirements: "Requires JavaScript",
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" } }),
      crumbs(t.name, t.slug),
      faqLd(t.faq),
    ].join("\n"),
    body: `<div class="ad-band">${ad("top", "ad-top")}</div>
<main id="main" class="wrap">
  <div class="cols">
    <div>
      <div class="tool-head"><nav class="tag" aria-label="You are here"><a href="/">home</a> / ${t.landing ? `<a href="/${t.parent}">${bySlug[t.parent].name.toLowerCase()}</a> / ` : ""}${crumbName}</nav><h1>${esc(t.h1)}</h1><p>${esc(t.lead)}</p></div>
      ${workArea}
      ${ad("inline", "ad-inline")}
      <section class="prose">
        <h2>${esc(t.how)}</h2>
        ${steps(t.steps)}
        ${t.more.map(([h, p]) => `<h2>${esc(h)}</h2>\n        <p>${rich(p)}</p>`).join("\n        ")}
        <h2>Questions</h2>
        ${faq(t.faq)}
        <h2>${t.landing ? "Related tools" : "More tools"}</h2>
        ${chips(related)}
      </section>
    </div>
    <aside class="rail" aria-label="Advertisement">${ad("side", "ad-side", "300x600")}</aside>
  </div>
</main>`,
  });
}

/* ------------------------------------------------------------------ text pages */
const textPage = (path, h1, title, desc, html, extra = {}) => page({ path, title, desc, ...extra,
  body: `<main id="main" class="wrap"><section class="section prose"><h1 class="text-h1">${esc(h1)}</h1>${html}</section></main>` });

for (const g of GUIDES) textPage(g.slug, g.h1, g.title, g.desc, g.html, { type: "article",
  jsonld: [ld({ "@type": "Article", headline: g.h1, description: g.desc, dateModified: today, author: { "@type": "Organization", name: cfg.name } }), crumbs(g.h1, g.slug)].join("\n") });

textPage("privacy", "Privacy", `Privacy: Your PDFs Are Never Uploaded | ${cfg.name}`,
  `How ${cfg.name} handles your files: they stay in your browser and are never uploaded. Also what the ads and cookies on this site do.`, `
<h2>Do you store my files?</h2>
<p>No. Your files are never sent to us or to anyone else. Each tool opens the file inside your browser, changes it in your computer's memory and gives you the result as a download. We have no server that receives files, so we cannot see, keep or share them.</p>
<p>When you start on one page and continue in the editor, the browser keeps a copy of the file in its own storage on your device for the few seconds the switch takes. The editor deletes that copy when it opens the file.</p>
<h2>Accounts and personal details</h2>
<p>There are no accounts. We do not ask for your name or email address. The site remembers one setting on your device: light or dark mode.</p>
<h2>Do the ads see my files?</h2>
<p>No. The ad code cannot read the files that you open in the tools.</p>
<h2>Which cookies does the site use?</h2>
<p>The site itself sets no cookies. Ads from Google AdSense pay for this site. Google and its partners can use cookies and similar technology to show ads and to measure them. Ads can be based on your earlier visits to this site and other sites.</p>
<ul>
  <li>Change or switch off personalised ads in <a href="https://adssettings.google.com" rel="noopener">Google Ads Settings</a>.</li>
  <li>Read <a href="https://policies.google.com/technologies/partner-sites" rel="noopener">how Google uses data from sites that use its services</a>.</li>
  <li>Where the law requires it, a message asks for your choice before personalised ads load.</li>
</ul>
<h2>Hosting</h2>
<p>The company that hosts this site records standard technical data for each page request, such as the IP address and the browser type. This is normal for every website. It does not include your files.</p>
${hasContact ? `<h2>Contact</h2><p>Questions about privacy: <a href="mailto:${esc(cfg.contactEmail)}">${esc(cfg.contactEmail)}</a></p>` : ""}`);

textPage("about", `About ${cfg.name}`, `About ${cfg.name} - Free PDF Tools With No Upload`,
  `What ${cfg.name} is, why the tools run in your browser with no upload, how the site is free, and what the tools can and cannot do yet.`, `
<p>${esc(cfg.name)} is a set of free PDF tools. It exists for one reason: most PDFs that people need to change are private. They are contracts, payslips, medical letters and ID scans. Sending them to an unknown server only to add a signature is a bad trade.</p>
<h2>How do the tools work without a server?</h2>
<p>Modern browsers are strong enough to do this work alone. The PDF software is part of each page. It runs inside your browser tab, and your file stays on your device from start to finish.</p>
<h2>How is it free?</h2>
<p>The pages show ads. Because your own device does the work, each file costs us nothing. So there is no paid plan, no account and no limit.</p>
<h2>What you can do</h2>
<ul>${MAIN.map(t => `<li><a href="/${t.slug}">${t.name}</a>: ${t.short}</li>`).join("")}</ul>
<h2>What it cannot do yet</h2>
<ul>
  <li>Change text that is already in a PDF. You can cover it and type new text.</li>
  <li>Read text from scans (OCR).</li>
  <li>Add or remove a password.</li>
  <li>Convert to or from Word and Excel files.</li>
</ul>
<h2>Built with open software</h2>
<p>PDF pages are drawn by PDF.js from Mozilla. Files are written by pdf-lib. Both are open source.</p>`);

textPage("terms", "Terms of use", `Terms of Use | ${cfg.name}`, `The rules for using the free PDF tools on ${cfg.name}.`, `
<p>These terms apply when you use ${esc(cfg.name)}. If you do not agree with them, do not use the site.</p>
<h2>The service</h2>
<p>${esc(cfg.name)} gives you free PDF tools that run in your browser. We can change, add or remove tools at any time.</p>
<h2>Your files</h2>
<p>Your files stay on your device. You are responsible for the files you open and for what you do with the results. Use the tools only on files that you have the right to change.</p>
<h2>Keep your originals</h2>
<p>The tools give you new files and do not change your originals. Check each result before you rely on it or delete an original. This matters most for redaction and compression.</p>
<h2>No warranty</h2>
<p>The site is provided as it is, without any promise that it is free of errors or fit for a specific purpose. As far as the law allows, we are not liable for loss or damage that comes from using the site.</p>
<h2>Fair use</h2>
<p>Do not try to break the site, overload it, or use it to do something illegal.</p>
<h2>Ads</h2>
<p>The site shows ads from Google AdSense. The <a href="/privacy">privacy page</a> explains what that means for you.</p>
<h2>Changes</h2>
<p>We can update these terms. The date below shows the last change.</p>
<p class="muted">Last updated: ${today}</p>`);

if (hasContact) textPage("contact", "Contact", `Contact | ${cfg.name}`, `How to reach the people behind ${cfg.name}.`, `
<p>Questions, a problem with a tool, or an idea for a new tool? Write to us:</p>
<p><a class="btn primary" href="mailto:${esc(cfg.contactEmail)}">${esc(cfg.contactEmail)}</a></p>
<p>Please do not send us your PDF files unless we ask for a sample. We never need them to answer a question.</p>`);
else warn.push("contactEmail is empty: no /contact page was built (AdSense reviewers expect one)");

textPage("404", "Page not found", `Page Not Found | ${cfg.name}`, "This page does not exist.", `
<p>This address has no page. Pick a tool to continue:</p>
${chips(MAIN)}
<p style="margin-top:1.4em"><a class="btn" href="/">Go to the home page</a></p>`, { noindex: true });

/* ------------------------------------------------------------------ editor: keep it out of search results (edit-pdf is the page that ranks) */
const ed = join(here, "public/editor/index.html");
let edHtml = readFileSync(ed, "utf8");
if (!edHtml.includes('name="robots"')) { edHtml = edHtml.replace("<title>", '<meta name="robots" content="noindex">\n<title>'); writeFileSync(ed, edHtml); }

/* ------------------------------------------------------------------ ads, robots, sitemap, manifest */
out("assets/ads.js", `window.FOLIO_ADS=${JSON.stringify(cfg.ads)};\n` + readFileSync(join(here, "src/ads.js"), "utf8"));
const pub = (cfg.ads.client || "").replace(/^ca-/, "");
out("ads.txt", pub ? `google.com, ${pub}, DIRECT, f08c47fec0942fa0\n` : "# Set ads.client in site.config.mjs and build again. This file then holds your AdSense line.\n");
out("robots.txt", `User-agent: *\nAllow: /\n${cfg.url ? `Sitemap: ${cfg.url}/sitemap.xml\n` : ""}`);
out("site.webmanifest", JSON.stringify({ name: cfg.name, short_name: cfg.name, start_url: "/", display: "browser", background_color: "#FAF9F7", theme_color: "#D4380D",
  icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png" }] }, null, 1));
if (cfg.url) out("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${
  pages.map(p => `<url><loc>${cfg.url}/${p}</loc><lastmod>${today}</lastmod></url>`).join("\n")}\n</urlset>\n`);
else warn.push("url is empty: no sitemap.xml, no canonical links and no share picture links were written");
if (!existsSync(join(here, "public/og.png"))) warn.push("public/og.png is missing: run  npm run icons");

console.log(`Built ${pages.length + 1} pages into public/`);
for (const w of warn) console.log("  note: " + w);
