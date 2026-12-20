"""Makes the landing site's share images (1200 x 630): public/og/en.png and zh.png for the home page, and
<page>-<lang>.png for the tarot, oracle cards, guidance cards and Zi Wei Dou Shu pages.

Run once by hand when the design changes (not part of the build: the build only copies the PNGs). Needs Pillow,
fontTools and brotli (to read Astro's .woff2 fonts) and the Noto CJK fonts for the Chinese image:
    python3 apps/landing/scripts/og-image.py            (every image)
    python3 apps/landing/scripts/og-image.py oracle     (only the named pages' images)
"""
import sys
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

# (page, language) -> headline lines, note line, picture. Matches the pages' own headings in the portal's defaults.
COPY = {
    ("home", "en"): {"lines": ["A card for today.", "A chart for your life."], "note": "Tarot · guidance cards · Zi Wei Dou Shu · English and 简体中文", "pic": "home"},
    ("home", "zh"): {"lines": ["今天，抽一张牌。", "一生，排一张盘。"], "note": "塔罗 · 指引卡 · 紫微斗数 · 简体中文与 English", "pic": "home"},
    ("tarot", "en"): {"lines": ["Free daily tarot,", "a shuffle you can check."], "note": "One card a day · Three pairs · two decks · no ads", "pic": "tarot"},
    ("tarot", "zh"): {"lines": ["免费每日塔罗，", "洗牌可以核对。"], "note": "每天一张 · 三组对牌 · 两副牌 · 没有广告", "pic": "tarot"},
    ("oracle", "en"): {"lines": ["A free oracle card,", "every day."], "note": "52-card Astro Oracle · keep · release · embrace", "pic": "oracle"},
    ("oracle", "zh"): {"lines": ["免费神谕卡，", "每天一张。"], "note": "52 张 Astro 神谕卡 · 保留 · 放下 · 拥抱", "pic": "oracle"},
    ("guide", "en"): {"lines": ["A guidance card,", "beside your tarot."], "note": "52-card Astro Oracle · theme or advice", "pic": "guide"},
    ("guide", "zh"): {"lines": ["一张指引卡，", "陪在塔罗旁边。"], "note": "52 张 Astro 神谕牌 · 主题或建议", "pic": "guide"},
    ("ziwei", "en"): {"lines": ["Your Zi Wei chart,", "free and explained."], "note": "紫微斗数 · 12 palaces · true sun time", "pic": "ziwei"},
    ("ziwei", "zh"): {"lines": ["紫微斗数排盘，", "免费又讲得清楚。"], "note": "十二宫 · 真太阳时 · 中英文解读", "pic": "ziwei"},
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


def oracle_face(w: int, h: int, name: str) -> Image.Image:
    """An Astro Oracle face: night, gold border and trim (as OracleFace in packages/ui)."""
    card = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(card)
    d.rounded_rectangle((0, 0, w - 1, h - 1), radius=14, fill=INK + (255,), outline=GOLD, width=2)
    d.rounded_rectangle((7, 7, w - 8, h - 8), radius=9, outline=GOLD + (100,), width=1)
    cx, cy, r = w / 2, h * 0.45, w * 0.18
    d.ellipse((cx - r, cy - r, cx + r, cy + r), outline=GOLD, width=2)
    d.ellipse((cx - 6, cy - 6, cx + 6, cy + 6), fill=GOLD)
    d.text((cx, h - 30), name, font=woff2(GEIST_MONO / "geist-mono-latin-500-normal.woff2", 16), fill=GOLD, anchor="mm")
    return card


def chart(cell: int) -> Image.Image:
    """The sample Zi Wei chart: twelve palaces around a square, Life edged in gold."""
    size = cell * 4
    img = Image.new("RGBA", (size + 2, size + 2), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((0, 0, size, size), radius=14, fill=INK + (255,), outline=ACCENT + (120,), width=2)
    for r in range(4):
        for c in range(4):
            if 1 <= r <= 2 and 1 <= c <= 2:
                continue
            box = (c * cell, r * cell, (c + 1) * cell, (r + 1) * cell)
            d.rectangle(box, outline=ACCENT + (60,), width=1)
            if (r, c) == (0, 1):
                d.rectangle((box[0] + 3, box[1] + 3, box[2] - 3, box[3] - 3), outline=GOLD, width=3)
    d.text((size / 2, size / 2), "紫微", font=ImageFont.truetype(CJK_SANS, 34, index=SC), fill=HAZE, anchor="mm")
    return img


def fit(font_path, size: int, lines, width: int, cjk: bool):
    """The largest headline size up to `size` that keeps both lines within `width`."""
    while size > 40:
        f = ImageFont.truetype(font_path, size, index=SC) if cjk else woff2(font_path, size)
        if max(f.getlength(line) for line in lines) <= width:
            return f, size
        size -= 4
    return f, size


def make(page: str, lang: str):
    c = COPY[(page, lang)]
    cjk = lang == "zh"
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

    if c["pic"] == "ziwei":
        g = chart(78).rotate(-6, resample=Image.BICUBIC, expand=True)
        img.paste(g, (742, 150), g)
    elif c["pic"] == "oracle":
        # Oracle three: Keep, Release, Embrace, fanned.
        for name, angle, x, y in (("GRATITUDE", 10, 760, 190), ("BECOMING", -10, 960, 190), ("REST", 0, 852, 150)):
            o = oracle_face(150, 250, name).rotate(angle, resample=Image.BICUBIC, expand=True)
            img.paste(o, (x, y), o)
    elif c["pic"] == "guide":
        o = oracle_face(170, 284, "COURAGE").rotate(-8, resample=Image.BICUBIC, expand=True)
        b = card_back(150, 250).rotate(6, resample=Image.BICUBIC, expand=True)
        img.paste(b, (930, 210), b)
        img.paste(o, (790, 150), o)
    else:
        back = card_back(190, 316).rotate(-8, resample=Image.BICUBIC, expand=True)
        img.paste(back, (800, 150), back)
        if c["pic"] == "home":
            g = chart(36).rotate(8, resample=Image.BICUBIC, expand=True)
            img.paste(g, (1000, 380), g)

    d = ImageDraw.Draw(img)
    orbit_mark(d, 94, 112, 36)
    d.text((122, 112), "astro", font=woff2(GEIST / "geist-latin-600-normal.woff2", 36), fill=MOON, anchor="lm")
    font, size = fit(CJK_BOLD if cjk else GEIST / "geist-latin-600-normal.woff2", 76 if cjk else 92, c["lines"], 680, cjk)
    title = [font] * 2
    note = ImageFont.truetype(CJK_SANS, 26, index=SC)  # covers 简体中文 as well as Latin
    step = int(size * (1.42 if cjk else 1.09))
    y = 330 - step
    d.text((76, y), c["lines"][0], font=title[0], fill=MOON)
    d.text((76, y + step), c["lines"][1], font=title[1], fill=GOLD)
    d.text((80, 520), c["note"], font=note, fill=HAZE)
    d.text((80, 560), "astro.midnightpoetry.studio", font=woff2(GEIST_MONO / "geist-mono-latin-400-normal.woff2", 22), fill=MUTED)
    OUT.mkdir(parents=True, exist_ok=True)
    img.save(OUT / (f"{lang}.png" if page == "home" else f"{page}-{lang}.png"), optimize=True)


if __name__ == "__main__":
    only = set(sys.argv[1:])
    made = [(page, lang) for page, lang in COPY if not only or page in only]
    for page, lang in made:
        make(page, lang)
    print(f"wrote {len(made)} images to {OUT}")
