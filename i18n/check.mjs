// Checks one translation against the English source.  Run:  node i18n/check.mjs es
// It finds: broken JSON, missing or extra keys, lost placeholders, changed links or HTML tags, and titles or descriptions that are too long.
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const lang = process.argv[2];
if (!lang) { console.log("usage: node i18n/check.mjs <language code>"); process.exit(2); }
const errors = [], notes = [];
const load = (kind, code) => {
  const f = join(dir, `${kind}.${code}.json`);
  if (!existsSync(f)) { errors.push(`missing file: i18n/${kind}.${code}.json`); return null; }
  try { return JSON.parse(readFileSync(f, "utf8")); } catch (e) { errors.push(`i18n/${kind}.${code}.json is not valid JSON: ${e.message}`); return null; }
};
const holes = s => [...s.matchAll(/\{\/?[a-zA-Z]+\}/g)].map(m => m[0]).sort().join(" ");
const links = s => [...s.matchAll(/\]\((\/[a-z0-9-]*)\)/g)].map(m => m[1]).sort().join(" ");
const tags = s => [...s.matchAll(/<[^>]+>/g)].map(m => m[0]).join("");
const NAME = "nocostpdfedit";

function walk(en, tr, path, kind) {
  if (typeof en === "string") {
    if (typeof tr !== "string") return errors.push(`${path}: must be text`);
    if (!tr.trim()) errors.push(`${path}: is empty`);
    if (holes(en) !== holes(tr)) errors.push(`${path}: placeholders differ. English has [${holes(en)}], translation has [${holes(tr)}]`);
    if (links(en) !== links(tr)) errors.push(`${path}: link targets differ. English has [${links(en)}], translation has [${links(tr)}]`);
    if (tags(en) !== tags(tr)) errors.push(`${path}: HTML tags differ from the English text (keep every tag and attribute, in the same order)`);
    if (en.includes(NAME) && !tr.includes(NAME)) errors.push(`${path}: the brand name ${NAME} is missing`);
    const real = tr.replaceAll("{name}", NAME);
    if (/\.title$/.test(path) && kind === "site" && real.length > 60) errors.push(`${path}: title has ${real.length} characters (limit 60)`);
    if (/\.desc$/.test(path) && kind === "site" && real.length > 155) errors.push(`${path}: description has ${real.length} characters (limit 155)`);
    if (lang !== "en" && en === tr && en.length > 24 && /[a-z]{4,} [a-z]{4,}/.test(en)) notes.push(`${path}: same as English (check that it is translated)`);
    return;
  }
  if (Array.isArray(en)) {
    if (!Array.isArray(tr)) return errors.push(`${path}: must be a list`);
    if (en.length !== tr.length) return errors.push(`${path}: list has ${tr.length} items, English has ${en.length}`);
    return en.forEach((v, i) => walk(v, tr[i], `${path}[${i}]`, kind));
  }
  if (en && typeof en === "object") {
    if (!tr || typeof tr !== "object" || Array.isArray(tr)) return errors.push(`${path}: must be an object`);
    if (kind === "js" && /^js\.n\./.test(path)) {            // plural forms: categories depend on the language
      const need = new Intl.PluralRules(lang).resolvedOptions().pluralCategories;
      for (const c of need) if (typeof tr[c] !== "string") errors.push(`${path}: plural form "${c}" is missing (this language needs: ${need.join(", ")})`);
      for (const [c, v] of Object.entries(tr)) if (typeof v !== "string" || !v.includes("{n}")) errors.push(`${path}.${c}: must be text that contains {n}`);
      return;
    }
    for (const k of Object.keys(en)) { if (!(k in tr)) errors.push(`${path}.${k}: missing`); else walk(en[k], tr[k], `${path}.${k}`, kind); }
    for (const k of Object.keys(tr)) if (!(k in en)) errors.push(`${path}.${k}: extra key (not in English)`);
  }
}

// Second argument "new" checks only the file with newly added texts (i18n/new.<lang>.json).
const only = process.argv[3];
for (const kind of only ? [only] : ["site", "js", "editor"]) {
  const en = load(kind, "en"), tr = load(kind, lang);
  if (en && tr) walk(en, tr, kind === "new" ? "site" : kind, kind === "new" ? "site" : kind);
}
const site = only ? null : load("site", lang);
if (site && site.meta && site.meta.code !== lang) errors.push(`site.meta.code must be "${lang}"`);

for (const n of notes) console.log("note:  " + n);
for (const e of errors) console.log("ERROR: " + e);
console.log(errors.length ? `\n${errors.length} error(s) in "${lang}".` : `OK: "${lang}" passes all checks${notes.length ? ` (${notes.length} note(s) to look at)` : ""}.`);
process.exit(errors.length ? 1 : 0);
