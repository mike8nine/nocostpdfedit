"""Run node build.mjs, run python tests/privacy.py, then visit the printed
loopback URL. --preview serves only production JS, with production CSP.
Use --text for the standalone text suite. The default tests PDF handoff too.
Requires reportlab, pypdf, pypdfium2 and Pillow. No real documents.
"""
import argparse
import base64
import io
import json
import mimetypes
import secrets
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas
from pypdf import PdfReader, PdfWriter
from pypdf.generic import NameObject, DictionaryObject, ArrayObject, NumberObject
import pypdfium2 as pdfium
from PIL import Image, ImageChops, ImageDraw

PUBLIC = Path(__file__).resolve().parents[1] / "public"
SLUG = "/pdf-privacy-checker"
EXPECTED = {"demo", "page", "crop", "section", "rotated", "scan"}
HEADERS = (PUBLIC / "_headers").read_text(encoding="utf-8")
CSP = HEADERS.split("\n" + SLUG + "\n  Content-Security-Policy: ")[1].splitlines()[0]


def check(test, why):
    if not test:
        raise AssertionError(why)


def synthetic(scan=False):
    f = io.BytesIO()
    c = canvas.Canvas(f, pagesize=(500, 600))
    c.setAuthor("CONFIDENTIAL AUTHOR")
    if scan:
        im = Image.new("RGB", (500, 600), "white")
        ImageDraw.Draw(im).rectangle((150, 200, 350, 400), "green")
        c.drawImage(ImageReader(im), 0, 0, 500, 600)
    else:
        c.setFont("Helvetica", 17)
        c.drawString(116, 490, "COVERED-2099")
        c.rect(103, 484, 200, 26, stroke=0, fill=1)
        c.drawString(101, 390, "VISIBLE-1799")
        text = c.beginText(200, 140)
        text.setTextRenderMode(3)
        text.textLine("INVISIBLE-3355")
        c.drawText(text)
        c.setFillColorRGB(1,0,0)
        c.rect(55, 55, 22, 22, stroke=0, fill=1)
        c.setFillColorRGB(0,.5,0)
        c.rect(185, 218, 130, 164, stroke=0, fill=1)
    c.save()
    return f.getvalue()


def fixtures():
    src = synthetic()
    result = {"source": src, "scan": synthetic(True)}
    for mode in ["rotated","form","overlay","signed","layers","encrypted","limit","action"]:
        writer = PdfWriter()
        for i in range(4 if mode=="rotated" else 101 if mode=="limit" else 1):
            page = writer.add_page(PdfReader(io.BytesIO(src)).pages[0])
            if mode=="rotated":
                page.cropbox.lower_left = (50,50)
                page.cropbox.upper_right = (450,550)
                page.rotate(90*i)
        if mode=="encrypted":
            writer.encrypt("sample")
        if mode=="form":
            writer.root_object[NameObject("/AcroForm")] = DictionaryObject({NameObject("/Fields"): ArrayObject()})
        if mode=="overlay":
            writer.add_annotation(0, DictionaryObject({
                NameObject("/Type"): NameObject("/Annot"),
                NameObject("/Subtype"): NameObject("/Square"),
                NameObject("/Rect"): ArrayObject(NumberObject(x) for x in [80,370,300,422])
            }))
        if mode=="signed":
            writer.root_object[NameObject("/Perms")] = DictionaryObject()
        if mode=="layers":
            writer.root_object[NameObject("/OCProperties")] = DictionaryObject({
                NameObject("/OCGs"): ArrayObject(), NameObject("/D"): DictionaryObject()})
        if mode=="action":
            writer.root_object[NameObject("/OpenAction")] = DictionaryObject({
                NameObject("/S"): NameObject("/JavaScript"),
                NameObject("/JS"): NameObject("/Example")})
        writer.add_metadata({"/Author": "SECRET", "/Title": "<img src=/forbidden>"})
        out = io.BytesIO()
        writer.write(out)
        result[mode] = out.getvalue()
    return result


def check_no_red(img):
    red, green, _ = img.convert("RGB").split()
    check(ImageChops.subtract(red, green).getextrema()[1] < 180, "Crop bleed")


def verify(name, raw):
    if name == "section":
        img = Image.open(io.BytesIO(raw))
        check(img.format == "PNG" and not any(k in img.info for k in ("exif","Description","Title","Author")), "PNG metadata")
        check(abs(img.width-900)<=4 and abs(img.height-1080)<=4, "PNG crop dimensions")
        check(img.getpixel((450,540))[:3] in [(0,127,0),(0,128,0)], "PNG contents")
        check(max(img.getpixel((225,120))[:3]) == 0, "PNG mask")
        check(img.convert("RGB").getextrema()[0][0] == 0, "Missing black pixels")
        check_no_red(img)
        return
    reader = PdfReader(io.BytesIO(raw), strict=True)
    count = {"demo":3, "rotated":4}.get(name,1)
    check(len(reader.pages)==count and not reader.metadata and not reader.attachments,"Document leakage")
    check(set(reader.root_object)=={"/Type","/Pages"}, "Unexpected catalog")
    check(all(t not in raw for t in (b"SECRET", b"COVERED", b"example.invalid", b"INVISIBLE", b"Avery Example")), "Source data")
    with pdfium.PdfDocument(raw) as doc:
        for i,p in enumerate(reader.pages):
            check(not p.extract_text() and "/Annots" not in p, "Text or annotations")
            res = p["/Resources"]
            check(list(res)==["/XObject"] and list(res["/XObject"])==["/Sheet"], "Extra resources")
            obj = res["/XObject"]["/Sheet"]
            check(obj["/ColorSpace"]=="/DeviceRGB" and len(obj.get_data())==obj["/Width"]*obj["/Height"]*3,"Image bytes")
            width,height = doc.get_page_size(i)
            expected = (480,580) if name in ("demo","page") else (500,600)
            if name == "rotated":
                expected = (500,400) if i%2 else (400,500)
            if name == "crop":
                expected = (300,360)
            check(abs(width-expected[0])<1.6 and abs(height-expected[1])<1.6, "Page dimensions")
            im = doc[i].render(scale=1).to_pil().convert("RGB")
            def black(x,y):
                return max(im.getpixel((int(x*im.width),int(y*im.height))))<10
            if name=="demo" and not i:
                # The sample rectangle is 4% gray. New user masks are solid black.
                check(8 <= max(im.getpixel((192,151))) <= 12, "Original cover missing")
            if name=="page":
                check(black(.5,.5) and not black(.4,.26),"Selection or mask missing")
            if name=="rotated":
                check(black(.15,.16),"Rotated mark missing")
                check(black(*[(.41,.1),(.9,.41),(.59,.9),(.1,.59)][i]),"Rotation mismatch")
            if name=="crop":
                check(black(.25,.11),"Cropped mask missing")
                check_no_red(im)
            if name in ("scan","crop","rotated"):
                r,g,b=im.getpixel((im.width//2,im.height//2))
                check(r<5 and 115<=g<=140 and b<5,"Missing green content")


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
        if "\n/" + path.split("/")[-1] + "\n  Content-Security-Policy:" in HEADERS or path.split("/")[-1].startswith("anonymize-"):
            csp = CSP
            if not self.server.preview:
                csp = CSP.replace("connect-src 'none'", "connect-src 'self'")
                data = data.replace(b"connect-src 'none'", b"connect-src 'self'")
        elif path.startswith(("/fit/", "/shots/", "/batch/", "/privacy-check/", "/anonymizer/")):
            csp = "default-src 'none'; script-src 'self'; connect-src 'none'"
        if path == "/anonymizer/app.js" and self.server.text and not self.server.preview:
            marker = data.split(b'./assistant.js?v=')[1].split(b'"')[0].decode()
            hook = b'$("Enable").onchange='
            check(data.count(hook) == 1, "Missing test insertion point")
            data = data.replace(hook, b'capture(job);'+hook)
            suite = Path(__file__).with_name("text.browser.js").read_text(encoding="utf-8")
            data += b"\n"+suite.replace("BUILD_ID",marker).replace("TOKEN_HERE",self.server.token).encode()
        if path == "/privacy-check/app.js" and not self.server.preview and not self.server.text:
            suite = Path(__file__).with_suffix(".browser.js").read_text(encoding="utf-8")
            marker = data.split(b'./assistant.js?v=')[1].split(b'"')[0].decode()
            suite = (suite
                     .replace("BUILD_ID", marker)
                     .replace("TOKEN_HERE", self.server.token)
                     .replace("FIXTURES_HERE", json.dumps({k: base64.b64encode(v).decode() for k,v in fixtures().items()})))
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
                    suffix = ".png" if name == "section" else ".pdf"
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
    p.add_argument("--text", action="store_true")
    p.add_argument("--output", type=Path, help="Save verified synthetic exports for visual inspection")
    args = p.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        server.timeout = 0.5
        server.token = secrets.token_hex(16)
        server.preview = args.preview
        server.text = args.text
        server.expected = set() if args.text else EXPECTED
        server.output = args.output
        if args.output:
            args.output.mkdir(parents=True, exist_ok=True)
        server.offline = server.done = server.failed = False
        server.results, server.unexpected = set(), set()
        path = "/anonymize-text" if args.text else SLUG
        print(f"Open http://127.0.0.1:{server.server_port}{path}", flush=True)
        end = time.monotonic() + (900 if args.preview else 300)
        while time.monotonic() < end and not server.done and not server.failed:
            server.handle_request()
        if not args.preview:
            check(server.done and not server.failed, "Browser tests did not pass")
            print("PASS offline text and assistant tests" if args.text else
                  f"PASS {len(EXPECTED)} independent export inspections, handoff and all browser assertions")
