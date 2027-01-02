"""After node build.mjs, run python tests/scans.py and open the printed URL.
Use --preview for an unmodified production preview, --output DIR for PDFs.
Same dependencies as tests/privacy.py. Synthetic data only.
"""
import argparse
import base64
import io
import json
import mimetypes
import secrets
import sys
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from pypdf import PdfReader
import pypdfium2 as pdfium
from reportlab.pdfgen import canvas
from PIL import Image, ImageDraw
sys.dont_write_bytecode = True
from privacy import check, PUBLIC, HEADERS, fixtures, CSP

SLUG = "/merge-double-sided-scans"
ORDER = {"reverse":"123456", "forward":"123456", "one":"123456", "mixed":"123456",
         "turn":"123456", "gap":"12356", "blank":"123_56", "edit":"321456",
         "photos":"____", "crop":"____", "scanned":"__"}
EXPECTED = set(ORDER)


def examples():
    cases = fixtures()
    for seq in ("135", "642", "246", "135642", "123456", "163452", "62", "11_", "13562"):
        stream = io.BytesIO()
        doc = canvas.Canvas(stream, pagesize=(360, 480))
        for n in seq:
            if n != "_":
                doc.setFont("Helvetica-Bold", 85)
                doc.drawString(40, 300, n)
                doc.setFillColorRGB(int(n)/7, .45, .2)
                doc.rect(30, 45, 50*int(n), 70, stroke=0, fill=1)
            doc.showPage()
        doc.save()
        cases[seq] = stream.getvalue()
    for n in range(4):
        stream = io.BytesIO()
        im = Image.new("RGB", (480, 640), "white")
        ImageDraw.Draw(im).rectangle((48, 80, 120+n*90, 225), fill=(n*60, 80, 40))
        im.save(stream, format="PNG" if n%2 else "JPEG")
        cases["photo"+str(n)] = stream.getvalue()
    return cases


def verify(name, raw):
    reader = PdfReader(io.BytesIO(raw))
    order = ORDER[name]
    check(len(reader.pages) == len(order), "Page count")
    with pdfium.PdfDocument(raw) as doc:
        for i, page in enumerate(doc):
            src = reader.pages[i]
            im = page.render(scale=1).to_pil().convert("RGB")
            angle = 180 if name == "turn" and i%2 else 90*i if name == "crop" else 0
            check(src.rotation == angle, "Rotation")
            if name == "crop":
                check(im.size == ((500,400) if i%2 else (400,500)), "CropBox")
                check("INVISIBLE-3355" in src.extract_text(), "Hidden text layer")
                continue
            if name == "scanned":
                check(im.size == (500,600) and im.getpixel((200,300))[1] > 90 and im.getpixel((200,300))[0] < 20, "Scan")
                continue
            check(im.size == (360,480), "Geometry")
            if name == "photos":
                check(abs(im.getpixel((48,90))[0]-60*i) < 6, "Photo content or order")
            elif order[i] == "_":
                check(not src.extract_text() and im.convert("L").getextrema()[0] == 255, "Inserted blank")
            else:
                check(src.extract_text().strip() == order[i], "Page identity")
                check(im.convert("L").getextrema()[0] < 25, "Rendering")


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def serve(self, data, kind="text/plain", status=200, csp=None):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        if csp:
            self.send_header("Content-Security-Policy", csp)
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        path = urlsplit(self.path).path
        if self.server.offline:
            self.server.unexpected.add(path)
            return self.serve(b"offline", status=503)
        file = (PUBLIC / path.lstrip("/")).resolve()
        if not file.is_relative_to(PUBLIC):
            return self.send_error(404)
        if not file.is_file():
            file = file / "index.html" if file.is_dir() else file.with_suffix(".html")
        if not file.is_file():
            return self.send_error(404)
        data = file.read_bytes()
        csp = None
        if "\n/" + path.split("/")[-1] + "\n  Content-Security-Policy:" in HEADERS or path.split("/")[-1].startswith(("compare-", "anonymize-")):
            csp = CSP
            if not self.server.preview:
                csp = CSP.replace("connect-src 'none'", "connect-src 'self'")
                data = data.replace(b"connect-src 'none'", b"connect-src 'self'")
        elif path.startswith(("/fit/", "/shots/", "/batch/", "/privacy-check/", "/anonymizer/", "/comparison/", "/scan-tools/")):
            csp = "default-src 'none'; script-src 'self'; connect-src 'none'"
        if path == "/scan-tools/app.js" and not self.server.preview:
            suite = Path(__file__).with_suffix(".browser.js").read_text(encoding="utf-8")
            marker = data.split(b'./assistant.js?v=')[1].split(b'"')[0].decode()
            suite = (suite
                     .replace("BUILD_ID", marker)
                     .replace("TOKEN_HERE", self.server.token)
                     .replace("FIXTURES_HERE", json.dumps({k: base64.b64encode(v).decode() for k,v in examples().items()})))
            data += b"\n" + suite.encode()
        typ = "text/javascript" if file.suffix in (".js", ".mjs") else mimetypes.guess_type(file.name)[0]
        self.serve(data, typ or "application/octet-stream", csp=csp)

    def do_POST(self):
        name = self.path.removeprefix("/test/")
        n = int(self.headers.get("Content-Length", 0))
        if (self.server.preview or name not in self.server.expected | {"offline", "done", "error"} or
                self.headers.get("X-Test") != self.server.token or not 0 <= n < 30000000):
            return self.send_error(403)
        raw = self.rfile.read(n)
        try:
            if name == "offline":
                self.server.offline = True
            elif name == "done":
                check(self.server.results == self.server.expected, "Missing exports")
                check(self.server.offline and not self.server.unexpected, str(self.server.unexpected))
                self.server.done = True
            elif name == "error":
                self.server.failed = True
                print(raw[:1600].decode(errors="replace"), flush=True)
            else:
                verify(name, raw)
                if self.server.output:
                    suffix = ".pdf"
                    (self.server.output / (name + suffix)).write_bytes(raw)
                self.server.results.add(name)
                print("Verified", name, len(raw), flush=True)
            self.serve(b"OK")
        except Exception as e:
            traceback.print_exc()
            self.server.failed = True
            self.serve(str(e).encode(), status=422)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--preview", action="store_true")
    p.add_argument("--output", type=Path, help="Save verified synthetic exports for visual inspection")
    args = p.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        server.timeout = 0.5
        server.token = secrets.token_hex(16)
        server.preview = args.preview
        server.expected = EXPECTED
        server.output = args.output
        if args.output:
            args.output.mkdir(parents=True, exist_ok=True)
        server.offline = server.done = server.failed = False
        server.results, server.unexpected = set(), set()
        path = SLUG
        print(f"Open http://127.0.0.1:{server.server_port}{path}", flush=True)
        end = time.monotonic() + 900
        while time.monotonic() < end and not server.done and not server.failed:
            server.handle_request()
        if not args.preview:
            check(server.done and not server.failed, "Browser tests did not pass")
            print("PASS independent page sequence, dimensions, rotations, image content, offline and browser assertions")
