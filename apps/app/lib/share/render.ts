import { saveBlob } from "../save";
import { display, fitText, sans, type shareLayout } from "./layout";

type Layout = ReturnType<typeof shareLayout>;
const ACCENT = "#8CB2FF";
const GOLD = "#E9B44C";
const GOLD_SOFT = "rgba(233, 180, 76, 0.55)";
const MOON = "#E6ECF5";
const NIGHT = "#06080F";

/** The Astro mark in a size×size box: an orbit, a gold planet and (on the dark page) a small moon, as in AstroMark. */
function mark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, width: number, orbit = ACCENT, moon = true) {
  const u = size / 24;
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.ellipse(12 * u, 12 * u, 10.5 * u, 4.6 * u, (-24 * Math.PI) / 180, 0, Math.PI * 2);
  ctx.lineWidth = width;
  ctx.strokeStyle = orbit;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(12 * u, 12 * u, 3.6 * u, 0, Math.PI * 2);
  ctx.fillStyle = GOLD;
  ctx.fill();
  if (moon) {
    ctx.beginPath();
    ctx.arc(20.6 * u, 6.7 * u, 1.6 * u, 0, Math.PI * 2);
    ctx.fillStyle = MOON;
    ctx.fill();
  }
  ctx.restore();
}

/**
 * A card face as in the app: light face, gold trim, the mark and the name. Reversed is the same face upside down. An
 * oracle card (`dark`) has Astro Oracle's night face with the gold trim and a light name, as on its cards in the app.
 */
function card(ctx: CanvasRenderingContext2D, it: { x: number; y: number; w: number; h: number; name: string; reversed: boolean; dark?: boolean }) {
  ctx.save();
  if (it.reversed) {
    ctx.translate(it.x + it.w / 2, it.y + it.h / 2);
    ctx.rotate(Math.PI);
    ctx.translate(-(it.x + it.w / 2), -(it.y + it.h / 2));
  }
  const r = it.w * 0.09;
  ctx.beginPath();
  ctx.roundRect(it.x, it.y, it.w, it.h, r);
  ctx.fillStyle = it.dark ? "#0B1020" : MOON;
  ctx.fill();
  ctx.lineWidth = Math.max(2, it.w / 90);
  ctx.strokeStyle = GOLD;
  ctx.stroke();
  const inset = it.w * 0.045;
  ctx.beginPath();
  ctx.roundRect(it.x + inset, it.y + inset, it.w - 2 * inset, it.h - 2 * inset, r * 0.7);
  ctx.lineWidth = Math.max(1, it.w / 180);
  ctx.strokeStyle = GOLD_SOFT;
  ctx.stroke();

  const s = it.w * 0.42;
  mark(ctx, it.x + (it.w - s) / 2, it.y + it.h * 0.45 - s / 2, s, Math.max(1.5, it.w / 140), it.dark ? GOLD : NIGHT, false);

  const size = Math.max(16, Math.round(it.w * 0.12));
  const font = display(size, 600);
  ctx.font = font;
  const lines = fitText(it.name, it.w * 0.84, 3, font, (t) => ctx.measureText(t).width);
  const lh = size * 1.1;
  ctx.fillStyle = it.dark ? MOON : NIGHT;
  ctx.textAlign = "center";
  const first = it.y + it.h * 0.92 - (lines.length - 1) * lh;
  lines.forEach((l, i) => ctx.fillText(l, it.x + it.w / 2, first + i * lh));
  ctx.restore();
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
  await Promise.all([display(40, 500), display(40, 600), sans(30, 400), sans(30, 500), sans(30, 600)].map((f) => document.fonts.load(f).catch(() => [])));
  const canvas = document.createElement("canvas");
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no_canvas");

  const cx = layout.width / 2;
  const cy = layout.height * (layout.height > layout.width ? 0.22 : 0.3);
  const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(layout.width, layout.height) * 0.75);
  bg.addColorStop(0, "#16203A");
  bg.addColorStop(0.58, "#0A0F1C");
  bg.addColorStop(1, "#06080F");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.textBaseline = "alphabetic";

  for (const it of layout.items) {
    if (it.kind === "mark") mark(ctx, it.x, it.y, it.size, Math.max(1.5, it.size / 17));
    else if (it.kind === "card") card(ctx, it);
    else if (it.kind === "cell") cell(ctx, it);
    else if (it.kind === "chip") chip(ctx, it);
    else {
      ctx.font = it.font;
      ctx.fillStyle = it.color;
      ctx.textAlign = it.align;
      ctx.fillText(it.text, it.x, it.y);
    }
  }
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
