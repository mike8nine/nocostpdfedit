"""Run node build.mjs, then python tests/labels.py and open the loopback URL.
Use --preview for manual testing with production CSP. Synthetic fixtures only.
Requires Pillow, pypdf, pypdfium2, reportlab and zxing-cpp.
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
from reportlab.lib.utils import ImageReader
from reportlab.graphics import renderPDF
from reportlab.graphics.barcode import createBarcodeDrawing
from pypdf import PdfReader
import pypdfium2 as pdfium
import zxingcpp
from reportlab.pdfgen import canvas
from reportlab.graphics.barcode import code128
from pypdf import PdfWriter

PUBLIC = Path(__file__).resolve().parents[1] / "public"
SLUG = "/shipping-label-cropper"
EXPECTED = {"clean", "vector", "metric", "batch", "rotate_clean", "rotate_vector", "test_inch", "test_metric", "scan"}
HEADERS = (PUBLIC / "_headers").read_text(encoding="utf-8")
CSP = HEADERS.split("\n" + SLUG + "\n  Content-Security-Policy: ")[1].splitlines()[0]


def check(test, why):
    if not test:
        raise AssertionError(why)


def rotated():
    # A portrait 4x6 label in a larger page. Nonzero crop box on all four
    # rotations, with excluded content, metadata and synthetic barcodes.
    file = io.BytesIO()
    c = canvas.Canvas(file, pagesize=(420, 600))
    for angle in range(0, 360, 90):
        c.drawString(10, 10, "SECRET-OUTSIDE")
        c.rect(66, 94, 260, 404, stroke=1)
        c.setFont("Helvetica-Bold", 24)
        c.drawString(90, 445, "ROTATION")
        c.drawString(90, 388, str(angle))
        code128.Code128(f"ROT{angle}", barWidth=1.5, barHeight=54).drawOn(c, 86, 145)
        c.showPage()
    c.save()
    writer = PdfWriter()
    for i, page in enumerate(PdfReader(file).pages):
        page.cropbox.lower_left = (52, 80)
        page.cropbox.upper_right = (340, 512)
        page.rotate(90*i)
        writer.add_page(page)
    writer.add_metadata({"/Title": "SECRET-FILE"})
    out = io.BytesIO()
    writer.write(out)
    return out.getvalue()


def scan():
    # One full-page image with a real QR in the label and an unwanted
    # Code 128 on the receipt. Confirm both can be read before cropping.
    src = io.BytesIO()
    c = canvas.Canvas(src, pagesize=(612,792))
    c.rect(174,328,264,408)
    c.setFont("Helvetica-Bold",22)
    c.drawString(202,682,"SAMPLE RETURN")
    qr = createBarcodeDrawing("QR",value="SCAN123",width=140,height=140)
    renderPDF.draw(qr,c,236,375)
    c.drawString(140,184,"SECRET RECEIPT")
    code128.Code128("RECEIPT99",barWidth=2,barHeight=60).drawOn(c,140,80)
    c.save()
    with pdfium.PdfDocument(src.getvalue()) as pdf:
        image = pdf[0].render(scale=2).to_pil().convert("RGB")
    check({x.text for x in zxingcpp.read_barcodes(image)} == {"SCAN123","RECEIPT99"}, "Scan fixture")
    out = io.BytesIO()
    c = canvas.Canvas(out, pagesize=(612,792))
    c.setTitle("SECRET SCAN")
    c.drawImage(ImageReader(image),0,0,width=612,height=792)
    c.save()
    return out.getvalue()


def verify(name, raw):
    reader = PdfReader(io.BytesIO(raw), strict=True)
    count = 4 if name.startswith("rotate") else 2 if name == "batch" else 1
    clean = name in ("clean", "metric", "batch", "rotate_clean", "scan")
    metric = name in ("metric", "test_metric")
    width, height = (100, 150) if metric else (101.6, 152.4)
    check(len(reader.pages) == count and not reader.metadata and not reader.attachments, "Unexpected metadata or pages")
    if clean:
        check(set(reader.root_object) == {"/Pages", "/Type"}, "Unexpected catalog")
        check(not any(word in raw for word in (b"SECRET", b"receipt", b"Sample product")), "Hidden content")
    with pdfium.PdfDocument(raw) as doc:
        for i, page in enumerate(reader.pages):
            for pt, expected in zip(doc.get_page_size(i), [width, height]):
                check(abs(pt*25.4/72-expected) < .01, "Roll size")
            check(not page.get("/Annots"), "Annotations")
            if clean:
                check("/Annots" not in page, "Unexpected annotation array in private copy")
            if clean:
                check(not page.extract_text(), "Hidden text")
                images = page["/Resources"]["/XObject"]
                check(list(images) == ["/Sheet"], "Extra images")
                img = images["/Sheet"]
                check(img["/ColorSpace"] == "/DeviceRGB" and img["/Filter"] == "/FlateDecode", "RGB")
                check(img["/Width"] == round(width*300/25.4) and img["/Height"] == round(height*300/25.4), "DPI")
                check(len(img.get_data()) == img["/Width"]*img["/Height"]*3, "Missing pixels")
            elif "vector" in name:
                forms = page["/Resources"]["/XObject"]
                check(len(forms) == 1 and next(iter(forms.values())).get_object()["/Subtype"] == "/Form", "Vector detail lost")
            for dpi in [203, 300]:
                im = doc[i].render(scale=dpi/72).to_pil().convert("RGB")
                codes = zxingcpp.read_barcodes(im)
                expected = "ROT"+str(i*90) if name.startswith("rotate") else ("SCAN123" if name == "scan" else "TEST123")
                check([c.text for c in codes] == [expected], f"{name} page {i} {dpi} DPI barcode mismatch")
                check(codes[0].rotation == 0, f"{name} page {i} barcode rotation")
                if name == "scan":
                    continue
                if not name.startswith("test"):
                    check(codes[0].position.top_left.y > im.height*.65, "Barcode shifted")
                else:
                    def ink(x, y):
                        return min(im.getpixel((round(x*dpi/25.4),round((height-y)*dpi/25.4)))) < 215
                    # Tick centres on both 50 and 100 mm test lines.
                    for x, y in [(15,102),(65,102),(89,22),(89,122)]:
                        check(any(ink(x+dx/10,y+dy/10) for dx in [-1,0,1] for dy in [-1,0,1]), "Calibration tick")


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
        elif path.startswith(("/fit/", "/shots/", "/batch/", "/labels/")):
            csp = "default-src 'none'; script-src 'self'; connect-src 'none'"
        if path == "/labels/app.js" and not self.server.preview:
            suite = Path(__file__).with_suffix(".browser.js").read_text(encoding="utf-8")
            marker = data.split(b'./assistant.js?v=')[1].split(b'"')[0].decode()
            suite = (suite
                     .replace("BUILD_ID", marker)
                     .replace("TOKEN_HERE", self.server.token)
                     .replace("SCAN_HERE", base64.b64encode(scan()).decode())
                     .replace("ROTATED_HERE", base64.b64encode(rotated()).decode()))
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
