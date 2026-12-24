import { saveBlob } from "../save";
import { glyphFor } from "@astro/ui";
import { getCard, oracleCard } from "@astro/cards";
import { display, fitText, horizonOf, sans, SPACED, type ShareCard, type shareLayout, type ShareShape } from "./layout";

type Layout = ReturnType<typeof shareLayout>;
const ACCENT = "#C3D7FF";
const GOLD = "#E9B44C";
const MOON = "#F4F7FF";
const NIGHT = "#030305";
// Cards keep the colours and lettering they have in the app (packages/ui, card.css).
const PAPER = "#E6ECF5";
const PRINT = "#06080F";
const GOLD_DEEP = "#7A5710";
const CARD_FONT = `Geist, "PingFang SC", "Hiragino Sans GB", "Noto Sans SC", "Microsoft YaHei", system-ui, sans-serif`;

/** A drawing as a picture: only fixed line art from packages/ui goes in, never anyone's words. */
function picture(body: string, box: readonly [number, number]): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("no_drawing"));
    img.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${box[0] * 8}" height="${box[1] * 8}" viewBox="0 0 ${box[0]} ${box[1]}">${body}</svg>`)}`;
  });
}
type Art = { img: HTMLImageElement; /** Its width and height, as shares of the card's width. */ w: number; h: number; sign?: HTMLImageElement };

/** The card's own drawing. Marseille and oracle art are files of their own, fetched only when a card needs them. */
async function artOf(card: ShareCard): Promise<Art | null> {
  if (!card.id) return null;
  if (card.deck === "oracle") {
    const { oracleArt, SET_SIGNS } = await import("@astro/ui/oracle");
    const art = oracleArt[card.id];
    if (!art) return null;
    const line = `fill="none" stroke="${GOLD}" stroke-linecap="round" stroke-linejoin="round"`;
    const [img, sign] = await Promise.all([
      picture(`<path d="${art.d}" ${line} stroke-width="1.4"/><circle cx="${art.planet[0]}" cy="${art.planet[1]}" r="2.8" fill="${GOLD}"/>`, [64, 64]),
      picture(`<path d="${SET_SIGNS[oracleCard(card.id).set]}" ${line} stroke-width="1"/>`, [12, 12])
    ]);
    return { img, w: 0.578, h: 0.578, sign };
  }
  if (card.deck === "marseille") {
    const { marseilleArt } = await import("@astro/ui/marseille");
    const art = marseilleArt[card.id];
    if (art) return { img: await picture(art, [160, 200]), w: 0.5, h: 0.625 };
  }
  const c = getCard(card.id);
  return { img: await picture(`<path d="${glyphFor(c.id, c.suit)}" fill="none" stroke="${PRINT}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`, [64, 60]), w: 0.5, h: 0.5 };
}

/** A card as the app shows it (CardFace, OracleFace), at any size: number, drawing and name. Reversed is upside down. */
function drawCard(ctx: CanvasRenderingContext2D, it: { x: number; y: number; w: number; h: number; card: ShareCard }, art: Art | null) {
  const { x, y, w, h, card } = it;
  const dark = card.deck === "oracle";
  const u = w / 128; // the app's middle size is 128 px wide
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
  ctx.shadowBlur = 26 * u;
  ctx.shadowOffsetY = 10 * u;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12 * u);
  ctx.fillStyle = dark ? "#0B1020" : PAPER;
  ctx.fill();
  ctx.restore();
  ctx.save();
  if (card.reversed) {
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate(Math.PI);
    ctx.translate(-(x + w / 2), -(y + h / 2));
  }
  ctx.lineWidth = 1.2 * u;
  ctx.strokeStyle = GOLD;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12 * u);
  ctx.stroke();
  ctx.lineWidth = u;
  ctx.strokeStyle = dark ? "rgba(233, 180, 76, 0.4)" : "rgba(233, 180, 76, 0.55)";
  ctx.beginPath();
  ctx.roundRect(x + 6 * u, y + 6 * u, w - 12 * u, h - 12 * u, 7 * u);
  ctx.stroke();

  const mid = x + w / 2;
  ctx.textAlign = "center";
  const write = (text: string, size: number, weight: number, room: number, color: string, bottom: number) => {
    const font = `${weight} ${size}px ${CARD_FONT}`;
    ctx.font = font;
    ctx.fillStyle = color;
    const lines = fitText(text, room, 3, font, (t) => ctx.measureText(t).width);
    lines.forEach((l, i) => ctx.fillText(l, mid, bottom - (lines.length - 1 - i) * size * 1.2));
    return bottom - (lines.length - 1) * size * 1.2 - size;
  };
  // From the bottom up: Astro's name under a Marseille title, then the name.
  let low = y + h - 18 * u;
  if (card.sub) {
    ctx.globalAlpha = 0.7;
    low = write(card.sub, 11 * u, 400, w - 22 * u, PRINT, low) - 5 * u;
    ctx.globalAlpha = 1;
  }
  const nameTop = dark ? write(card.name.toUpperCase(), 11.5 * u, 500, w - 24 * u, PAPER, low) : write(card.name, 18 * u, 600, w - 20 * u, PRINT, low);
  let numeralEnd = y + 16 * u;
  if (art?.sign) {
    ctx.drawImage(art.sign, mid - 7 * u, y + 17 * u, 14 * u, 14 * u);
    numeralEnd = y + 31 * u;
  } else if (card.numeral) {
    ctx.font = `400 ${16 * u}px "Geist Mono", ui-monospace, monospace`;
    ctx.fillStyle = GOLD_DEEP;
    ctx.fillText(card.numeral, mid, y + 32 * u);
    numeralEnd = y + 34 * u;
  }
  if (!card.id) {
    // Typed from the person's own deck: a small planet, never someone else's artwork.
    const at = (numeralEnd + nameTop) / 2;
    ctx.beginPath();
    ctx.ellipse(mid, at, 26 * u, 11 * u, (-24 * Math.PI) / 180, 0, Math.PI * 2);
    ctx.lineWidth = 1.4 * u;
    ctx.strokeStyle = GOLD;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(mid, at, 8 * u, 0, Math.PI * 2);
    ctx.fillStyle = GOLD;
    ctx.fill();
  }
  if (art) ctx.drawImage(art.img, mid - (art.w * w) / 2, (numeralEnd + nameTop) / 2 - (art.h * w) / 2, art.w * w, art.h * w);
  ctx.restore();
}

const PHONE = 390; // the world is sized for a phone, then drawn as finely as the picture
/** The app's own world on its low horizon, with light pouring from a single card; a plain one without a graphics chip. */
async function world(ctx: CanvasRenderingContext2D, layout: Layout, shape: ShareShape) {
  const k = layout.width / PHONE;
  const top = horizonOf(shape) / k;
  const radius = 329;
  const cards = layout.items.filter((i) => i.kind === "card");
  const one = cards.length === 1 ? cards[0]! : null;
  const canvas = document.createElement("canvas");
  const { createPaint } = await import("../../../web/src/world/paint");
  const paint = createPaint(canvas);
  if (paint) {
    paint({
      width: PHONE, height: layout.height / k, sharp: k, time: 20, spin: 0, warm: 0.32, dial: 0,
      place: { x: PHONE / 2, top, radius, rise: 0, whole: 0 },
      light: one ? { x: (one.x + one.w / 2) / k, y: (one.y + one.h / 2) / k, w: one.w / k / 2, h: one.h / k / 2, strength: 0.95 } : null
    });
    ctx.drawImage(canvas, 0, 0, layout.width, layout.height);
    canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext(); // phones allow only a few at a time
  } else {
    const [x, y, r] = [layout.width / 2, horizonOf(shape) + radius * k, radius * k];
    ctx.save();
    ctx.shadowColor = "rgba(226, 190, 214, 0.5)";
    ctx.shadowBlur = 90;
    const body = ctx.createLinearGradient(0, horizonOf(shape), 0, horizonOf(shape) + 300);
    body.addColorStop(0, "#3A2C36");
    body.addColorStop(0.4, "#15111A");
    body.addColorStop(1, "#06060B");
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = body;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(255, 232, 226, 0.85)";
    ctx.stroke();
    ctx.restore();
  }
  // Dark behind the footer's words, as the menu has.
  const from = horizonOf(shape) + 16;
  const shade = ctx.createLinearGradient(0, from, 0, from + 90);
  shade.addColorStop(0, "rgba(3, 3, 5, 0)");
  shade.addColorStop(1, "rgba(3, 3, 5, 0.74)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, from, layout.width, layout.height - from);
}

/** A cell of the Zi Wei square: dim outline, or (this month's palace) gold, filled and glowing. */
function cell(ctx: CanvasRenderingContext2D, it: { x: number; y: number; w: number; h: number; lit: boolean }) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(it.x, it.y, it.w, it.h, it.w * 0.12);
  if (it.lit) {
    ctx.shadowColor = "rgba(233, 180, 76, 0.4)";
    ctx.shadowBlur = it.w * 0.35;
    ctx.fillStyle = "#111A2E";
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = Math.max(2, it.w / 50);
    ctx.strokeStyle = GOLD;
  } else {
    ctx.fillStyle = "rgba(11, 16, 32, 0.6)";
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, it.w / 90);
    ctx.strokeStyle = "#1E2A47";
  }
  ctx.stroke();
  ctx.restore();
}

/** A pill with the 禄 (filled blue) or 忌 (dashed gold) mark, then its text. */
function chip(ctx: CanvasRenderingContext2D, it: { x: number; y: number; w: number; h: number; mark: "lu" | "ji"; text: string; font: string }) {
  const lu = it.mark === "lu";
  const size = it.h / 2;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(it.x, it.y, it.w, it.h, it.h / 2);
  ctx.lineWidth = 2;
  ctx.strokeStyle = lu ? "rgba(140, 178, 255, 0.4)" : "rgba(233, 180, 76, 0.45)";
  ctx.stroke();
  const box = size * 1.1;
  const bx = it.x + size * 0.8;
  const by = it.y + (it.h - box) / 2;
  ctx.beginPath();
  ctx.roundRect(bx, by, box, box, box * 0.2);
  if (lu) {
    ctx.fillStyle = ACCENT;
    ctx.fill();
  } else {
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = GOLD;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.font = display(Math.round(box * 0.72), 600);
  ctx.fillStyle = lu ? NIGHT : GOLD;
  ctx.textAlign = "center";
  ctx.fillText(lu ? "禄" : "忌", bx + box / 2, by + box * 0.78);
  ctx.font = it.font;
  ctx.fillStyle = MOON;
  ctx.textAlign = "left";
  ctx.fillText(it.text, bx + box + size * 0.5, it.y + it.h / 2 + size * 0.36);
  ctx.restore();
}

/** Draws the layout on a canvas and returns a PNG. Made entirely in the browser: nothing is uploaded. */
export async function renderShare(layout: Layout): Promise<Blob> {
  // Wait for the app's own fonts (self-hosted), or the canvas falls back to system fonts.
  await Promise.all([display(40, 300), sans(30, 400), sans(30, 500), sans(30, 600), "400 20px Geist", "500 20px Geist", "600 20px Geist", '400 20px "Geist Mono"'].map((f) => document.fonts.load(f).catch(() => [])));
  const art = await Promise.all(layout.items.map((it) => (it.kind === "card" ? artOf(it.card) : null)));
  const canvas = document.createElement("canvas");
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no_canvas");

  const shape: ShareShape = layout.height > layout.width ? "story" : "square";
  ctx.fillStyle = NIGHT;
  ctx.fillRect(0, 0, layout.width, layout.height);
  const cx = layout.width / 2;
  const cy = layout.height * 0.36;
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, layout.height * 0.55);
  glow.addColorStop(0, "#0C1430");
  glow.addColorStop(1, NIGHT);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, layout.width, layout.height);
  // The same few stars every time.
  for (let i = 1; i <= 90; i++) {
    const r = (n: number) => Math.abs(Math.sin(i * 63.1 + n * 21.7) * 43758.5) % 1;
    ctx.fillStyle = `rgba(200, 218, 255, ${(0.14 + 0.5 * r(4)).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(r(1) * layout.width, r(2) * layout.height, 1 + 1.7 * r(3), 0, Math.PI * 2);
    ctx.fill();
  }
  await world(ctx, layout, shape);
  ctx.textBaseline = "alphabetic";

  layout.items.forEach((it, i) => {
    if (it.kind === "word") {
      ctx.font = display(it.size, 500);
      ctx.fillStyle = MOON;
      ctx.textAlign = "left";
      let x = it.x;
      for (const c of it.text) {
        ctx.fillText(c, x, it.y);
        x += ctx.measureText(c).width + it.size * SPACED;
      }
    } else if (it.kind === "card") drawCard(ctx, it, art[i] ?? null);
    else if (it.kind === "cell") cell(ctx, it);
    else if (it.kind === "chip") chip(ctx, it);
    else {
      ctx.font = it.font;
      ctx.fillStyle = it.color;
      ctx.textAlign = it.align;
      ctx.fillText(it.text, it.x, it.y);
    }
  });
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("no_image"))), "image/png"));
}

/** Text widths measured with the same canvas fonts the renderer uses, for `shareLayout`. */
export function canvasMeasure(): (text: string, font: string) => number {
  const ctx = document.createElement("canvas").getContext("2d");
  return (text, font) => {
    if (!ctx) return text.length * 20;
    ctx.font = font;
    return ctx.measureText(text).width;
  };
}

/** Shares the image: the system share sheet with the file, else the clipboard, else a download. */
export async function shareImage(blob: Blob, fileName: string): Promise<"shared" | "copied" | "saved" | "cancelled"> {
  const file = new File([blob], fileName, { type: "image/png" });
  if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return "shared";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
    }
  }
  try {
    if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") throw new Error("no_clipboard");
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    return "copied";
  } catch {
    saveBlob(blob, fileName);
    return "saved";
  }
}
