"""Makes the landing page's share images: public/og/en.png and public/og/zh.png (1200 x 630).

Run once by hand when the design changes (not part of the build: the build only copies the PNGs). Needs Pillow,
fontTools and brotli (to read Astro's .woff2 fonts) and the Noto CJK fonts for the Chinese image:
    python3 apps/landing/scripts/og-image.py
"""
import io
import math
import random
from pathlib import Path

from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "apps/landing/public/og"
GEIST = next((ROOT / "node_modules/.pnpm").glob("@fontsource+geist@*")) / "node_modules/@fontsource/geist/files"
GEIST_MONO = next((ROOT / "node_modules/.pnpm").glob("@fontsource+geist-mono@*")) / "node_modules/@fontsource/geist-mono/files"
CJK_BOLD = "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc"
CJK_SANS = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"
SC = 2  # Simplified Chinese inside the Noto CJK collections

# Orbit (5 Dec 2026): blue-black sky, Orbit blue, and gold for the cards.
NIGHT, INK, ACCENT, GOLD, MOON, HAZE, MUTED = (6, 8, 15), (11, 16, 32), (140, 178, 255), (233, 180, 76), (230, 236, 245), (169, 180, 200), (126, 139, 163)
W, H = 1200, 630

COPY = {
    "en": {"lines": ["Every day,", "one card turns."], "note": "Free daily tarot · no ads · English and 简体中文", "cjk": False},
    "zh": {"lines": ["每一天，", "翻开一张牌。"], "note": "免费每日塔罗 · 没有广告 · 简体中文与 English", "cjk": True},
}


def woff2(path: Path, size: int) -> ImageFont.FreeTypeFont:
    font = TTFont(str(path))
    font.flavor = None
    buf = io.BytesIO()
    font.save(buf)
    buf.seek(0)
    return ImageFont.truetype(buf, size)


def orbit_mark(draw: ImageDraw.ImageDraw, cx: float, cy: float, size: float, orbit=ACCENT, moon=True, width=2):
    """The Astro mark: a tilted orbit, a gold planet and a small moon (as AstroMark in packages/ui)."""
    u = size / 24
    pts = []
    for i in range(121):
        t = 2 * math.pi * i / 120
        x, y = 10.5 * u * math.cos(t), 4.6 * u * math.sin(t)
        a = math.radians(-24)
        pts.append((cx + x * math.cos(a) - y * math.sin(a), cy + x * math.sin(a) + y * math.cos(a)))
    draw.line(pts, fill=orbit, width=width, joint="curve")
    r = 3.6 * u
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=GOLD)
    if moon:
        mx, my, mr = cx + 8.6 * u, cy - 5.3 * u, 1.6 * u
        draw.ellipse((mx - mr, my - mr, mx + mr, my + mr), fill=MOON)


def card_back(w: int, h: int) -> Image.Image:
    card = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(card)
    d.rounded_rectangle((0, 0, w - 1, h - 1), radius=14, fill=INK + (255,), outline=GOLD, width=2)
    d.rounded_rectangle((9, 9, w - 10, h - 10), radius=9, outline=GOLD + (80,), width=1)
    cx, cy = w / 2, h / 2
    for r in (w * 0.3, w * 0.18):
        d.ellipse((cx - r, cy - r, cx + r, cy + r), outline=ACCENT + (115,), width=1)
    # The same drawing as the app's card back (packages/ui/src/card.css), in units of the card's width.
    pts = []
    for i in range(121):
        t = 2 * math.pi * i / 120
        x, y = 0.42 * w * math.cos(t), 0.14 * w * math.sin(t)
        a = math.radians(-20)
        pts.append((cx + x * math.cos(a) - y * math.sin(a), cy + x * math.sin(a) + y * math.cos(a)))
    d.line(pts, fill=ACCENT + (115,), width=1, joint="curve")
    r = 0.06 * w
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=GOLD)
    mx, my, mr = cx + 0.39 * w, cy - 0.105 * w, 0.022 * w
    d.ellipse((mx - mr, my - mr, mx + mr, my + mr), fill=MOON)
    return card


def make(lang: str):
    c = COPY[lang]
    img = Image.new("RGB", (W, H), NIGHT)
    # Night sky: a soft blue glow behind the card, a faint star-chart grid, then scattered stars (fixed seed, so the
    # image never changes).
    glow = Image.new("RGB", (W, H), NIGHT)
    ImageDraw.Draw(glow).ellipse((620, 40, 1180, 600), fill=(22, 32, 58))
    img = Image.blend(img, glow.filter(ImageFilter.GaussianBlur(120)), 1)
    d = ImageDraw.Draw(img)
    for gx in range(0, W, 48):
        d.line((gx, 0, gx, H), fill=(12, 16, 28))
    for gy in range(0, H, 48):
        d.line((0, gy, W, gy), fill=(12, 16, 28))
    rng = random.Random(7)
    for _ in range(140):
        x, y, a = rng.randrange(W), rng.randrange(H), rng.randrange(60, 200)
        d.point((x, y), fill=tuple(int(v * a / 255) for v in MOON))
    for r, dash in ((250, None), (330, 6)):
        box = (900 - r, 315 - r, 900 + r, 315 + r)
        if dash:
            for i in range(0, 360, dash * 2):
                d.arc(box, i, i + 2, fill=(40, 56, 92), width=1)
        else:
            d.ellipse(box, outline=(30, 42, 70), width=1)

    back = card_back(190, 316).rotate(-8, resample=Image.BICUBIC, expand=True)
    img.paste(back, (800, 150), back)

    d = ImageDraw.Draw(img)
    orbit_mark(d, 94, 112, 36)
    d.text((122, 112), "astro", font=woff2(GEIST / "geist-latin-600-normal.woff2", 36), fill=MOON, anchor="lm")
    if c["cjk"]:
        title = [ImageFont.truetype(CJK_BOLD, 76, index=SC)] * 2
        note = ImageFont.truetype(CJK_SANS, 26, index=SC)
        y, step = 230, 108
    else:
        title = [woff2(GEIST / "geist-latin-600-normal.woff2", 92)] * 2
        note = ImageFont.truetype(CJK_SANS, 26, index=SC)  # covers 简体中文 as well as Latin
        y, step = 214, 100
    d.text((76, y), c["lines"][0], font=title[0], fill=MOON)
    d.text((76, y + step), c["lines"][1], font=title[1], fill=GOLD)
    d.text((80, 520), c["note"], font=note, fill=HAZE)
    d.text((80, 560), "astro.midnightpoetry.studio", font=woff2(GEIST_MONO / "geist-mono-latin-400-normal.woff2", 22), fill=MUTED)
    OUT.mkdir(parents=True, exist_ok=True)
    img.save(OUT / f"{lang}.png", optimize=True)


if __name__ == "__main__":
    for lang in COPY:
        make(lang)
    print(f"wrote {OUT}/en.png and {OUT}/zh.png")
