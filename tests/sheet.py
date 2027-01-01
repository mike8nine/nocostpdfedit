"""Run node build.mjs, then python tests/sheet.py and open the loopback URL.
Use --preview for manual testing with production CSP. Synthetic fixtures only.
Requires Pillow, pypdf and pypdfium2.
"""
import argparse
import base64
import io
import mimetypes
import secrets
import sys
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from PIL import Image
from pypdf import PdfReader
import pypdfium2 as pdfium
sys.dont_write_bytecode = True
from shots import make_transparent_fixture, make_exif_jpeg_fixture, make_apng_fixture

PUBLIC = Path(__file__).resolve().parents[1] / "public"
SLUG = "/multiple-images-one-page-pdf"
EXPECTED = {"demo", "crop", "mixed", "tight", "stamped", "letter"}
HEADERS = (PUBLIC / "_headers").read_text(encoding="utf-8")
CSP = HEADERS.split("\n" + SLUG + "\n  Content-Security-Policy: ")[1].splitlines()[0]


def check(test, why):
    if not test:
        raise AssertionError(why)


def verify(name, raw):
    reader = PdfReader(io.BytesIO(raw), strict=True)
    count = 2 if name == "mixed" else 1
    check(len(reader.pages) == count and not reader.metadata, "Unexpected metadata or pages")
    check(set(reader.root_object) == {"/Pages", "/Type"}, "Unexpected catalog")
    check(b"SECRET" not in raw and b"private" not in raw, "Private string in PDF")
    with pdfium.PdfDocument(raw) as doc:
        for i, page in enumerate(reader.pages):
            mm = (279.4, 215.9) if name == "letter" else (210, 297)
            for pt, expected in zip(doc.get_page_size(i), mm):
                check(abs(pt*25.4/72-expected) < .01, "Paper size")
            check(not page.extract_text() and "/Annots" not in page, "Hidden text/annotations")
            images = page["/Resources"]["/XObject"]
            check(list(images) == ["/Sheet"], "Extra images")
            image = images["/Sheet"]
            check(image["/ColorSpace"] == "/DeviceRGB" and image["/Filter"] == "/FlateDecode", "RGB")
            check(not set(image).intersection({"/SMask", "/Metadata", "/Alternates", "/Mask"}), "Hidden source")
            rgb = Image.frombytes("RGB", (image["/Width"], image["/Height"]), image.get_data())
            dpi = round(rgb.width*25.4/mm[0])
            check(dpi in [200, 150, 110, 85, 72], "Unexpected DPI")
            rendered = doc[i].render(scale=1.5).to_pil().convert("RGB")
            for im in [rgb, rendered]:
                def at(x, y):
                    return im.getpixel((round(x/mm[0]*im.width), round(y/mm[1]*im.height)))
                check(min(at(3, 3)) > 246, "White margin")
                check(min(im.getextrema()[0]) < 160, "Blank page")
                if name == "demo":
                    for x in [55, 155]:
                        for y in [115, 180]:
                            check(min(at(x, y)) < 240, "Missing tile")
                if name == "crop":
                    # Original 240x160. Crop x=0..180, then rotate clockwise.
                    # At 80mm wide, 1px = .5mm. Center = (105,148.5).
                    check(max(at(115, 145)) < 6, "Mask not rotated")
                    check(at(82, 133)[1] > 145 and at(82, 133)[0] < 60, "Green lost")
                    # x=137 is the padded mask boundary. Check the clear strip beyond it.
                    check(min(at(141, 170)) > 246, "Hidden alpha")
                    red, green, blue = (band.tobytes() for band in im.split())
                    check(not any(r > 140 and g < 80 and b < 80 for r,g,b in zip(red,green,blue)), "Secret red pixels")
                if name == "letter":
                    # EXIF orientation 6 -> red top right, blue bottom left.
                    check(at(155, 69)[0] > 170 and at(123, 130)[2] > 170, "EXIF")
                    check(at(165, 70)[0] > 180 and at(165, 70)[1] < 80, "Print width")
                    check(min(at(168, 70)) > 245, "Width overflow")
                if name == "mixed":
                    if i == 0:
                        check(at(55, 148)[1] > 145 and at(55, 148)[0] < 100, "WebP missing")
                        check(at(155, 148)[0] > 180 and at(155, 148)[1] < 90, "PDF page 1")
                    else:
                        check(at(55, 148)[2] > 180 and at(55, 148)[0] < 90, "PDF page 2")
                        check(min(at(155, 148)) > 245, "Extra item")
            if name == "letter":
                def dark(x):
                    px = round(x*rgb.width/mm[0])
                    return min(rgb.getpixel((px, y))[0] for y in range(round(201*rgb.height/mm[1]), round(203*rgb.height/mm[1]))) < 100
                check(dark(115) and dark(164) and not dark(113) and not dark(166), "50 mm scale")
            if name == "tight":
                check(len(raw) < 1600000 and dpi < 200, "Strict size reduction")
            if name == "stamped":
                check(min(rgb.crop((rgb.width*.45, rgb.height*.47, rgb.width*.55, rgb.height*.53)).getextrema()[0]) < 180, "Watermark missing")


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
        if "\n/" + path.split("/")[-1] + "\n  Content-Security-Policy:" in HEADERS:
            csp = CSP
            if not self.server.preview:
                csp = CSP.replace("connect-src 'none'", "connect-src 'self'")
                data = data.replace(b"connect-src 'none'", b"connect-src 'self'")
        elif path.startswith(("/fit/", "/shots/", "/batch/", "/sheet/")):
            csp = "default-src 'none'; script-src 'self'; connect-src 'none'"
        if path == "/sheet/app.js" and not self.server.preview:
            suite = Path(__file__).with_suffix(".browser.js").read_text(encoding="utf-8")
            marker = data.split(b'./assistant.js?v=')[1].split(b'"')[0].decode()
            suite = (suite
                     .replace("BUILD_ID", marker)
                     .replace("TOKEN_HERE", self.server.token)
                     .replace("TRANSPARENT_PNG_HERE", base64.b64encode(make_transparent_fixture()).decode())
                     .replace("EXIF_JPEG_HERE", base64.b64encode(make_exif_jpeg_fixture()).decode())
                     .replace("APNG_HERE", base64.b64encode(make_apng_fixture()).decode()))
            data += b"\n" + suite.encode()
        typ = "text/javascript" if file.suffix in (".js", ".mjs") else mimetypes.guess_type(file.name)[0]
        self.serve(data, typ or "application/octet-stream", csp=csp)

    def do_POST(self):
        name = self.path.removeprefix("/test/")
        n = int(self.headers.get("Content-Length", 0))
        if (self.server.preview or name not in EXPECTED | {"offline", "done", "error"} or
                self.headers.get("X-Test") != self.server.token or not 0 <= n < 30000000):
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
        server.output = args.output
        if args.output:
            args.output.mkdir(parents=True, exist_ok=True)
        server.offline = server.done = server.failed = False
        server.results, server.unexpected = set(), set()
        print(f"Open http://127.0.0.1:{server.server_port}{SLUG}", flush=True)
        end = time.monotonic() + (900 if args.preview else 300)
        while time.monotonic() < end and not server.done and not server.failed:
            server.handle_request()
        if not args.preview:
            check(server.done and not server.failed, "Browser tests did not pass")
            print(f"PASS {len(EXPECTED)} independent PDF inspections and all browser assertions")
