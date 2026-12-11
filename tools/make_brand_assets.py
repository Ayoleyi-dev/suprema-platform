"""Build Suprema's web logo files from the official 3D brand sign.

    python tools/make_brand_assets.py raw_brand/suprema-logo-3d.png

Writes to public/assets/img/:
    suprema-crest.png    circular ram medallion with a transparent surround (header, kiosk, favicon)
    suprema-crest.jpg    the same medallion as a square on the emerald wall (places that need a JPEG)
    suprema-logo-3d.png  the full logo, optimised for the web (About showcase, watermarks)
    suprema-logo-3d.jpg  the same logo as JPEG, about a quarter of the size (used on the page)

The medallion is found automatically (the first block of gold on the left, before the wordmark),
so any version of the logo at any size can be processed the same way. Needs Pillow.
"""
from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "assets" / "img"


def is_gold(p: tuple[int, int, int]) -> bool:
    r, g, b = p
    return r > 140 and g > 105 and b < 0.8 * r and r - b > 45


def find_medallion(im: Image.Image) -> tuple[int, int, int]:
    """Centre and radius of the gold-rimmed medallion: the first run of columns containing gold
    (the wordmark starts after a gap), then the gold rows within that run."""
    rgb = im.load()
    w, h = im.size
    step = max(1, h // 400)
    cols = [x for x in range(w) if any(is_gold(rgb[x, y]) for y in range(0, h, step))]
    if not cols:
        raise SystemExit("no gold medallion found in the image")
    gap = max(3, w // 300)
    left = right = cols[0]
    for x in cols[1:]:
        if x - right > gap:
            break
        right = x
    rows = [y for y in range(h) if any(is_gold(rgb[x, y]) for x in range(left, right + 1, max(1, (right - left) // 120)))]
    top, bottom = rows[0], rows[-1]
    r = max(right - left, bottom - top) // 2
    return (left + right) // 2, (top + bottom) // 2, r


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("source", type=Path, help="full-resolution brand sign photo")
    parser.add_argument("--crest-size", type=int, default=256, help="crest PNG size in px (default 256: sharp at 2x up to 128px)")
    parser.add_argument("--banner-width", type=int, default=1600, help="web banner width in px (default 1600)")
    args = parser.parse_args()

    im = Image.open(args.source).convert("RGB")
    cx, cy, r = find_medallion(im)
    print(f"medallion centre=({cx}, {cy}) radius={r}px in a {im.width}x{im.height} sign")

    # Square crop with a little breathing room around the rim.
    pad = round(r * 1.035)
    box = (cx - pad, cy - pad, cx + pad, cy + pad)
    square = im.crop(box)

    # Circular cut-out, drawn at 4x and scaled down for a smooth (anti-aliased) edge.
    size = args.crest_size
    big = size * 4
    mask = Image.new("L", (big, big), 0)
    inset = round(big * (1 - r / pad) / 2) - 2
    ImageDraw.Draw(mask).ellipse((inset, inset, big - inset, big - inset), fill=255)
    mask = mask.resize((size, size), Image.LANCZOS)
    crest = square.resize((size, size), Image.LANCZOS).filter(ImageFilter.UnsharpMask(radius=1.2, percent=60, threshold=2))
    png = crest.convert("RGBA")
    png.putalpha(mask)
    # A 256-colour palette keeps the transparent edge and cuts the file ~5x (it is the favicon too).
    png.quantize(256, method=Image.FASTOCTREE, dither=Image.FLOYDSTEINBERG).save(OUT / "suprema-crest.png", optimize=True)
    square.resize((512, 512), Image.LANCZOS).save(OUT / "suprema-crest.jpg", quality=88, optimize=True, progressive=True)

    # Flat artwork stays a PNG (crisp lettering); it is only ever scaled down, never up.
    banner = im if im.width <= args.banner_width else im.resize((args.banner_width, round(im.height * args.banner_width / im.width)), Image.LANCZOS)
    banner.save(OUT / "suprema-logo-3d.png", optimize=True)
    # Same logo as JPEG under the original file name, so pages cached before the switch to PNG still load it.
    banner.convert("RGB").save(OUT / "suprema-logo-3d.jpg", quality=90, optimize=True, progressive=True)
    for name in ("suprema-crest.png", "suprema-crest.jpg", "suprema-logo-3d.png", "suprema-logo-3d.jpg"):
        print(f"wrote {name}: {(OUT / name).stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
