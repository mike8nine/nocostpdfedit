// Makes the PNG icons and the share picture from the SVG logo. Run:  npm run icons
// (Only needed again when the logo changes.)
import sharp from "sharp";
import { readFileSync } from "node:fs";
const mark = readFileSync("public/favicon.svg");
for (const [name, size] of [["favicon-48.png", 48], ["apple-touch-icon.png", 180], ["icon-192.png", 192], ["icon-512.png", 512]])
  await sharp(mark, { density: 600 }).resize(size, size).png().toFile("public/" + name);
const inner = readFileSync("public/favicon.svg", "utf8").replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "").replace(/id="g"/g, 'id="g2"').replace(/url\(#g\)/g, "url(#g2)");
const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<rect width="1200" height="630" fill="#FAF9F7"/>
<rect x="0" y="0" width="1200" height="14" fill="#D4380D"/>
<g transform="translate(90 96) scale(1.75)">${inner}</g>
<text x="226" y="172" font-family="Segoe UI, Arial, sans-serif" font-size="58" font-weight="700" letter-spacing="-2" fill="#1B1411">nocost<tspan fill="#D4380D">pdf</tspan>edit</text>
<text x="90" y="330" font-family="Segoe UI, Arial, sans-serif" font-size="82" font-weight="700" letter-spacing="-3" fill="#1B1411">Free PDF editor that</text>
<text x="90" y="426" font-family="Segoe UI, Arial, sans-serif" font-size="82" font-weight="700" letter-spacing="-3" fill="#1B1411">never uploads your file</text>
<text x="90" y="530" font-family="Consolas, monospace" font-size="32" fill="#6A5F58">no upload  /  no account  /  no watermark  /  free</text>
</svg>`;
await sharp(Buffer.from(og)).png().toFile("public/og.png");
console.log("icons written");
