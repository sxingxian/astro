import type { GuidanceView } from "@astro/app-core/draw/guidance";
import { oracleName } from "@astro/cards";
import { Sheet } from "@/components/Sheet";
import { guidancePath } from "@/lib/draw/client";
import { useState } from "react";
import type { Oracle } from "../oracle";
import type { T } from "../session";

/** The share image's guidance line ("Advice · Patience"; Both: "Theme · Hope  ·  Advice · Patience"), or null when there's no card to show yet. */
export function shareGuidance(g: GuidanceView | null | undefined, t: T): string | null {
  if (!g) return null;
  if (g.then) {
    const first = shareGuidance({ ...g, then: undefined }, t);
    const second = shareGuidance(g.then, t);
    return first && second ? `${first}  ·  ${second}` : first;
  }
  const name = g.source === "own_deck" ? g.typed?.cardName : g.card ? oracleName(g.card.id, t.locale) : null;
  if (!name) return null;
  return t("app.guidance.share", { role: t(g.role === "theme" ? "app.guidance.theme" : "app.guidance.advice"), name });
}

/** The guidance card at a reading's Theme or Advice place: with Both (spec 2026-12-20 §6), its Theme card above and its Advice card below. */
export function guidanceAt(g: GuidanceView | null | undefined, role: "theme" | "advice"): GuidanceView | null {
  if (!g) return null;
  if (g.then) return role === "theme" ? g : g.then;
  return (g.role ?? "advice") === role ? g : null;
}

/** The label above a guidance card: its role, or just "Guidance card" before a reader has set one. */
export const guidanceLabel = (g: Pick<GuidanceView, "role">, t: T) => t(g.role === "theme" ? "app.guidance.label_theme" : g.role === "advice" ? "app.guidance.label_advice" : "app.guidance.label_unset");

/**
 * A reading's guidance card (spec 2026-12-09 §6.3, boards G3 and G4): a slim row with the small dark face, its role,
 * its name and the role line; the full message opens in a sheet. A card from the person's own oracle deck shows their
 * own words as text. An Advice card still to draw shows a button to draw it. Both: the Advice row's link reads "Read
 * both messages" and opens the two together; the Theme row then has none of its own.
 */
export function GuidanceBlock({ guidance: g, sessionId, oracle, t, band = false, drawHref, note, pair }: { guidance: GuidanceView; sessionId: string; oracle: Oracle | null; t: T; band?: boolean; /** A paid reading's draw page, instead of the daily draw's. */ drawHref?: string; /** One line under the card (a paid reading's: who sets the role, or that Astro drew it). */ note?: string | null; /** Both: the Theme card, given to the Advice row. */ pair?: GuidanceView }) {
  const [open, setOpen] = useState(false);
  const frame = `flex gap-4 border border-moon/10 border-t-2 border-t-gold/60 bg-ink p-4 ${band ? "rounded-b-2xl lg:items-center lg:px-6" : "rounded-b-2xl"}`;
  const label = <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-gold">{guidanceLabel(g, t)}</span>;

  if (g.source === "own_deck" && g.typed) {
    return (
      <section aria-label={t("app.guidance.title")} data-testid="guidance" className={frame}>
        <div aria-hidden="true" className="h-[92px] w-[58px] flex-none rounded-lg border border-dashed border-gold/60 bg-[#0B1020]" />
        <div className="flex min-w-0 flex-col gap-1.5">
          {label}
          <p className="m-0 text-[17px] font-semibold [overflow-wrap:anywhere]">{g.typed.cardName}</p>
          <p className="m-0 text-xs text-muted [overflow-wrap:anywhere]">{g.typed.deckName ? `${t("app.guidance.own_deck")} · ${g.typed.deckName}` : t("app.guidance.own_deck")}</p>
          {g.typed.message ? <p className="m-0 text-sm leading-relaxed text-haze [overflow-wrap:anywhere]">{g.typed.message}</p> : null}
        </div>
      </section>
    );
  }

  if (!g.picked || !g.card) {
    return (
      <section aria-label={t("app.guidance.title")} data-testid="guidance" className={frame}>
        <div aria-hidden="true" className="oracle-back h-[92px] w-[58px] flex-none" />
        <div className="flex min-w-0 flex-col gap-2">
          {label}
          <p className="m-0 text-[15px] leading-relaxed text-haze">{t("app.guidance.undrawn")}</p>
          <a href={drawHref ?? guidancePath(sessionId)} className="btn-primary self-start">{t("app.guidance.draw_now")}</a>
        </div>
      </section>
    );
  }

  const id = g.card.id;
  const m = oracle?.meaning(id) ?? null;
  // Before a real reader sets its role, only the keywords: the full message is one tap away.
  const line = m ? (g.role === "theme" ? m.asTheme : g.role === "advice" ? m.asAdvice : m.keywords.join(" · ")) : null;
  const both = pair?.card ? [pair, g] : null;
  const link = g.then?.picked ? null : t(both ? "app.guidance.read_both" : "app.guidance.read_full");
  return (
    <section aria-label={t("app.guidance.title")} data-testid="guidance" className={frame}>
      {oracle ? <oracle.Face id={id} size="sm" locale={t.locale} className="!h-[92px] !w-[58px] !p-1 [&_.oracle-name]:hidden" /> : <div aria-hidden="true" className="oracle-back h-[92px] w-[58px] flex-none" />}
      <div className="flex min-w-0 flex-col gap-1.5">
        {label}
        <p className="m-0 text-[17px] font-semibold">{oracleName(id, t.locale)}</p>
        {line ? <p className="m-0 text-sm leading-relaxed text-haze">{line}</p> : null}
        {note ? <p className="m-0 text-xs leading-relaxed text-muted">{note}</p> : null}
        {m && link ? (
          <button type="button" onClick={() => setOpen(true)} className="flex min-h-9 items-center self-start border-0 bg-transparent p-0 text-sm text-accent">
            {link}
          </button>
        ) : null}
      </div>
      {m && oracle && link ? (
        <Sheet id="guidance-full" title={both ? t("app.guidance.both_title") : oracleName(id, t.locale)} open={open} onClose={() => setOpen(false)}>
          {(both ?? [g]).map((c, i) => (c.card ? <Message key={c.card.id} g={c} oracle={oracle} t={t} named={Boolean(both)} divided={i > 0} /> : null))}
        </Sheet>
      ) : null}
    </section>
  );
}

/** One guidance card's full message, in the sheet (named there when it shows two; one card's name is the title). */
function Message({ g, oracle, t, named, divided }: { g: GuidanceView; oracle: Oracle; t: T; named: boolean; divided: boolean }) {
  const id = g.card!.id;
  const m = oracle.meaning(id);
  const line = g.role === "theme" ? m.asTheme : g.role === "advice" ? m.asAdvice : null;
  return (
    <div className={`flex flex-col gap-3 ${divided ? "border-t border-moon/10 pt-5" : ""}`}>
      <div className="flex gap-4">
        <oracle.Face id={id} size="sm" locale={t.locale} />
        <div className="flex flex-col gap-2">
          <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-gold">{guidanceLabel(g, t)}</span>
          {named ? <p className="m-0 text-[17px] font-semibold">{oracleName(id, t.locale)}</p> : null}
          <div className="flex flex-wrap gap-1.5">
            {m.keywords.map((k) => <span key={k} className="rounded-full border border-moon/25 px-2.5 py-1 font-mono text-[11px] uppercase tracking-[0.06em] text-haze">{k}</span>)}
          </div>
        </div>
      </div>
      <p className="m-0 leading-relaxed">{m.message}</p>
      {line && line !== m.message ? <p className="m-0 leading-relaxed text-haze">{line}</p> : null}
    </div>
  );
}
