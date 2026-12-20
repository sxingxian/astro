import type { GuidanceChoice as Choice } from "@astro/cards";
import { Sheet } from "@/components/Sheet";
import { postJson } from "@/lib/client";
import { useState } from "react";
import type { T } from "../session";

const CHOICES: Choice[] = ["theme", "advice", "none"];
const EXPLAIN = { theme: "app.guidance.explain_theme", advice: "app.guidance.explain_advice", both: "app.guidance.explain_both", none: "app.guidance.explain_none" } as const;

/**
 * Today's guidance card row (board G1): Theme · Advice · None (with the three-way switch, Theme · Advice · Both) as a glass switch, saved on each tap and kept for the
 * next draw; "What's this?" opens the explainer. It also reaches a draw that's open but untouched; one with a card
 * already picked keeps its guidance card, and the row says so.
 */
export function GuidanceChoice({ t, initial, onChange, choices = CHOICES }: { t: T; initial: Choice; onChange?: (c: Choice) => void; /** With the three-way switch (spec 2026-12-20), Theme · Advice · Both: tarot alone is the switch's Tarot. */ choices?: Choice[] }) {
  const [choice, setChoice] = useState<Choice>(initial);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [kept, setKept] = useState(false);

  async function pick(next: Choice) {
    if (next === choice || busy) return;
    const before = choice;
    setChoice(next); // shown at once; put back if the save fails
    setBusy(true);
    setFailed(false);
    setKept(false);
    const res = await postJson<{ kept?: number }>("/api/account/guidance", { choice: next }, {}, "PUT");
    setBusy(false);
    if (!res.ok) {
      setChoice(before);
      setFailed(true);
      return;
    }
    setKept((res.data.kept ?? 0) > 0);
    onChange?.(next);
  }

  return (
    <section aria-labelledby="guidance-h" data-testid="guidance-choice" className="panel flex flex-col gap-3.5 p-4 lg:p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="oracle-back block h-[46px] w-[30px] flex-none rounded-md" />
          <div className="flex flex-col gap-0.5">
            <h2 id="guidance-h" className="m-0 text-base font-semibold">{t("app.guidance.title")}</h2>
            <p className="m-0 text-[13px] text-haze">{t("app.guidance.sub")}</p>
          </div>
        </div>
        <button type="button" onClick={() => setOpen(true)} className="min-h-11 flex-none border-0 bg-transparent px-1 text-sm text-accent">{t("app.guidance.whats_this")}</button>
      </div>
      <div role="radiogroup" aria-label={t("app.guidance.role_label")} className={`glass grid gap-0.5 rounded-full p-[3px] ${choices.length === 2 ? "grid-cols-2" : choices.length === 4 ? "grid-cols-4" : "grid-cols-3"}`}>
        {choices.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={c === choice}
            onClick={() => void pick(c)}
            className={`min-h-10 rounded-full border-0 text-sm font-medium text-moon ${c === choice ? "glass-lens" : "bg-transparent"}`}
          >
            {t(`app.guidance.${c}`)}
          </button>
        ))}
      </div>
      <p className="m-0 text-sm leading-relaxed text-haze" aria-live="polite">{t(EXPLAIN[choice])}</p>
      {kept ? <p className="m-0 text-sm leading-relaxed text-gold" aria-live="polite">{t("app.guidance.kept")}</p> : null}
      {failed ? <p role="alert" className="m-0 text-sm text-error">{t("app.guidance.save_failed")}</p> : null}
      <Sheet id="guidance-about" title={t("app.guidance.sheet_title")} open={open} onClose={() => setOpen(false)}>
        <p className="m-0 leading-relaxed text-haze">{t("app.guidance.sheet_text")}</p>
        <dl className="m-0 flex flex-col gap-2.5">
          {choices.map((c) => (
            <div key={c} className="flex gap-3">
              <dt className="w-16 flex-none pt-0.5 font-mono text-[11px] uppercase tracking-[0.08em] text-gold">{t(`app.guidance.${c}`)}</dt>
              <dd className="m-0 leading-relaxed">{t(`app.guidance.sheet_${c}`)}</dd>
            </div>
          ))}
        </dl>
        <p className="m-0 text-sm text-muted">{t("app.guidance.sheet_note")}</p>
      </Sheet>
    </section>
  );
}
