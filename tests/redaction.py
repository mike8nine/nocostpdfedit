"""Run python tests/redaction.py and open the printed loopback URL in a browser.
Requires pypdf and Pillow. No test hooks or fixtures are served by production.
An optional --output directory retains synthetic exports for visual inspection.
"""
import argparse
import hashlib
import io
import mimetypes
import re
import secrets
import tempfile
import time
import traceback
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from PIL import Image, ImageChops, ImageStat
from pypdf import PdfReader

TESTS = Path(__file__).resolve().parent
PUBLIC = TESTS.parent / "public"
CASES = dict(baseline=2, black=2, mixed=3, blank=1, unmarked=1, shapes=1,
             turn0=1, turn90=1, turn180=1, turn270=1, scan=2, copies=3,
             save=6, download=6, extract=2)
CASES["linked-only"] = 1
EXPECTED = {name + ".pdf" for name in CASES} | {"page.png"}


def require(condition, reason):
    if not condition:
        raise AssertionError(reason)


def assert_black(image, bounds):
    image = image.convert("RGB")
    scale = image.width / 400
    box = tuple(round(v * scale) for v in bounds)
    extrema = image.crop(box).getextrema()
    require(max(pair[1] for pair in extrema) <= 16, f"unmasked pixels in {bounds}: {extrema}")


def inspect(name, raw):
    if name == "page.png":
        assert_black(Image.open(io.BytesIO(raw)), (28, 63, 261, 149))
        return
    case = name[:-4]
    doc = PdfReader(io.BytesIO(raw), strict=True)
    require(len(doc.pages) == CASES[case], "wrong page count")
    page = doc.pages[0]
    if case == "baseline":
        require("SECRET-ACCOUNT" in page.extract_text(), "test input lacks source text")
        return
    if case == "unmarked":
        require("SECRET-NEW-482" in page.extract_text() and len(page.images) == 1
                and len(page.get("/Annots", [])) == 1, "normal edits were flattened")
        return
    if case in {"black", "mixed", "save", "download", "extract", "copies"}:
        require("SEARCHABLE SIBLING" in doc.pages[2 if case == "copies" else 1].extract_text(),
                "unrelated text was lost")
    require(not doc.attachments and not doc.get_fields(), "attachments or fields remain")
    # Inspect unreferenced objects too. A copied link can reintroduce a whole
    # page even when it is absent from the output page tree.
    from pypdf.generic import IndirectObject, StreamObject
    ids = set(doc.xref.get(0, {})) | set(doc.xref_objStm)
    for num in ids - {0}:
        item = doc.get_object(IndirectObject(num, 0, doc))
        payload = item.get_data() if isinstance(item, StreamObject) else str(item).encode()
        for key in [b"SECRET-", b"PRIVATE-", b"CROPPED-"]:
            for token in (key, key.decode().encode("utf-16be")):
                require(token not in payload and token.hex().encode() not in payload.lower(),
                        f"retained {key!r} in object {num}")
    raster_pages = {0}
    if case == "mixed":
        raster_pages.add(2)
    if case in {"save", "download"}:
        raster_pages.update([2, 3, 4, 5])
    if case in {"copies", "scan"}:
        raster_pages.add(1)
    for i in raster_pages:
        p = doc.pages[i]
        require(not p.extract_text().strip() and len(p.images) == 1,
                f"page {i+1} contains text or unexpected images")
        require(not p["/Resources"].get("/Font"), "unexpected font on masked page")
        notes = [a.get_object().get("/Contents") for a in p.get("/Annots", [])]
        keep = (i == 0 and case in {"mixed", "save", "download", "extract"}) or case == "copies"
        require(notes == (["Public note"] if keep else []), f"unexpected notes {notes}")
    im = page.images[0].image.convert("RGB")
    if case == "linked-only":
        return
    require(im.size == (1200, 720), "wrong raster geometry")
    if case in {"shapes", "scan"}:
        assert_black(im, (48, 62, 260, 148))
        r, g, b = im.getpixel((60, 300))
        require(g > r + 60 and g > b + 40, "unmasked image portion lost")
    else:
        assert_black(im, (28, 63, 261, 149))
    if case.startswith("turn"):
        require(page.rotation == (90 + int(case[4:])) % 360 and page.user_unit == 2,
                "page rotation or user unit lost")
        require(ImageChops.subtract(im.getchannel("R"), im.getchannel("G")).getextrema()[1] < 45,
                "crop or UserUnit left red source pixels")
    if case in {"blank", "mixed"}:
        require(im.crop((60, 510, 750, 590)).convert("L").getextrema()[0] < 80,
                "visible added text missing")
    if case == "shapes":
        assert_black(im, (387, 226, 399, 239))
        for box in [(8, 15, 113, 52), (120, 15, 204, 52), (214, 13, 276, 52),
                    (12, 179, 132, 194), (149, 178, 207, 197), (228, 178, 291, 196), (320, 120, 358, 194)]:
            region = im.crop(tuple(v * 3 for v in box))
            require(max(ImageStat.Stat(region).stddev) > 10 or min(ImageStat.Stat(region).mean) < 225,
                    f"missing visible artwork {box}")


class Server(HTTPServer):
    complete = False
    passed = set()
    token = secrets.token_hex(16)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, body, kind="text/plain", status=200):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/editor/":
            path += "index.html"
        file = (PUBLIC / path.lstrip("/")).resolve()
        if not file.is_relative_to(PUBLIC) or not file.is_file():
            self.send_error(404)
            return
        data = file.read_bytes()
        if path == "/editor/index.html":
            data = re.sub(rb'<script [^>]*src="https://[^>]*></script>', b'', data)
        if path == "/editor/editor.js":
            suite = (TESTS / "redaction.browser.js").read_text(encoding="utf-8")
            data += b"\n" + suite.replace("RUN_TOKEN", self.server.token).encode()
        kind = "text/javascript" if file.suffix in (".mjs", ".js") else mimetypes.guess_type(path)[0]
        self.reply(data, kind or "application/octet-stream")

    def do_POST(self):
        size = int(self.headers.get("Content-Length", 0))
        name = self.path.removeprefix("/results/")
        if (self.headers.get("X-Test-Run") != self.server.token or
                name not in EXPECTED | {"done"} or not 0 <= size <= 10_000_000):
            self.send_error(403)
            return
        try:
            if name == "done":
                require(self.server.passed == EXPECTED, "Missing test exports")
                self.server.complete = True
            else:
                raw = self.rfile.read(size)
                (self.server.output / name).write_bytes(raw)
                inspect(name, raw)
                self.server.passed.add(name)
                print("PASS", name, flush=True)
            self.reply(b"OK")
        except Exception as exc:
            traceback.print_exc()
            self.reply(f"{name}: {exc}".encode(), status=422)


if __name__ == "__main__":
    version = hashlib.sha256((PUBLIC / "editor/editor.js").read_bytes()).hexdigest()[:16]
    pages = [PUBLIC / "editor/index.html", *PUBLIC.glob("*/editor/index.html")]
    for editor in pages:
        require(f'src="/editor/editor.js?v={version}"' in editor.read_text(encoding="utf-8"),
                f"Stale script reference in {editor}. Run node build.mjs before testing.")
    print(f"PASS editor version {version} in {len(pages)} languages")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as temp, Server(("127.0.0.1", 0), Handler) as server:
        server.output = args.output or Path(temp)
        server.output.mkdir(parents=True, exist_ok=True)
        print(f"Open http://127.0.0.1:{server.server_port}/editor/?tool=redact", flush=True)
        server.timeout = 1
        deadline = time.monotonic() + 300
        while not server.complete and time.monotonic() < deadline:
            server.handle_request()
        require(server.complete, "Browser checks did not finish in 5 minutes")
        print(f"PASS: {len(EXPECTED)} checked exports and all browser assertions")
