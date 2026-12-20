"use client";

import { useEffect, useRef, useState } from "react";
import { shareLayout, type ShareInput, type ShareShape } from "@/lib/share/layout";
import { saveBlob } from "@/lib/save";
import { canvasMeasure, renderShare, shareImage } from "@/lib/share/render";
import { useT } from "../CopyProvider";

/**
 * "Share your draw" (mockup "P5 · Share sheet"): a native modal dialog, so focus stays inside, Escape closes it and
 * focus returns to the Share button. The image is redrawn on every change, so a tap shares a ready file.
 */
/** Wording a caller can change (the Zi Wei month): sheet title, the lines tick and its note, and the privacy note. */
export interface ShareSheetCopy {
  title: string;
  lines: string;
  linesNote: string;
  privateNote: string;
}

/** A second version of the image the person can switch to with a tick (the Zi Wei month: Chinese names on or off). */
export interface ShareAlt {
  label: string;
  note: string;
  /** Shown when the tick is off; the tick starts on, which shows `input`. */
  input: ShareInput;
}

export function ShareSheet({ open, input, fileName, hasQuestion, hasLines, pairs, onClose, copy, alt }: { open: boolean; input: ShareInput; fileName: string; hasQuestion: boolean; hasLines: boolean; pairs: boolean; onClose: () => void; copy?: ShareSheetCopy; alt?: ShareAlt }) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const [shape, setShape] = useState<ShareShape>("story");
  const [question, setQuestion] = useState(false);
  const [lines, setLines] = useState(false);
  const [main, setMain] = useState(true);
  const [made, setImage] = useState<{ blob: Blob; url: string; key: string } | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      // Private by default every time: question and lines off. Story on phones, Square on wider screens.
      setShape(window.matchMedia("(min-width: 1024px)").matches ? "square" : "story");
      setQuestion(false);
      setLines(false);
      setMain(true);
      setStatus(null);
      d.showModal();
    } else if (!open && d.open) d.close();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let live = true;
    const key = `${shape}|${question && hasQuestion}|${lines && hasLines}|${main || !alt}`;
    // The preview is a data: URL, which the page's security policy allows for images (blob: is not allowed).
    renderShare(shareLayout(main || !alt ? input : alt.input, { shape, question: question && hasQuestion, lines: lines && hasLines }, canvasMeasure()))
      .then(async (blob) => {
        const url = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result));
          r.onerror = () => reject(r.error);
          r.readAsDataURL(blob);
        });
        if (live) setImage({ blob, url, key });
      })
      .catch(() => live && setStatus(t("app.common.went_wrong")));
    return () => {
      live = false;
    };
    // input is rebuilt by the parent on each render; its content only changes with the page's data.
  }, [open, shape, question, lines, main, hasQuestion, hasLines]);

  // The image for the options on screen now; until it's made, Save and Share wait, so they never hand over an older one.
  const image = made && made.key === `${shape}|${question && hasQuestion}|${lines && hasLines}|${main || !alt}` ? made : null;

  // One count per image made (a day total with nothing about the person), however often it's saved or shared.
  const counted = useRef<string | null>(null);
  function count() {
    if (!image || counted.current === image.url) return;
    counted.current = image.url;
    void fetch("/api/count/share", { method: "POST", credentials: "same-origin" }).catch(() => {});
  }

  async function share() {
    if (!image) return;
    const out = await shareImage(image.blob, fileName);
    if (out !== "cancelled") count();
    setStatus(out === "copied" ? t("app.share.copied") : out === "saved" ? t("app.share.saved") : null);
  }

  const seg = (s: ShareShape) => (
    <button type="button" aria-pressed={shape === s} onClick={() => setShape(s)} className={`min-h-11 flex-1 rounded-full text-sm font-medium ${shape === s ? "bg-[#16203A] text-moon" : "text-haze"}`}>
      {t(s === "story" ? "app.share.story" : "app.share.square")}
    </button>
  );
  const tick = (id: string, label: string, note: string, on: boolean, set: (v: boolean) => void) => (
    <label htmlFor={id} className="flex min-h-[52px] cursor-pointer items-center justify-between gap-3 border-t border-accent/10 py-1">
      <span className="flex flex-col gap-0.5">
        <span className="text-[15px]">{label}</span>
        <span className="text-xs text-muted">{note}</span>
      </span>
      <input id={id} type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} className="size-[22px] flex-none accent-accent" />
    </label>
  );

  return (
    <dialog ref={ref} aria-labelledby="share-h" onClose={onClose} className="m-auto mb-0 max-h-[100dvh] w-full max-w-[480px] overflow-y-auto rounded-t-3xl border-t border-accent/30 bg-[#0E1424] p-0 text-moon backdrop:bg-night/70 sm:mb-auto sm:rounded-3xl sm:border">
      <div className="flex flex-col gap-3.5 px-5 pb-7 pt-3">
        <span aria-hidden="true" className="h-1 w-10 self-center rounded-full bg-accent/35 sm:hidden" />
        <div className="flex items-center justify-between">
          <h2 id="share-h" className="m-0 font-display text-[26px] font-medium">{copy?.title ?? t("app.share.title")}</h2>
          <button type="button" aria-label={t("app.log.close")} onClick={onClose} className="flex size-11 items-center justify-center rounded-xl text-haze">
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          </button>
        </div>
        <div className={`flex items-center justify-center self-center overflow-hidden rounded-[14px] border border-accent/30 bg-night ${shape === "story" ? "h-[266px] w-[150px]" : "size-[220px]"}`}>
          {image ? <img src={image.url} alt={t("app.share.preview")} className="size-full object-contain" /> : <span className="px-3 text-center text-xs text-muted">{t("app.share.making")}</span>}
        </div>
        <div role="group" aria-label={t("app.share.shape")} className="flex gap-1 rounded-full border border-accent/15 bg-ink p-1">
          {seg("story")}
          {seg("square")}
        </div>
        {hasQuestion || hasLines || alt ? (
          <div>
            {hasQuestion ? tick("share-q", t("app.share.question"), t("app.share.question_note"), question, setQuestion) : null}
            {hasLines ? tick("share-l", copy?.lines ?? t("app.share.lines"), copy?.linesNote ?? t(pairs ? "app.share.lines_note_pairs" : "app.share.lines_note"), lines, setLines) : null}
            {alt ? tick("share-a", alt.label, alt.note, main, setMain) : null}
          </div>
        ) : null}
        <p className="m-0 text-xs leading-relaxed text-muted">{copy?.privateNote ?? t("app.share.private_note")}</p>
        <p role="status" className="m-0 min-h-5 text-sm text-ok">{status}</p>
        <div className="flex gap-2.5">
          <button type="button" className="btn-ghost flex-1" disabled={!image} onClick={() => {
            if (!image) return;
            saveBlob(image.blob, fileName);
            count();
            setStatus(t("app.share.saved"));
          }}>
            {t("app.share.save")}
          </button>
          <button type="button" className="btn-primary flex-[1.4]" disabled={!image} onClick={share}>
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
            {t("app.share.share")}
          </button>
        </div>
      </div>
    </dialog>
  );
}
