// Tiny local preview server with clean URLs (same behavior as Vercel "cleanUrls").
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "public");
const port = +process.env.PORT || 4173;
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".svg": "image/svg+xml", ".json": "application/json", ".woff2": "font/woff2", ".ttf": "font/ttf", ".txt": "text/plain",
  ".xml": "application/xml", ".ico": "image/x-icon", ".png": "image/png", ".wasm": "application/wasm" };
const isFile = async p => { try { return (await stat(p)).isFile(); } catch { return false; } };

createServer(async (req, res) => {
  let p = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^[\\/]+/, "");
  if (p.includes("..")) { res.writeHead(400).end(); return; }
  let f = join(root, p);
  if (!(await isFile(f))) f = (await isFile(f + ".html")) ? f + ".html" : join(root, p, "index.html");
  if (!(await isFile(f))) { res.writeHead(404, { "content-type": "text/plain" }).end("Not found"); return; }
  res.writeHead(200, { "content-type": types[extname(f)] || "application/octet-stream", "cache-control": "no-store" });
  res.end(await readFile(f));
}).listen(port, () => console.log(`nocostpdfedit preview: http://localhost:${port}`));
