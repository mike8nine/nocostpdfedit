// Adds the texts from i18n/new.<lang>.json to i18n/site.<lang>.json.  Run:  node i18n/merge-new.mjs es
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const dir = dirname(fileURLToPath(import.meta.url)), lang = process.argv[2];
const add = JSON.parse(readFileSync(join(dir, `new.${lang}.json`), "utf8"));
const file = join(dir, `site.${lang}.json`), site = JSON.parse(readFileSync(file, "utf8"));
for (const part of Object.keys(add)) site[part] = { ...site[part], ...add[part] };
writeFileSync(file, JSON.stringify(site, null, 2) + "\n");
console.log(`merged new.${lang}.json into site.${lang}.json`);
