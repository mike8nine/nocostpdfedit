"""Build with node build.mjs. Run python tests/fit.py and open the printed
URL in a browser. Requires pypdf and Pillow. Use --preview for manual testing
with the real CSP, without the test harness. Only use synthetic documents.
"""
import argparse
import io
import mimetypes
import secrets
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from PIL import ImageStat
from pypdf import PdfReader, PdfWriter

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"
SLUG = "/combine-pdf-under-limit"
EXPECTED = {"base", "fit", "protected", "mixed", "rotated", "scan", "exact", "camera"}
HEADERS = (PUBLIC / "_headers").read_text(encoding="utf-8")
CSP = HEADERS.split("Content-Security-Policy: ")[1].splitlines()[0]


def check(test, why):
    if not test:
        raise AssertionError(why)


def verify(case, raw):
    doc = PdfReader(io.BytesIO(raw), strict=True)
    texts = [page.extract_text() for page in doc.pages]
    images = [list(p.images) for p in doc.pages]
    if case == "exact":
        check(len(doc.pages) == 1 and "NORTH MILL STUDIO" in texts[0] and not images[0], "single-page boundary")
    elif case in {"base", "fit", "protected"}:
        i = 1 if case == "protected" else 0
        check(len(doc.pages) == 3 and "NORTH MILL STUDIO" in texts[i], "lost searchable letter")
        check(len(images[i]) == 0 and sum(map(len, images)) == 2, "wrong number of pictures")
        for group in images:
            for pic in group:
                check(ImageStat.Stat(pic.image.convert("L")).stddev[0] > 15, "missing detail")
        if case == "base":
            verify.original = images[1][0].data
        if case == "protected":
            check(images[0][0].data == verify.original, "protected photo was changed")
        if case in {"protected", "fit"}:
            check(len(raw) < 2000000, "limit missed")
    elif case in {"mixed", "rotated"}:
        check(len(doc.pages) == 4, "wrong mixed count")
        check("Text page 2" in texts[0] and "Text page 1" in texts[2], "wrong order")
        check(doc.pages[0].rotation == (90 if case == "rotated" else 0), "rotation lost")
        check(len(images[1]) == len(images[3]) == 1, "wrong mixed images")
        for page, channel in [(1, 0), (3, 2)]:
            p = images[page][0].image.convert("RGB")
            check(p.getpixel((p.width//2, p.height//2))[channel] > 215, "wrong image color")
    elif case == "scan":
        check(len(doc.pages) == 2 and "OCR LAYER" in texts[1], "lost OCR")
        check(len(images[0]) == 1 and len(raw) < 2000000, "scan not reduced")
    elif case == "camera":
        p = images[0][0].image
        check(p.height > p.width and doc.pages[0].mediabox.height > doc.pages[0].mediabox.width,
              "camera orientation lost")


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
                # The only CSP exception is same-origin delivery of test outputs.
                csp = CSP.replace("connect-src 'none'", "connect-src 'self'")
                data = data.replace(b"connect-src 'none'", b"connect-src 'self'")
        elif path.startswith("/fit/"):
            csp = HEADERS.split("Content-Security-Policy: ")[3].splitlines()[0]
        if path == "/fit/app.js" and not self.server.preview:
            w = PdfWriter()
            w.add_blank_page(220, 340)
            w.encrypt("test-password")
            buf = io.BytesIO()
            w.write(buf)
            import base64
            suite = (ROOT / "tests/fit.browser.js").read_text(encoding="utf-8")
            marker = data.split(b'./assistant.js?v=')[1].split(b'"')[0].decode()
            suite = suite.replace("BUILD_ID", marker)
            suite = suite.replace("TOKEN_HERE", self.server.token).replace("ENCRYPTED_HERE", base64.b64encode(buf.getvalue()).decode())
            data += b"\n" + suite.encode()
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
                print(raw[:600].decode(errors="replace"), flush=True)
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
            print("PASS eight independent PDF checks and all browser assertions")
