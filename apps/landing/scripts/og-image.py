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
FONTS = next((ROOT / "node_modules/.pnpm").glob("@fontsource+cormorant-garamond@*")) / "node_modules/@fontsource/cormorant-garamond/files"
INTER = next((ROOT / "node_modules/.pnpm").glob("@fontsource+inter@*")) / "node_modules/@fontsource/inter/files"
CJK_SERIF = "/usr/share/fonts/opentype/noto/NotoSerifCJK-Medium.ttc"
CJK_SANS = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"
SC = 2  # Simplified Chinese inside the Noto CJK collections

NIGHT, INK, GOLD, MOON, HAZE = (11, 11, 20), (28, 24, 56), (216, 180, 106), (237, 230, 214), (185, 180, 207)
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


def star(draw: ImageDraw.ImageDraw, cx: float, cy: float, r: float, fill=None, outline=None, width=2):
    pts = []
    for i in range(8):
        a = math.pi / 4 * i - math.pi / 2
        rr = r if i % 2 == 0 else r * 0.25
        pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
    draw.polygon(pts, fill=fill, outline=outline, width=width)


def card_back(w: int, h: int) -> Image.Image:
    card = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(card)
    d.rounded_rectangle((0, 0, w - 1, h - 1), radius=14, fill=INK + (255,), outline=GOLD, width=2)
    lattice = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ld = ImageDraw.Draw(lattice)
    for x in range(-h, w + h, 16):
        ld.line((x, 0, x + h, h), fill=GOLD + (44,), width=1)
        ld.line((x, h, x + h, 0), fill=GOLD + (44,), width=1)
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle((6, 6, w - 7, h - 7), radius=10, fill=255)
    card.paste(lattice, (0, 0), mask)
    d.rounded_rectangle((8, 8, w - 9, h - 9), radius=10, outline=GOLD + (90,), width=1)
    star(d, w / 2, h / 2, 26, outline=GOLD, width=2)
    return card


def make(lang: str):
    c = COPY[lang]
    img = Image.new("RGB", (W, H), NIGHT)
    # Night sky: a soft violet glow behind the card, then scattered stars (fixed seed, so the image never changes).
    glow = Image.new("RGB", (W, H), NIGHT)
    ImageDraw.Draw(glow).ellipse((620, 40, 1180, 600), fill=(42, 35, 80))
    img = Image.blend(img, glow.filter(ImageFilter.GaussianBlur(120)), 1)
    d = ImageDraw.Draw(img)
    rng = random.Random(7)
    for _ in range(140):
        x, y, a = rng.randrange(W), rng.randrange(H), rng.randrange(60, 200)
        d.point((x, y), fill=tuple(int(v * a / 255) for v in MOON))
    for r, dash in ((250, None), (330, 6)):
        box = (900 - r, 315 - r, 900 + r, 315 + r)
        if dash:
            for i in range(0, 360, dash * 2):
                d.arc(box, i, i + 2, fill=(80, 68, 52), width=1)
        else:
            d.ellipse(box, outline=(60, 52, 44), width=1)

    back = card_back(190, 316).rotate(-8, resample=Image.BICUBIC, expand=True)
    img.paste(back, (800, 150), back)

    d = ImageDraw.Draw(img)
    star(d, 92, 112, 15, outline=GOLD, width=2)
    d.text((118, 112), "Astro", font=woff2(FONTS / "cormorant-garamond-latin-600-normal.woff2", 40), fill=MOON, anchor="lm")
    if c["cjk"]:
        title = [ImageFont.truetype(CJK_SERIF, 76, index=SC)] * 2
        note = ImageFont.truetype(CJK_SANS, 26, index=SC)
        y, step = 230, 108
    else:
        title = [woff2(FONTS / "cormorant-garamond-latin-500-normal.woff2", 104), woff2(FONTS / "cormorant-garamond-latin-500-italic.woff2", 104)]
        note = ImageFont.truetype(CJK_SANS, 26, index=SC)  # covers 简体中文 as well as Latin
        y, step = 220, 104
    d.text((76, y), c["lines"][0], font=title[0], fill=MOON)
    d.text((76, y + step), c["lines"][1], font=title[1], fill=GOLD)
    d.text((80, 520), c["note"], font=note, fill=HAZE)
    d.text((80, 560), "astro.midnightpoetry.studio", font=woff2(INTER / "inter-latin-400-normal.woff2", 22), fill=(140, 136, 166))
    OUT.mkdir(parents=True, exist_ok=True)
    img.save(OUT / f"{lang}.png", optimize=True)


if __name__ == "__main__":
    for lang in COPY:
        make(lang)
    print(f"wrote {OUT}/en.png and {OUT}/zh.png")
