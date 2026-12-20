/**
 * Where everything goes on a share image (mockups "P5 · Image, story" and "P5 · Image, square"). Pure: text widths
 * come from `measure`, so the canvas renderer and the tests use the same layout. Every item stays inside a 72 px margin.
 */
export type ShareShape = "story" | "square";

export interface ShareInput {
  label: string;
  date: string;
  /** One position for one card; three for three pairs (name: "Past"…), each with its Major and Minor. */
  positions: { name: string | null; cards: { name: string; reversed: boolean; /** An oracle card: Astro Oracle's dark face (spec 2026-12-20 §9). */ dark?: boolean }[] }[];
  question: string | null;
  /** Lines from the reading, shown only when ticked: one per pair, or one for a paid reading. */
  lines: string[];
  /** A sealed shuffle that can be checked. False for own-deck draws, so the fair-shuffle line never shows. */
  verified: boolean;
  /** The reading's guidance card, as one gold line under the cards ("Advice · Patience"), or none. */
  guidance?: string | null;
  host: string;
  copy: { invite: string; fair: string };
  /** A Zi Wei monthly reading instead of cards (plan claude/zi-wei-month-share-plan.md): no birth details, one palace. */
  ziwei?: ZiweiShare;
}

/**
 * What a monthly Zi Wei share image shows: this month's palace alone on a plain square (its place, name and stem and
 * branch), the month, its stars and where the month's 禄 and 忌 land. Never birth details or the other palaces' stars.
 */
export interface ZiweiShare {
  /** The month's palace on the classic square: row and column, 1–4. */
  spot: [number, number];
  cellTop: string;
  cellSub: string;
  /** The month's name in the middle of the square (冬月) and a line under it. */
  month: string;
  monthSub: string;
  title: string;
  titleAlt: string;
  stars: string;
  chips: { mark: "lu" | "ji"; text: string }[];
  /** Focus, Help and Watch, shown only when lines are ticked: the first sentence of each. */
  lines: { label: string; text: string }[];
}

export interface ShareOptions {
  shape: ShareShape;
  question: boolean;
  lines: boolean;
}

export type Measure = (text: string, font: string) => number;

export type ShareItem =
  | { kind: "text"; text: string; x: number; y: number; font: string; color: string; align: "left" | "center" | "right" }
  | { kind: "card"; x: number; y: number; w: number; h: number; name: string; reversed: boolean; dark?: boolean }
  | { kind: "mark"; x: number; y: number; size: number }
  | { kind: "cell"; x: number; y: number; w: number; h: number; lit: boolean }
  | { kind: "chip"; x: number; y: number; w: number; h: number; mark: "lu" | "ji"; text: string; font: string };

const W = 1080;
const M = 72;
const INNER = W - 2 * M;
const ACCENT = "#8CB2FF";
const MOON = "#E6ECF5";
const HAZE = "#A9B4C8";
const SOFT = "#D9E0EA";
const GOLD = "#E9B44C"; // the guidance card line: gold belongs to the cards

// Chinese text uses the phone's own Chinese fonts (no download); Latin letters keep Astro's fonts (Geist).
const CJK = `"PingFang SC", "Hiragino Sans GB", "Noto Sans SC", "Microsoft YaHei", system-ui, sans-serif`;
export const display = (size: number, weight = 600) => `${weight} ${size}px Geist, ${CJK}`;
export const sans = (size: number, weight = 400) => `${weight} ${size}px Geist, ${CJK}`;

/** The first full sentence (ending ". ! ?" or "。！？"), or the whole text when there isn't one. */
export function firstSentence(text: string): string {
  const t = text.trim();
  const m = /^[\s\S]*?(?:[.!?](?=\s|$)|[。！？])/.exec(t);
  return m ? m[0] : t;
}

/** Breaks a word that is wider than the line on its own into pieces that fit. */
function breakWord(word: string, maxWidth: number, font: string, measure: Measure): string[] {
  const out: string[] = [];
  let cur = "";
  for (const ch of word) {
    if (cur && measure(cur + ch, font) > maxWidth) {
      out.push(cur);
      cur = ch;
    } else cur += ch;
  }
  return cur ? [...out, cur] : out;
}

/** Wraps on spaces into at most `maxLines` lines; when text is left over, the last line ends with "…". */
export function fitText(text: string, maxWidth: number, maxLines: number, font: string, measure: Measure): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean).flatMap((w) => (measure(w, font) > maxWidth ? breakWord(w, maxWidth, font, measure) : [w]));
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && measure(next, font) > maxWidth) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  const parts = kept[maxLines - 1]!.split(" ");
  while (parts.length > 1 && measure(`${parts.join(" ")}…`, font) > maxWidth) parts.pop();
  let last = parts.join(" ");
  while (last.length > 1 && measure(`${last}…`, font) > maxWidth) last = last.slice(0, -1).trimEnd();
  kept[maxLines - 1] = `${last}…`;
  return kept;
}

type Block = { height: number; place: (top: number) => ShareItem[] };

/** Centred lines of text as one block; `lineHeight` sets the gap between baselines. */
function textBlock(lines: string[], font: string, size: number, lineHeight: number, color: string): Block {
  return {
    height: lines.length ? (lines.length - 1) * lineHeight + size : 0,
    place: (top) => lines.map((text, i) => ({ kind: "text" as const, text, x: W / 2, y: top + size * 0.8 + i * lineHeight, font, color, align: "center" as const }))
  };
}

/** Cards in a row of columns: one card, three positions each with a Major and its Minor side by side, or a seasonal spread's cards. */
function cardsBlock(input: ShareInput, cardW: number, cardH: number, posSize: number, measure: Measure): Block {
  if (input.positions.length === 1 && input.positions[0]!.cards.length === 1) {
    const c = input.positions[0]!.cards[0]!;
    return { height: cardH, place: (top) => [{ kind: "card", x: (W - cardW) / 2, y: top, w: cardW, h: cardH, name: c.name, reversed: c.reversed, ...(c.dark ? { dark: true } : {}) }] };
  }
  const gap = 12;
  const per = Math.max(...input.positions.map((p) => p.cards.length));
  const colW = cardW * per + gap * (per - 1);
  const between = Math.min(48, (INNER - colW * input.positions.length) / Math.max(1, input.positions.length - 1));
  const total = colW * input.positions.length + between * (input.positions.length - 1);
  const left = (W - total) / 2;
  const labelH = posSize + 16;
  const font = sans(posSize, 600);
  return {
    height: labelH + cardH,
    place: (top) =>
      input.positions.flatMap((p, i) => {
        const x = left + i * (colW + between);
        const label = p.name ? fitText(p.name.toUpperCase(), colW, 1, font, measure)[0] ?? "" : "";
        const items: ShareItem[] = label ? [{ kind: "text", text: label, x: x + colW / 2, y: top + posSize * 0.8, font, color: ACCENT, align: "center" }] : [];
        return [...items, ...p.cards.map((c, k): ShareItem => ({ kind: "card", x: x + k * (cardW + gap), y: top + labelH, w: cardW, h: cardH, name: c.name, reversed: c.reversed, ...(c.dark ? { dark: true } : {}) }))];
      })
  };
}

/** Stacks blocks with gaps, centred vertically between `from` and `to` (starting at `from` if they don't fit). */
function stack(blocks: Block[], gap: number, from: number, to: number): ShareItem[] {
  const shown = blocks.filter((b) => b.height > 0);
  const height = shown.reduce((s, b) => s + b.height, 0) + gap * Math.max(0, shown.length - 1);
  let y = Math.max(from, from + (to - from - height) / 2);
  return shown.flatMap((b) => {
    const items = b.place(y);
    y += b.height + gap;
    return items;
  });
}

/** The Astro mark and name, starting at `x` (or centred when x is null), with the text baseline at `baseline`. */
function brand(x: number | null, top: number, size: number, measure: Measure): { items: ShareItem[]; width: number } {
  const font = display(size, 600);
  const width = size + size * 0.35 + measure("Astro", font);
  const left = x ?? (W - width) / 2;
  return {
    width,
    items: [
      { kind: "mark", x: left, y: top, size },
      { kind: "text", text: "Astro", x: left + size * 1.35, y: top + size * 0.82, font, color: MOON, align: "left" }
    ]
  };
}

export function shareLayout(input: ShareInput, opts: ShareOptions, measure: Measure): { width: number; height: number; items: ShareItem[] } {
  if (input.ziwei) return ziweiLayout(input, input.ziwei, opts, measure);
  const story = opts.shape === "story";
  const height = story ? 1920 : 1080;
  const one = input.positions.length === 1 && input.positions[0]!.cards.length === 1;
  const items: ShareItem[] = [];
  const labelText = `${input.label} · ${input.date}`.toUpperCase();
  const lines = opts.lines ? input.lines.map(firstSentence).filter(Boolean) : [];
  const question = opts.question && input.question ? input.question.trim() : "";

  if (story) {
    items.push(...brand(null, M + 24, 66, measure).items);
    const labelFont = sans(33, 600);
    const qFont = display(52, 500);
    const lineFont = display(36, 500);
    const blocks: Block[] = [
      textBlock(fitText(labelText, INNER, 1, labelFont, measure), labelFont, 33, 44, ACCENT),
      textBlock(question ? fitText(`“${question}”`, INNER, 4, qFont, measure) : [], qFont, 60, 72, MOON),
      one ? cardsBlock(input, 420, 694, 0, measure) : cardsBlock(input, 136, 226, 30, measure),
      textBlock(input.guidance ? fitText(input.guidance.toUpperCase(), INNER, 1, sans(33, 600), measure) : [], sans(33, 600), 33, 44, GOLD),
      textBlock(lines.flatMap((l) => fitText(l, INNER, one ? 3 : 2, lineFont, measure)), lineFont, 42, 54, SOFT)
    ];
    // Footer, from the bottom up: host, invite, then the fair-shuffle line for sealed draws only.
    const footer: [string, string, string][] = [[input.host, sans(36, 400), ACCENT], [input.copy.invite, sans(39, 500), MOON]];
    if (input.verified) footer.push([input.copy.fair, sans(33, 400), HAZE]);
    let base = height - M - 12;
    for (const [text, font, color] of footer) {
      items.push({ kind: "text", text: fitText(text, INNER, 1, font, measure)[0] ?? "", x: W / 2, y: base, font, color, align: "center" });
      base -= 60;
    }
    items.push(...stack(blocks, 48, M + 160, base - 40));
    return { width: W, height, items };
  }

  // Square: brand left and label right on one row (label on its own row when it doesn't fit), footer row at the bottom.
  const b = brand(M, M, 44, measure);
  items.push(...b.items);
  const labelFont = sans(22, 600);
  const room = INNER - b.width - 32;
  let top = M + 44 + 36;
  if (measure(labelText, labelFont) <= room) items.push({ kind: "text", text: labelText, x: W - M, y: M + 32, font: labelFont, color: HAZE, align: "right" });
  else {
    items.push({ kind: "text", text: fitText(labelText, INNER, 1, labelFont, measure)[0] ?? "", x: W / 2, y: top + 18, font: labelFont, color: HAZE, align: "center" });
    top += 44;
  }

  const footFont = sans(24, 400);
  const invite = fitText(input.copy.invite, INNER, 1, footFont, measure)[0] ?? "";
  const host = fitText(input.host, INNER, 1, footFont, measure)[0] ?? "";
  let footTop: number;
  if (measure(invite, footFont) + measure(host, footFont) + 32 <= INNER) {
    items.push({ kind: "text", text: invite, x: M, y: height - M, font: footFont, color: HAZE, align: "left" }, { kind: "text", text: host, x: W - M, y: height - M, font: footFont, color: ACCENT, align: "right" });
    footTop = height - M - 24;
  } else {
    items.push({ kind: "text", text: invite, x: W / 2, y: height - M - 36, font: footFont, color: HAZE, align: "center" }, { kind: "text", text: host, x: W / 2, y: height - M, font: footFont, color: ACCENT, align: "center" });
    footTop = height - M - 60;
  }
  if (input.verified) {
    const fairFont = sans(22, 400);
    items.push({ kind: "text", text: fitText(input.copy.fair, INNER, 1, fairFont, measure)[0] ?? "", x: W / 2, y: footTop - 24, font: fairFont, color: HAZE, align: "center" });
    footTop -= 48;
  }
  const qFont = display(40, 500);
  const lineFont = display(27, 500);
  const qLines = question ? fitText(`“${question}”`, INNER, 3, qFont, measure) : [];
  const lLines = lines.flatMap((l) => fitText(l, INNER, one ? 2 : 1, lineFont, measure));
  // One card grows into whatever room the text leaves.
  const textH = (qLines.length ? qLines.length * 56 + 32 : 0) + (lLines.length ? lLines.length * 40 + 32 : 0) + (input.guidance ? 54 : 0);
  const cardH = Math.max(260, Math.min(520, footTop - 32 - top - textH));
  const blocks: Block[] = [
    textBlock(qLines, qFont, 46, 56, MOON),
    one ? cardsBlock(input, Math.round(cardH * 0.6), cardH, 0, measure) : cardsBlock(input, 124, 208, 20, measure),
    textBlock(input.guidance ? fitText(input.guidance.toUpperCase(), INNER, 1, sans(22, 600), measure) : [], sans(22, 600), 22, 30, GOLD),
    textBlock(lLines, lineFont, 30, 40, SOFT)
  ];
  items.push(...stack(blocks, 32, top, footTop - 32));
  return { width: W, height, items };
}

/** The largest font size up to `size` (stepping down by 1) at which `text` fits in `width`. */
function fitSize(text: string, size: number, width: number, font: (n: number) => string, measure: Measure): number {
  let n = size;
  while (n > 10 && measure(text, font(n)) > width) n -= 1;
  return n;
}

/** The plain square: twelve cells round the edge, only `spot` lit, and the month in the middle. */
function chartSquare(z: ZiweiShare, x: number, y: number, size: number, measure: Measure): ShareItem[] {
  const gap = Math.round(size / 80);
  const cell = (size - 3 * gap) / 4;
  const items: ShareItem[] = [];
  for (let r = 1; r <= 4; r++)
    for (let c = 1; c <= 4; c++) {
      if (r > 1 && r < 4 && c > 1 && c < 4) continue;
      items.push({ kind: "cell", x: x + (c - 1) * (cell + gap), y: y + (r - 1) * (cell + gap), w: cell, h: cell, lit: r === z.spot[0] && c === z.spot[1] });
    }
  const [lr, lc] = z.spot;
  const lx = x + (lc - 1) * (cell + gap) + cell / 2;
  const ly = y + (lr - 1) * (cell + gap);
  // English names are longer than two characters: they step down until they fit inside the cell, or the middle.
  const top = fitSize(z.cellTop, Math.round(cell * 0.27), cell * 0.84, (n) => display(n, 500), measure);
  const sub = fitSize(z.cellSub, Math.round(cell * 0.12), cell * 0.84, (n) => sans(n, 500), measure);
  const mid = cell * 2 + gap - cell * 0.3;
  const month = fitSize(z.month, Math.round(cell * 0.36), mid, (n) => display(n, 500), measure);
  const monthSub = fitSize(z.monthSub, Math.round(cell * 0.12), mid, (n) => sans(n, 500), measure);
  items.push(
    { kind: "text", text: z.cellTop, x: lx, y: ly + cell * 0.52, font: display(top, 500), color: GOLD, align: "center" },
    { kind: "text", text: z.cellSub, x: lx, y: ly + cell * 0.76, font: sans(sub, 500), color: HAZE, align: "center" },
    { kind: "text", text: z.month, x: x + size / 2, y: y + size / 2 + cell * 0.1, font: display(month, 500), color: MOON, align: "center" },
    { kind: "text", text: z.monthSub, x: x + size / 2, y: y + size / 2 + cell * 0.36, font: sans(monthSub, 500), color: HAZE, align: "center" }
  );
  return items;
}

const chipSize = (text: string, size: number, measure: Measure) => ({ w: size * 1.1 + size * 0.5 + measure(text, sans(size, 500)) + size * 1.6, h: size * 2 });

/** 禄 and 忌 chips side by side and centred, or stacked when they don't fit (or when `stacked`), from `left`. */
function chips(z: ZiweiShare, size: number, measure: Measure, left: number | null, width: number, stacked = false): Block {
  const sized = z.chips.map((c) => ({ ...c, ...chipSize(c.text, size, measure) }));
  const gap = size * 0.6;
  const row = !stacked && sized.reduce((s, c) => s + c.w, 0) + gap * Math.max(0, sized.length - 1) <= width;
  const h = sized.length ? (row ? sized[0]!.h : sized.reduce((s, c) => s + c.h, 0) + gap * (sized.length - 1)) : 0;
  return {
    height: h,
    place: (top) => {
      let x = row ? (left ?? (W - (sized.reduce((s, c) => s + c.w, 0) + gap * (sized.length - 1))) / 2) : 0;
      let y = top;
      return sized.map((c): ShareItem => {
        const cx = row ? x : (left ?? (W - c.w) / 2);
        const it: ShareItem = { kind: "chip", x: cx, y, w: Math.min(c.w, width), h: c.h, mark: c.mark, text: c.text, font: sans(size, 500) };
        if (row) x += c.w + gap;
        else y += c.h + gap;
        return it;
      });
    }
  };
}

/** Left-aligned labelled lines (Focus, Help, Watch). */
function labelled(lines: { label: string; text: string }[], width: number, size: number, maxLines: number, measure: Measure): Block {
  const labelFont = sans(Math.round(size * 0.62), 600);
  const font = display(size, 500);
  const lh = size * 1.32;
  const parts = lines.map((l) => ({ label: l.label.toUpperCase(), text: fitText(firstSentence(l.text), width, maxLines, font, measure) }));
  const each = (p: (typeof parts)[number]) => size * 0.62 + size * 0.5 + (p.text.length - 1) * lh + size;
  const gap = size * 0.7;
  return {
    height: parts.length ? parts.reduce((s, p) => s + each(p), 0) + gap * (parts.length - 1) : 0,
    place: (top) => {
      let y = top;
      return parts.flatMap((p) => {
        const out: ShareItem[] = [
          { kind: "text", text: p.label, x: M, y: y + size * 0.62 * 0.8, font: labelFont, color: ACCENT, align: "left" },
          ...p.text.map((t, i): ShareItem => ({ kind: "text", text: t, x: M, y: y + size * 0.62 + size * 0.5 + size * 0.8 + i * lh, font, color: SOFT, align: "left" }))
        ];
        y += each(p) + gap;
        return out;
      });
    }
  };
}

/** A title and its other-language name on one centred line (or `left`-aligned). */
function titleRow(z: ZiweiShare, size: number, measure: Measure, left: number | null): Block {
  const f1 = display(size, 600);
  const f2 = display(Math.round(size * 0.58), 500);
  const w1 = measure(z.title, f1);
  const w2 = z.titleAlt ? measure(z.titleAlt, f2) : 0;
  const gap = z.titleAlt ? size * 0.25 : 0;
  const x = left ?? (W - (w1 + gap + w2)) / 2;
  return {
    height: size,
    place: (top) => [
      { kind: "text", text: z.title, x, y: top + size * 0.8, font: f1, color: MOON, align: "left" },
      { kind: "text", text: z.titleAlt, x: x + w1 + gap, y: top + size * 0.8, font: f2, color: HAZE, align: "left" }
    ]
  };
}

function ziweiLayout(input: ShareInput, z: ZiweiShare, opts: ShareOptions, measure: Measure): { width: number; height: number; items: ShareItem[] } {
  const story = opts.shape === "story";
  const height = story ? 1920 : 1080;
  const items: ShareItem[] = [];
  const lines = opts.lines ? z.lines : [];

  if (story) {
    items.push(...brand(null, M + 24, 66, measure).items);
    const labelFont = sans(30, 600);
    const dateFont = sans(32, 400);
    const starsFont = sans(32, 400);
    const size = lines.length ? 600 : 680;
    const footer: [string, string, string][] = [[input.host, sans(36, 400), ACCENT], [input.copy.invite, sans(39, 500), MOON]];
    let base = height - M - 12;
    for (const [text, font, color] of footer) {
      items.push({ kind: "text", text: fitText(text, INNER, 1, font, measure)[0] ?? "", x: W / 2, y: base, font, color, align: "center" });
      base -= 60;
    }
    const blocks: Block[] = [
      textBlock(fitText(input.label.toUpperCase(), INNER, 1, labelFont, measure), labelFont, 30, 40, ACCENT),
      textBlock(fitText(input.date, INNER, 1, dateFont, measure), dateFont, 32, 40, HAZE),
      { height: size, place: (top) => chartSquare(z, (W - size) / 2, top, size, measure) },
      titleRow(z, 80, measure, null),
      textBlock(fitText(z.stars, INNER, 2, starsFont, measure), starsFont, 32, 44, MOON),
      chips(z, 30, measure, null, INNER),
      labelled(lines, INNER, 32, 2, measure)
    ];
    items.push(...stack(blocks, 36, M + 150, base - 40));
    return { width: W, height, items };
  }

  // Square: brand left and label right; the lit square on the left, the month's words on the right; lines below.
  const b = brand(M, M, 44, measure);
  items.push(...b.items);
  const labelFont = sans(22, 600);
  items.push({ kind: "text", text: fitText(input.label.toUpperCase(), INNER - b.width - 32, 1, labelFont, measure)[0] ?? "", x: W - M, y: M + 32, font: labelFont, color: ACCENT, align: "right" });
  const footFont = sans(24, 400);
  const invite = fitText(input.copy.invite, INNER, 1, footFont, measure)[0] ?? "";
  const host = fitText(input.host, INNER, 1, footFont, measure)[0] ?? "";
  let footTop: number;
  if (measure(invite, footFont) + measure(host, footFont) + 32 <= INNER) {
    items.push({ kind: "text", text: invite, x: M, y: height - M, font: footFont, color: HAZE, align: "left" }, { kind: "text", text: host, x: W - M, y: height - M, font: footFont, color: ACCENT, align: "right" });
    footTop = height - M - 24;
  } else {
    items.push({ kind: "text", text: invite, x: W / 2, y: height - M - 36, font: footFont, color: HAZE, align: "center" }, { kind: "text", text: host, x: W / 2, y: height - M, font: footFont, color: ACCENT, align: "center" });
    footTop = height - M - 60;
  }
  const top = M + 44 + 40;
  const linesBlock = labelled(lines, INNER, 26, 2, measure);
  const bottom = footTop - 32 - (linesBlock.height ? linesBlock.height + 32 : 0);
  const size = Math.min(440, bottom - top);
  const colX = M + size + 48;
  const colW = W - M - colX;
  const dateFont = sans(26, 400);
  const starsFont = sans(26, 400);
  const right: Block[] = [
    ((): Block => {
      const l = fitText(input.date, colW, 2, dateFont, measure);
      return { height: (l.length - 1) * 34 + 26, place: (y) => l.map((text, i): ShareItem => ({ kind: "text", text, x: colX, y: y + 21 + i * 34, font: dateFont, color: HAZE, align: "left" })) };
    })(),
    titleRow(z, 60, measure, colX),
    ((): Block => {
      const l = fitText(z.stars, colW, 3, starsFont, measure);
      return { height: l.length ? (l.length - 1) * 36 + 26 : 0, place: (y) => l.map((text, i): ShareItem => ({ kind: "text", text, x: colX, y: y + 21 + i * 36, font: starsFont, color: MOON, align: "left" })) };
    })(),
    chips(z, 24, measure, colX, colW, true)
  ];
  const squareTop = top + Math.max(0, (bottom - top - size) / 2);
  items.push(...chartSquare(z, M, squareTop, size, measure));
  items.push(...stack(right, 24, squareTop, squareTop + size));
  if (linesBlock.height) items.push(...linesBlock.place(bottom + 32));
  return { width: W, height, items };
}
