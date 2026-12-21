import { getCard, type Element } from "@astro/cards";
import { bond, ELEMENTS, readSpread, type SpreadCard, type SpreadNote } from "@astro/meanings";
import type { T } from "../session";

/**
 * "Reading the spread" (professional reader plan, Part 1, board 2): one story line and up to three notes on the
 * cards as a whole. Free readings and the Desk show the same notes; the wording is the owner's, in copy.
 */
const EL = { fire: "app.card.fire", water: "app.card.water", air: "app.card.air", earth: "app.card.earth" } as const;
const BAR: Record<Element, string> = { fire: "#E58B5A", water: "#5FA8D8", air: "#BFD3FF", earth: "#7FC8A0" };

const icon = (d: string) => (
  <span aria-hidden="true" className="flex size-7 flex-none items-center justify-center rounded-lg bg-nebula">
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="#E9B44C" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
  </span>
);
const ICONS = { elements: "M7 2l5.5 10h-11z", majors: "M7 1.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11M7 1.5v11", climb: "M2 12L12 2M5 2h7v7", fall: "M2 2l10 10M12 5v7H5", number: "M4 1.5L3 12.5M10 1.5L9 12.5M1.5 5h11M1 9h11", reversed: "M3 5h8l-2.5-2.5M11 9H3l2.5 2.5", courts: "M4.5 5a2 2 0 1 0 0.01 0M1.5 12c0-2 1.5-3.5 3-3.5s3 1.5 3 3.5M9.5 5a2 2 0 1 0 0.01 0M8 8.7c.4-.1.9-.2 1.5-.2 1.5 0 3 1.5 3 3.5" } as const;

function noteText(n: SpreadNote, t: T): { title: string; text: string } {
  switch (n.kind) {
    case "elements": {
      const lead = n.lead ? t(EL[n.lead]) : "";
      const missing = n.missing ? t(EL[n.missing]) : "";
      const title = n.lead && n.missing ? t("app.spread.el_both", { lead, missing }) : n.lead ? t("app.spread.el_lead", { lead }) : t("app.spread.el_missing", { missing });
      const text = [n.lead ? t(`app.spread.lead_${n.lead}` as const) : "", n.missing ? t(`app.spread.missing_${n.missing}` as const) : ""].filter(Boolean).join(" ");
      return { title, text };
    }
    case "majors": return { title: t("app.spread.majors_title"), text: t("app.spread.majors_text", { n: String(n.n), total: String(n.total) }) };
    case "climb": return { title: t("app.spread.climb_title"), text: t("app.spread.climb_text") };
    case "fall": return { title: t("app.spread.fall_title"), text: t("app.spread.fall_text") };
    case "number": return { title: t("app.spread.number_title", { number: String(n.number) }), text: t(`app.spread.number_${n.number}` as "app.spread.number_1") };
    case "reversed": return { title: t("app.spread.reversed_title"), text: t("app.spread.reversed_text", { n: String(n.n), total: String(n.total) }) };
    case "courts": return { title: t("app.spread.courts_title"), text: t("app.spread.courts_text", { n: String(n.n) }) };
  }
}

/** The notes panel. Renders nothing when there's neither a story nor a note. */
export function SpreadNotes({ cards, mixed, story, t, hint }: { cards: readonly SpreadCard[]; mixed: boolean; story?: string | null; t: T; hint?: boolean }) {
  const { counts, notes } = cards.length >= 3 ? readSpread(cards, { mixed }) : { counts: null, notes: [] };
  if (!story && !notes.length) return null;
  const total = cards.length;
  return (
    <section aria-labelledby="spread-h" data-testid="spread-notes" className="panel flex flex-col gap-3 !border-gold/40 p-4 lg:p-5">
      <h2 id="spread-h" className="eyebrow">{t("app.spread.title")}</h2>
      {story ? <p className="m-0 text-[17px] leading-snug tracking-[-0.01em]">{story}</p> : null}
      {notes.map((n, i) => {
        const { title, text } = noteText(n, t);
        return (
          <div key={i} className="grid grid-cols-[28px_1fr] gap-2.5 border-t border-moon/10 pt-3">
            {icon(ICONS[n.kind])}
            <div className="flex min-w-0 flex-col gap-1">
              <h3 className="m-0 text-[15px] font-semibold">{title}</h3>
              <p className="m-0 text-sm leading-relaxed text-haze">{text}</p>
              {n.kind === "elements" && counts ? (
                <>
                  <div aria-hidden="true" className="mt-1 flex h-2 overflow-hidden rounded-full bg-nebula">
                    {ELEMENTS.map((e) => (counts[e] ? <span key={e} style={{ width: `${(counts[e] / total) * 100}%`, background: BAR[e] }} /> : null))}
                  </div>
                  <p className="m-0 text-xs text-haze">{ELEMENTS.map((e) => `${t(EL[e])} ${counts[e]}`).join(" · ")}</p>
                </>
              ) : null}
            </div>
          </div>
        );
      })}
      {hint ? <p className="m-0 text-xs text-muted">{t("app.spread.desk_hint")}</p> : null}
    </section>
  );
}

/** How a pair's two cards get along, in plain words (board 3). */
export function bondLine(majorId: string, minorId: string, t: T): string {
  const a = getCard(majorId).element;
  const b = getCard(minorId).element;
  return t(`app.spread.bond_${bond(a, b)}` as "app.spread.bond_same", { a: t(EL[a]), b: t(EL[b]) });
}

/** The take-away (boards 4 and 5): a question to sit with, an oracle card's affirmation, and a way into the notes. */
export function TakeAway({ question, affirmation, lens, signedIn, t }: { question?: string; affirmation?: string; lens?: string | null; signedIn: boolean; t: T }) {
  if (!question && !affirmation) return null;
  const write = () => {
    const box = document.getElementById("note") as HTMLTextAreaElement | null;
    if (!box) return;
    if (question && !box.value) box.placeholder = question;
    box.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
    box.focus({ preventScroll: true });
  };
  return (
    <section aria-labelledby="takeaway-h" data-testid="take-away" className="panel flex flex-col gap-3 border-t-2 border-t-accent p-4 lg:p-5">
      {affirmation ? (
        <>
          <h2 id="takeaway-h" className="m-0 font-mono text-[11px] uppercase tracking-[0.08em] text-gold">{t("app.reflect.say")}</h2>
          <p className="m-0 font-display text-[21px] leading-snug tracking-[-0.02em] text-gold">{affirmation}</p>
        </>
      ) : null}
      {question ? (
        <>
          {affirmation ? <h3 className="m-0 border-t border-moon/10 pt-3 font-mono text-[11px] font-normal uppercase tracking-[0.08em] text-muted">{t("app.reflect.ask")}</h3> : <h2 id="takeaway-h" className="eyebrow">{t("app.reflect.title")}</h2>}
          <p data-testid="reflect-question" className="m-0 text-lg leading-snug tracking-[-0.015em]">{question}</p>
          {lens ? <p className="m-0 text-sm text-muted">{lens}</p> : null}
        </>
      ) : null}
      {signedIn ? <button type="button" className="btn-ghost min-h-11 self-start px-5" onClick={write}>{t("app.reflect.write")}</button> : null}
    </section>
  );
}
