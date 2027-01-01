"""Run node build.mjs, then python tests/shots.py and open the printed URL.
Requires Pillow. Use --preview for manual testing with the real CSP.
The automated route is loopback-only. Use synthetic images only.
"""
import argparse
import base64
import io
import mimetypes
import secrets
import struct
import time
import traceback
import zipfile
import zlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from PIL import Image, PngImagePlugin

PUBLIC = Path(__file__).resolve().parents[1] / "public"
SLUG = "/redact-screenshots"
EXPECTED = {"demo_zip", "transparent_png", "exif_crop_zip", "mixed_skip_zip"}
HEADERS = (PUBLIC / "_headers").read_text(encoding="utf-8")
CSP = HEADERS.split("\n" + SLUG + "\n  Content-Security-Policy: ")[1].splitlines()[0]
ALLOWED_CHUNKS = {b"IHDR", b"PLTE", b"tRNS", b"IDAT", b"IEND"}


def check(test, why):
    if not test:
        raise AssertionError(why)


def png_chunk(ctype, data):
    return struct.pack(">I", len(data)) + ctype + data + struct.pack(">I", zlib.crc32(ctype + data) & 0xffffffff)


def make_transparent_fixture():
    """240x160 RGBA PNG with hidden red RGB under alpha=0, visible green region,
    visible red secret box, plus tEXt, iTXt, tIME and eXIf chunks."""
    im = Image.new("RGBA", (240, 160), (255, 0, 0, 0))  # hidden RGB behind alpha=0!
    px = im.load()
    for y in range(30, 90):
        for x in range(30, 150):
            px[x, y] = (220, 20, 20, 255)  # opaque secret
    for y in range(110, 145):
        for x in range(30, 110):
            px[x, y] = (10, 180, 70, 255)  # preserved visible green
    meta = PngImagePlugin.PngInfo()
    meta.add_text("Author", "SECRET-PNG-AUTHOR")
    meta.add_itxt("Comment", "SECRET-ITXT-COMMENT")
    buf = io.BytesIO()
    im.save(buf, format="PNG", pnginfo=meta)
    raw = buf.getvalue()
    # Inject synthetic tIME + eXIf chunk before IEND
    iend = raw.rfind(b"IEND") - 4
    extra = png_chunk(b"tIME", struct.pack(">HBBBBB", 2026, 5, 1, 12, 0, 0)) + png_chunk(b"eXIf", b"SECRET-EXIF-DATA")
    return raw[:iend] + extra + raw[iend:]


def filtered_png():
    """Five filter types, split IDAT, and a black opaque center column."""
    data = bytearray()
    prev = bytes(12)
    for mode in range(5):
        row = bytes([20 + mode, 11, 92, 255, 0, 0, 0, 255, 0, 0, 0, 0])
        data.append(mode)
        for i, val in enumerate(row):
            left = row[i-4] if i >= 4 else 0
            up = prev[i]
            corner = prev[i-4] if i >= 4 else 0
            paeth = min((left, up, corner), key=lambda n: abs(left + up - corner - n))
            prediction = [0, left, up, (left + up)//2, paeth][mode]
            data.append((val - prediction) % 256)
        prev = row
    header = struct.pack(">IIBBBBB", 3, 5, 8, 6, 0, 0, 0)
    compressed = zlib.compress(data)
    return (b"\x89PNG\r\n\x1a\n" + png_chunk(b"IHDR", header) + png_chunk(b"IDAT", compressed[:7])
            + png_chunk(b"IDAT", compressed[7:]) + png_chunk(b"IEND", b""))


def make_exif_jpeg_fixture():
    """400x240 raw JPEG with EXIF Orientation=6 (90 deg CW -> upright 240x400)
    and EXIF text strings. Top-left after 90CW is raw bottom-left."""
    im = Image.new("RGB", (400, 240), (255, 255, 255))
    px = im.load()
    # Paint raw top-left (becomes upright top-right) red, raw bottom-right (becomes upright bottom-left) blue
    for y in range(0, 120):
        for x in range(0, 200):
            px[x, y] = (220, 30, 30)
    for y in range(120, 240):
        for x in range(200, 400):
            px[x, y] = (30, 80, 220)
    exif = Image.Exif()
    exif[274] = 6  # Orientation: Rotate 90 CW -> 240w x 400h
    exif[271] = "SECRET-CAMERA-MAKE"
    exif[272] = "SECRET-MODEL-GPS"
    buf = io.BytesIO()
    im.save(buf, format="JPEG", quality=92, exif=exif.tobytes())
    return buf.getvalue()


def make_apng_fixture():
    """Minimal PNG containing an acTL chunk (animated PNG signature)."""
    im = Image.new("RGB", (32, 32), (100, 150, 200))
    buf = io.BytesIO()
    im.save(buf, format="PNG")
    raw = buf.getvalue()
    idat = raw.find(b"IDAT") - 4
    actl = png_chunk(b"acTL", struct.pack(">II", 2, 0))
    return raw[:idat] + actl + raw[idat:]


def inspect_png_chunks(raw, label):
    check(raw[:8] == b"\x89PNG\r\n\x1a\n", f"{label}: invalid PNG signature")
    off = 8
    chunks = []
    while off + 12 <= len(raw):
        length = struct.unpack(">I", raw[off:off+4])[0]
        ctype = raw[off+4:off+8]
        end = off + 12 + length
        check(end <= len(raw) and zlib.crc32(raw[off+4:end-4]) == int.from_bytes(raw[end-4:end], "big"),
              f"{label}: broken chunk or checksum")
        chunks.append(ctype)
        off += 12 + length
        if ctype == b"IEND":
            break
    check(off == len(raw) and chunks and chunks[0] == b"IHDR" and chunks[-1] == b"IEND" and
          len(chunks) >= 3 and set(chunks[1:-1]) == {b"IDAT"}, f"{label}: malformed PNG or extra data")
    bad = [c for c in chunks if c not in ALLOWED_CHUNKS]
    check(not bad, f"{label}: ancillary metadata chunks retained: {bad}")
    check(b"SECRET" not in raw, f"{label}: SECRET string retained in raw PNG bytes")


def assert_rgba_black(im, box, label):
    x, y, w, h = box
    crop = im.crop((x, y, x + w, y + h))
    extrema = crop.getextrema()
    check(extrema == ((0, 0), (0, 0), (0, 0), (255, 255)), f"{label}: non-black or transparent pixel in {box}: {extrema}")


def verify(name, raw):
    if name == "transparent_png":
        inspect_png_chunks(raw, name)
        im = Image.open(io.BytesIO(raw)).convert("RGBA")
        check(im.size == (240, 160), f"transparent_png wrong size {im.size}")
        assert_rgba_black(im, (30, 30, 120, 60), name)
        assert_rgba_black(im, (0, 0, 4, 4), name + " top-left corner")
        assert_rgba_black(im, (236, 156, 4, 4), name + " bottom-right corner")
        # Verify preserved visible green
        r, g, b, a = im.getpixel((60, 125))
        check(a == 255 and g > 150 and r < 40, f"visible green lost: {(r, g, b, a)}")
        # Verify EVERY transparent pixel (a == 0) has zeroed RGB (no hidden RGB!)
        for r, g, b, a in im.get_flattened_data() if hasattr(im, "get_flattened_data") else im.getdata():
            if a == 0:
                check(r == 0 and g == 0 and b == 0, f"hidden RGB survived under alpha=0: {(r, g, b, a)}")
        return

    # ZIP-based exports
    with zipfile.ZipFile(io.BytesIO(raw), "r") as zf:
        check(zf.testzip() is None, f"{name}: corrupt zip CRC")
        infos = zf.infolist()
        names = [info.filename for info in infos]
        for info in infos:
            check("/" not in info.filename and "\\" not in info.filename and ".." not in info.filename,
                  f"{name}: path in zip entry {info.filename}")
            check(info.date_time == (1980, 1, 1, 0, 0, 0), f"{name}: non-neutral timestamp {info.date_time}")
            check("SECRET" not in info.filename.upper(), f"{name}: leaked filename {info.filename}")

        if name == "demo_zip":
            check(names == [f"redacted-0{i}.png" for i in range(1, 6)], f"demo_zip wrong names {names}")
            for i, fname in enumerate(names, 1):
                data = zf.read(fname)
                inspect_png_chunks(data, f"demo {fname}")
                im = Image.open(io.BytesIO(data)).convert("RGBA")
                expected_size = (1440, 810) if i == 5 else (1280, 720)
                check(im.size == expected_size, f"demo {fname} size {im.size}")
                if i == 3:
                    assert_rgba_black(im, (10, 60, 360, 645), f"demo {fname} widened mask")
                elif i == 5:
                    assert_rgba_black(im, (10, 60, 300, 730), f"demo {fname} S5 mask")
                else:
                    assert_rgba_black(im, (10, 60, 256, 645), f"demo {fname} sidebar mask")
                # Main ticket pane still visible (contains dark text on white)
                pane = im.crop((440, 100, expected_size[0] - 60, 420)).convert("L")
                lo, hi = pane.getextrema()
                check(lo < 80 and hi > 240, f"demo {fname} main ticket pane lost")

        elif name == "exif_crop_zip":
            check(names == ["redacted-01.png", "redacted-02.png"], f"exif_crop_zip names {names}")
            for fname in names:
                data = zf.read(fname)
                inspect_png_chunks(data, f"exif {fname}")
                im = Image.open(io.BytesIO(data)).convert("RGBA")
                check(im.size == (180, 280), f"exif {fname} cropped size {im.size}")
                # Original mask [20,20,120,80] cropped by [15,15,180,280] -> [5,5,120,80]
                assert_rgba_black(im, (5, 5, 120, 80), f"exif {fname} resolved mask")
                # Upright rotated top-right (inside crop x=150, y=50) should be red from raw top-left!
                r, g, b, a = im.getpixel((150, 50))
                check(a == 255 and r > 180 and g < 60 and b < 60, f"exif {fname} orientation color wrong: {(r,g,b,a)}")
                # Upright rotated bottom-left (inside crop x=40, y=220) should be blue from raw bottom-right!
                r2, g2, b2, a2 = im.getpixel((40, 220))
                check(a2 == 255 and b2 > 180 and r2 < 60, f"exif {fname} bottom-left color wrong: {(r2,g2,b2,a2)}")

        elif name == "mixed_skip_zip":
            check(names == ["redacted-01.png", "redacted-02.png"], f"mixed_skip_zip names {names}")
            d1, d2 = zf.read("redacted-01.png"), zf.read("redacted-02.png")
            inspect_png_chunks(d1, "mixed hi-dpi")
            inspect_png_chunks(d2, "mixed small")
            im1 = Image.open(io.BytesIO(d1)).convert("RGBA")
            im2 = Image.open(io.BytesIO(d2)).convert("RGBA")
            check(im1.size == (2800, 1800) and im2.size == (800, 600), f"mixed sizes {im1.size} {im2.size}")
            assert_rgba_black(im1, (100, 100, 500, 300), "hi-dpi mask")
            r, g, b, a = im1.getpixel((1800, 1100))
            check(a == 255 and g > 120 and r < 40, f"hi-dpi green lost {(r,g,b,a)}")
            r2, g2, b2, a2 = im2.getpixel((100, 80))
            check(a2 == 255 and b2 > 60, f"unmarked small image lost {(r2,g2,b2,a2)}")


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
        elif path.startswith(("/fit/", "/shots/")):
            csp = "default-src 'none'; script-src 'self'; connect-src 'none'"
        if path == "/shots/app.js" and not self.server.preview:
            suite = Path(__file__).with_suffix(".browser.js").read_text(encoding="utf-8")
            marker = data.split(b'./assistant.js?v=')[1].split(b'"')[0].decode()
            suite = (suite
                     .replace("BUILD_ID", marker)
                     .replace("TOKEN_HERE", self.server.token)
                     .replace("TRANSPARENT_PNG_HERE", base64.b64encode(make_transparent_fixture()).decode())
                     .replace("FILTER_PNG_HERE", base64.b64encode(filtered_png()).decode())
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
                    suffix = ".zip" if name.endswith("_zip") else ".png"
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
            print(f"PASS {len(EXPECTED)} independent PNG/ZIP inspections (10 PNGs + 3 ZIPs) and all browser assertions")
