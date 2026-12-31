"""Run node build.mjs, then python tests/batch.py and open the printed URL.
Requires pypdf and Pillow. Use --preview for manual testing with the real
policy. The automated route is loopback-only. Use synthetic PDF files only.
"""
import argparse
import base64
import io
import mimetypes
import secrets
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from pypdf import PdfReader, PdfWriter

PUBLIC = Path(__file__).resolve().parents[1] / "public"
SLUG = "/redact-multiple-pages"
EXPECTED = {"example", "rotation", "private", "scan", "groups"}
HEADERS = (PUBLIC / "_headers").read_text(encoding="utf-8")
CSP = HEADERS.split("\n" + SLUG + "\n  Content-Security-Policy: ")[1].splitlines()[0]


def check(test, why):
    if not test:
        raise AssertionError(why)


def verify(name, body):
    doc = PdfReader(io.BytesIO(body), strict=True)
    count = {"example": 4, "rotation": 4, "private": 2, "scan": 1, "groups": 7}[name]
    check(len(doc.pages) == count, "page count")
    check(doc.metadata is None and not doc.attachments, "retained metadata or attachments")
    check(set(doc.root_object) == {"/Pages", "/Type"}, "unexpected catalog")
    check(b"SECRET" not in body and b"/Prev " not in body, "retained private data")
    check(len(doc.xref[0]) == count * 3 + 2, "unexpected indirect objects")
    for n, page in enumerate(doc.pages, 1):
        check(not page.extract_text() and "/Annots" not in page, "text or annotations")
        check(set(page["/Resources"]) == {"/XObject"} and len(page.images) == 1, "extra objects")
        check(page.get_contents().get_data().endswith(b"/Sheet Do\nQ\n"), "unexpected content")
        image = page.images[0].image.convert("RGB")
        check(image.getextrema()[0][1] > 170, "empty image")
        w, h = image.size

        def solid(rect, black=True):
            x, y, a, b = rect
            crop = image.crop((round(w*x), round(h*y), round(w*(x+a)), round(h*(y+b))))
            if black:
                check(crop.getextrema() == ((0, 0),)*3, f"{name} page {n} exposed pixels")
            else:
                check(crop.getextrema() == ((255, 255),)*3, f"{name} page {n} unexpected ink")

        if name == "example":
            solid((.34 if n == 3 else .21, .195, .32, .03))
            # Inspect the full marked region and clear margins on both sides.
            left = .335 if n == 3 else .204
            solid((left + .001, .190, .339, .041))
            solid((left - .02, .190, .017, .041), False)
            solid((left + .344, .190, .15, .041), False)
            check(image.crop((w*.06, h*.35, w*.84, h*.85)).convert("L").getextrema()[0]<100, "missing detail")
        elif name == "rotation":
            check((w > h) == (n % 2 == 0), "rotation lost")
            solid((.11, .11, .2, .15))
            solid((.96, .96, .04, .04))
        elif name == "groups":
            solid((.1, .1, .15, .15), n in {1, 3, 5, 7})
        else:
            solid((.06, .06, .39, .32))
            check(image.crop((w*.05, h*.55, w*.95, h*.95)).convert("L").getextrema()[0]<120, "visible content lost")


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
        if path.endswith(SLUG):
            csp = CSP
            if not self.server.preview:
                csp = CSP.replace("connect-src 'none'", "connect-src 'self'")
                data = data.replace(b"connect-src 'none'", b"connect-src 'self'")
        elif path.startswith(("/fit/", "/batch/")):
            csp = "default-src 'none'; script-src 'self'; connect-src 'none'"
        if path == "/batch/app.js" and not self.server.preview:
            w = PdfWriter()
            w.add_blank_page(220, 340)
            w.encrypt("test-password")
            buf = io.BytesIO()
            w.write(buf)
            suite = Path(__file__).with_suffix(".browser.js").read_text(encoding="utf-8")
            marker = data.split(b'./assistant.js?v=')[1].split(b'"')[0].decode()
            suite = suite.replace("BUILD_ID", marker).replace("TOKEN_HERE", self.server.token)
            data += b"\n"+suite.replace("ENCRYPTED_HERE", base64.b64encode(buf.getvalue()).decode()).encode()
        typ = "text/javascript" if file.suffix in (".js", ".mjs") else mimetypes.guess_type(file.name)[0]
        self.serve(data, typ or "application/octet-stream", csp=csp)

    def do_POST(self):
        name = self.path.removeprefix("/test/")
        n = int(self.headers.get("Content-Length", 0))
        if (self.server.preview or name not in EXPECTED | {"offline", "done", "error"} or
                self.headers.get("X-Test") != self.server.token or not 0 <= n < 18000000):
            return self.send_error(403)
        raw = self.rfile.read(n)
        try:
            if name == "offline":
                self.server.offline = True
            elif name == "done":
                check(self.server.results == EXPECTED, "Missing exports")
                check(self.server.offline and not self.server.unexpected, str(self.server.unexpected))
                self.server.done = True
            elif name == "error":
                self.server.failed = True
                print(raw[:1200].decode(errors="replace"), flush=True)
            else:
                verify(name, raw)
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
    args = p.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        server.timeout = 0.5
        server.token = secrets.token_hex(16)
        server.preview = args.preview
        server.offline = server.done = server.failed = False
        server.results, server.unexpected = set(), set()
        print(f"Open http://127.0.0.1:{server.server_port}{SLUG}", flush=True)
        end = time.monotonic() + (900 if args.preview else 300)
        while time.monotonic() < end and not server.done and not server.failed:
            server.handle_request()
        if not args.preview:
            check(server.done and not server.failed, "Browser tests did not pass")
            print("PASS five independent PDF inspections and all browser assertions")
