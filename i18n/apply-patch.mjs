// Changes single texts in i18n/site.<lang>.json and i18n/js.<lang>.json from i18n/patch.<lang>.json.  Run:  node i18n/apply-patch.mjs es
// patch file:  { "site": { "home.glance.8.1": "new text" }, "js": { "err.locked": "new text" } }
// A site path is the keys from the top, joined with dots. Numbers are list positions. The path must exist already.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const dir = dirname(fileURLToPath(import.meta.url)), lang = process.argv[2];
const read = f => JSON.parse(readFileSync(join(dir, f), "utf8"));
const write = (f, v) => writeFileSync(join(dir, f), JSON.stringify(v, null, 2) + "\n");
const patch = read(`patch.${lang}.json`), en = read("patch.en.json");
for (const part of ["site", "js"]) {
  const a = Object.keys(en[part]).sort().join("|"), b = Object.keys(patch[part] || {}).sort().join("|");
  if (a !== b) { console.log(`ERROR: patch.${lang}.json "${part}" does not have the same keys as patch.en.json`); process.exit(1); }
}
const site = read(`site.${lang}.json`), toolKeys = Object.keys(site.tools);
for (const [path, text] of Object.entries(patch.site)) {
  // tool slugs contain no dots, but find them first so that a slug is one step
  let node = site, steps = path.split(".");
  if (steps[0] === "tools") { const slug = toolKeys.find(k => path.startsWith(`tools.${k}.`)); steps = ["tools", slug, ...path.slice(`tools.${slug}.`.length).split(".")]; }
  for (const k of steps.slice(0, -1)) node = node[k];
  const last = steps.at(-1);
  if (typeof node[last] !== "string") { console.log(`ERROR: ${path} is not a text in site.${lang}.json`); process.exit(1); }
  node[last] = text;
}
write(`site.${lang}.json`, site);
write(`js.${lang}.json`, { ...read(`js.${lang}.json`), ...patch.js });
console.log(`applied patch.${lang}.json`);
