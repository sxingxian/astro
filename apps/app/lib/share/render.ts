import { fitText, sans, serif, type shareLayout } from "./layout";

type Layout = ReturnType<typeof shareLayout>;
const GOLD = "#D8B46A";
const MOON = "#EDE6D6";
const STAR = new Path2D("M12 2l1.8 7.2L21 12l-7.2 1.8L12 21l-1.8-7.2L3 12l7.2-1.8z");

function star(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, width: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.lineWidth = (width * 24) / size;
  ctx.lineJoin = "round";
  ctx.strokeStyle = GOLD;
  ctx.stroke(STAR);
  ctx.restore();
}

/** A card face: frame, star and name. A reversed card is drawn turned over: name at the top, star below the middle. */
function card(ctx: CanvasRenderingContext2D, it: { x: number; y: number; w: number; h: number; name: string; reversed: boolean }) {
  const r = it.w * 0.09;
  const fill = ctx.createLinearGradient(0, it.y, 0, it.y + it.h);
  fill.addColorStop(0, "#3A3170");
  fill.addColorStop(0.55, "#1F1B42");
  fill.addColorStop(1, "#14142A");
  ctx.beginPath();
  ctx.roundRect(it.x, it.y, it.w, it.h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = Math.max(2, it.w / 90);
  ctx.strokeStyle = GOLD;
  ctx.stroke();

  const s = it.w * 0.36;
  star(ctx, it.x + (it.w - s) / 2, it.y + it.h * (it.reversed ? 0.55 : 0.45) - s / 2, s, Math.max(1.5, it.w / 160));

  const size = Math.max(16, Math.round(it.w * 0.13));
  const font = serif(size, 500);
  ctx.font = font;
  const lines = fitText(it.name, it.w * 0.84, 3, font, (t) => ctx.measureText(t).width);
  const lh = size * 1.1;
  ctx.fillStyle = MOON;
  ctx.textAlign = "center";
  const first = it.reversed ? it.y + it.h * 0.08 + size : it.y + it.h * 0.92 - (lines.length - 1) * lh;
  lines.forEach((l, i) => ctx.fillText(l, it.x + it.w / 2, first + i * lh));
}

/** Draws the layout on a canvas and returns a PNG. Made entirely in the browser: nothing is uploaded. */
export async function renderShare(layout: Layout): Promise<Blob> {
  // Wait for the app's own fonts (self-hosted), or the canvas falls back to system fonts.
  await Promise.all([serif(40, 500), serif(40, 600), serif(40, 500, true), sans(30, 400), sans(30, 500), sans(30, 600)].map((f) => document.fonts.load(f).catch(() => [])));
  const canvas = document.createElement("canvas");
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no_canvas");

  const cx = layout.width / 2;
  const cy = layout.height * (layout.height > layout.width ? 0.22 : 0.3);
  const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(layout.width, layout.height) * 0.75);
  bg.addColorStop(0, "#2A2350");
  bg.addColorStop(0.58, "#12112A");
  bg.addColorStop(1, "#0B0B14");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.textBaseline = "alphabetic";

  for (const it of layout.items) {
    if (it.kind === "mark") star(ctx, it.x, it.y, it.size, Math.max(1.5, it.size / 17));
    else if (it.kind === "card") card(ctx, it);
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

/** Downloads the image through a temporary object link. */
export function saveImage(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.rel = "noopener";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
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
    saveImage(blob, fileName);
    return "saved";
  }
}
