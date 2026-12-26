"""Builds the website into docs/.

    .venv\\Scripts\\python build.py            build
    .venv\\Scripts\\python build.py --serve    build, then preview at http://localhost:8000

Everything personal (text and photos) is encrypted with the password from
private/wedding.toml, so docs/ is safe to put in a public repository.
"""
import base64, datetime, functools, hashlib, http.server, io, json, os, re, shutil, sys, tomllib
from pathlib import Path

import pillow_heif
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent
SRC, OUT, PRIVATE = ROOT / "src", ROOT / "docs", ROOT / "private"
ITERATIONS = 600_000
PHOTO_SIZE = 1400
pillow_heif.register_heif_opener()


def fail(message):
    sys.exit(f"Not built: {message}")


def load_config():
    try:
        return tomllib.loads((PRIVATE / "wedding.toml").read_text(encoding="utf-8-sig"))
    except FileNotFoundError:
        fail("private/wedding.toml is missing.")
    except tomllib.TOMLDecodeError as e:
        fail(f"there's a typo in private/wedding.toml: {e}")


def get_salt():
    """Kept between builds so returning guests stay unlocked."""
    f = PRIVATE / "salt"
    if not f.exists():
        f.write_bytes(os.urandom(16))
    return f.read_bytes()


def encrypt(key, data):
    nonce = os.urandom(12)
    return nonce + AESGCM(key).encrypt(nonce, data, None)


def shrink(path, limit=PHOTO_SIZE):
    """Resize and re-save a photo. Location and camera data are left behind."""
    with Image.open(path) as im:
        im = ImageOps.exif_transpose(im).convert("RGB")
        im.thumbnail((limit, limit), Image.Resampling.LANCZOS)
        clean = Image.new("RGB", im.size)
        clean.paste(im)
        buf = io.BytesIO()
        clean.save(buf, "WEBP", quality=80)
        return buf.getvalue(), im.size


def check_no_leaks(cfg):
    """Stop if a name or place turns up in a file that will be public."""
    text = " ".join([cfg["couple"]["first"], cfg["couple"]["second"], cfg["couple"]["site_name"]]
                    + [p["name"] for p in cfg.get("places", [])])
    common = {"the", "great", "church", "catholic", "vineyards", "vineyard", "and"}
    words = {w.lower() for w in re.findall(r"\w{4,}", text)} - common
    files = [p for d in (OUT, SRC, ROOT / "tools") for p in d.rglob("*")
             if p.suffix in {".html", ".js", ".css", ".json", ".py", ".svg"}]
    files += [p for p in (ROOT / "README.md", ROOT / "build.py") if p.exists()]
    for p in files:
        body = p.read_text(encoding="utf8").lower()
        for w in words:
            if re.search(rf"\b{re.escape(w)}\b", body):
                fail(f'the word "{w}" appears in {p.relative_to(ROOT)}, which is public.')


def build():
    cfg = load_config()
    password = " ".join(str(cfg.pop("password", "")).lower().split())
    if len(password) < 8:
        fail("the password needs at least 8 characters.")
    salt = get_salt()
    key = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, ITERATIONS, 32)

    photos = cfg.get("photos", [])
    missing = [p["file"] for p in photos if not (ROOT / "photos" / p["file"]).is_file()]
    if missing:
        fail("these aren't in the photos folder: " + ", ".join(missing))

    font = cfg.pop("heading_font", "")
    if font:
        if not (ROOT / font).is_file():
            fail(f"can't find the font {font}")
        cfg["font_data"] = base64.b64encode((ROOT / font).read_bytes()).decode()

    shutil.copytree(SRC, OUT, dirs_exist_ok=True)
    (OUT / ".nojekyll").touch()
    data = OUT / "data"
    data.mkdir(exist_ok=True)
    for old in data.glob("photo-*.bin"):
        old.unlink()

    for i, p in enumerate(photos, 1):
        image, (p["w"], p["h"]) = shrink(ROOT / "photos" / p.pop("file"))
        p["src"] = f"data/photo-{i:02}.bin"
        (OUT / p["src"]).write_bytes(encrypt(key, image))

    hero = cfg.get("hero", {})
    if hero.get("image"):
        path = ROOT / hero.pop("image")
        if not path.is_file():
            fail(f"can't find the picture {path.relative_to(ROOT)}")
        image, (hero["w"], hero["h"]) = shrink(path, 1800)
        hero["src"] = "data/hero.bin"
        (OUT / hero["src"]).write_bytes(encrypt(key, image))

    body = json.dumps(cfg, default=lambda v: v.isoformat() if isinstance(v, (datetime.date, datetime.time)) else str(v))
    (data / "site.json").write_text(json.dumps({
        "salt": base64.b64encode(salt).decode(),
        "iterations": ITERATIONS,
        "body": base64.b64encode(encrypt(key, body.encode())).decode(),
    }))
    check_no_leaks(cfg)
    size = sum(f.stat().st_size for f in OUT.rglob("*") if f.is_file()) / 1e6
    print(f"Built docs/ with {len(photos)} photos ({size:.1f} MB).")
    for label, value in (("RSVP form", cfg["rsvp"]["form_url"]), ("registry link", cfg["registry"]["url"]), ("hotel", cfg.get("hotels"))):
        if not value:
            print(f"  Still to add: {label}")


if __name__ == "__main__":
    build()
    if "--serve" in sys.argv:
        handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=OUT)
        print("Preview: http://localhost:8000  (Ctrl+C to stop)")
        http.server.ThreadingHTTPServer.request_queue_size = 64
        http.server.ThreadingHTTPServer(("127.0.0.1", 8000), handler).serve_forever()
