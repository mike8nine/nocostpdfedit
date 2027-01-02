"""After node build.mjs, run python tests/compare.py and open the printed URL.
Use --preview for an unmodified production preview, --output DIR for reports.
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
from PIL import ImageChops
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader
from PIL import Image, ImageDraw
sys.dont_write_bytecode = True
from privacy import check, PUBLIC, HEADERS, fixtures, CSP

SLUG = "/compare-pdf"
EXPECTED = {"pdf", "current", "counts", "txt", "md", "drawing"}


def examples():
    cases = fixtures()
    pdfmetrics.registerFont(TTFont("Example", str(PUBLIC / "fonts/DejaVuSans.ttf")))
    for rev in (0, 1):
        stream = io.BytesIO()
        doc = canvas.Canvas(stream, pagesize=(440, 550))
        doc.setFont("Example", 14)
        doc.drawString(20, 350, "Łódź / Změna / Договор / Αθήνα " + ("42,50" if rev else "42,51"))
        doc.save()
        cases["multilingual"+str(rev)] = stream.getvalue()
        stream = io.BytesIO()
        doc = canvas.Canvas(stream, pagesize=(440, 550))
        img = Image.new("RGB", (440, 550), "white")
        pen = ImageDraw.Draw(img)
        pen.rectangle((50, 50, 180, 90), fill="black")
        if rev:
            pen.rectangle((190, 210, 206, 214), fill="blue")
        doc.drawImage(ImageReader(img), 0, 0)
        doc.save()
        cases["image"+str(rev)] = stream.getvalue()
    return cases


def verify(name, raw):
    if name in {"counts", "txt", "md"}:
        text = raw.decode("utf-8")
        check("Findings 9" in text and "Reviewed 1" in text, "Totals")
        for value in ("4,500.00", "4,250.00", "2027-03-15", "must"):
            check((value in text) == (name != "counts"), "Text export content")
        if name == "md":
            check(all(line.startswith("    ") for line in text.splitlines()), "Literal block")
        return
    reader = PdfReader(io.BytesIO(raw))
    check(len(reader.pages) == (1 if name == "current" else 3), "Pages")
    with pdfium.PdfDocument(raw) as doc:
        for i, page in enumerate(doc):
            img = page.render(scale=1).to_pil().convert("RGB")
            if name == "drawing":
                check(img.size == (545, 635), "Original page size")
                if i == 0:
                    check("4,250.00" in reader.pages[i].extract_text(), "Wrong revision")
                    red, green, blue = img.crop((210, 510, 325, 557)).split()
                    check(ImageChops.subtract(blue, red).getextrema()[1] > 45, "Missing drawing")
            else:
                check(img.size == (1200, 920), "Report page size")
                check(not reader.pages[i].extract_text(), "Unexpected text")
                if "/Annots" in reader.pages[i]:
                    check(len(reader.pages[i]["/Annots"]) == 0, "Unexpected annotation")
                    print("Verified empty annotation array", flush=True)
                if i == 0:
                    red, green, blue = img.crop((20, 130, 585, 770)).split()
                    check(ImageChops.subtract(red, green).getextrema()[1] > 65, "Missing left marks")
                    red, green, blue = img.crop((612, 130, 1185, 770)).split()
                    check(ImageChops.subtract(green, red).getextrema()[1] > 65, "Missing right marks")
                if i == 1:
                    check(img.crop((40,150,560,750)).convert("L").getextrema()[0] > 200, "Unexpected original")
                    check(img.crop((650,150,1120,750)).convert("L").getextrema()[0] < 90, "Missing inserted page")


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
        if "\n/" + path.split("/")[-1] + "\n  Content-Security-Policy:" in HEADERS or path.split("/")[-1].startswith("compare-"):
            csp = CSP
            if not self.server.preview:
                csp = CSP.replace("connect-src 'none'", "connect-src 'self'")
                data = data.replace(b"connect-src 'none'", b"connect-src 'self'")
        elif path.startswith(("/fit/", "/shots/", "/batch/", "/privacy-check/", "/anonymizer/", "/comparison/")):
            csp = "default-src 'none'; script-src 'self'; connect-src 'none'"
        if path == "/comparison/app.js" and not self.server.preview:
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
                    suffix = {"md":".md", "txt":".txt", "counts":".txt"}.get(name,".pdf")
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
        end = time.monotonic() + (900 if args.preview else 300)
        while time.monotonic() < end and not server.done and not server.failed:
            server.handle_request()
        if not args.preview:
            check(server.done and not server.failed, "Browser tests did not pass")
            print("PASS independent comparison reports, drawing, offline and browser assertions")
