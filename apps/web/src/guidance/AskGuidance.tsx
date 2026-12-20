import type { GuidanceSeal } from "@astro/cards";
import type { T } from "../session";

/**
 * Ask's guidance card row (boards G5, W6), shown with Read with: Tarot + Oracle. AI readings: Theme, Advice or Both.
 * A chosen reader who reads oracle cards: One card (the reader decides its role) or Two cards (Both: the first drawn
 * is the Theme, the second the Advice). Any reader, or a tarot-only reader: "No guidance card" and why.
 */
export function AskGuidance({ t, mode, readerName, role, onRole }: {
  t: T;
  /** "ai"; "reader_first" (the reader picks the tarot, so the card is drawn straight after paying); "reader_last"; or why there's none. */
  mode: "ai" | "reader_first" | "reader_last" | "none_any" | "none_reader";
  readerName: string;
  /** A reader's "advice" stands for One card, "both" for Two cards. */
  role: GuidanceSeal;
  onRole: (r: GuidanceSeal) => void;
}) {
  if (mode === "none_any" || mode === "none_reader") {
    return (
      <div data-testid="ask-guidance" className="flex items-start gap-3 rounded-2xl border border-accent/15 bg-ink p-4">
        <span aria-hidden="true" className="h-10 w-[26px] flex-none rounded-[5px] border border-dashed border-gold/50 bg-[#0B1020]" />
        <span className="flex flex-col gap-0.5">
          <span className="text-[15px] font-semibold">{t("app.guidance.ask_none_title")}</span>
          <span className="text-[13px] leading-relaxed text-haze">{mode === "none_any" ? t("app.guidance.ask_none_any") : t("app.guidance.ask_none_reader", { name: readerName })}</span>
        </span>
      </div>
    );
  }
  const two = role === "both";
  const note =
    mode === "ai"
      ? t(role === "theme" ? "app.guidance.ask_ai_theme" : two ? "app.guidance.ask_ai_both" : "app.guidance.ask_ai_advice")
      : t(two ? "app.guidance.ask_reader_two" : mode === "reader_first" ? "app.guidance.ask_reader_first" : "app.guidance.ask_reader_last", { name: readerName });
  const options: { value: GuidanceSeal; label: string }[] =
    mode === "ai"
      ? [
          { value: "theme", label: t("app.guidance.theme") },
          { value: "advice", label: t("app.guidance.advice") },
          { value: "both", label: t("app.guidance.both") }
        ]
      : [
          { value: "advice", label: t("app.guidance.ask_one") },
          { value: "both", label: t("app.guidance.ask_two") }
        ];
  // A reader's One card covers any single role.
  const current = mode === "ai" ? role : two ? "both" : "advice";
  return (
    <div data-testid="ask-guidance" className="flex flex-col gap-3 rounded-2xl border border-accent/15 bg-ink p-4">
      <span className="flex items-center gap-3">
        <span aria-hidden="true" className="oracle-back block h-10 w-[26px] flex-none rounded-[5px]" />
        <span className="flex flex-col gap-0.5">
          <span id="ask-guidance-h" className="text-[15px] font-semibold">{t("app.guidance.ask_title")}</span>
          <span className="text-[13px] text-haze">{t("app.guidance.ask_sub")}</span>
        </span>
      </span>
      <div role="radiogroup" aria-label={t(mode === "ai" ? "app.guidance.role_label" : "app.guidance.count_label")} className={`glass grid gap-0.5 rounded-full p-[3px] ${options.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
        {options.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={o.value === current} onClick={() => onRole(o.value)} className={`min-h-10 rounded-full border-0 px-1 text-sm font-medium text-moon ${o.value === current ? "glass-lens" : "bg-transparent"}`}>
            {o.label}
          </button>
        ))}
      </div>
      <p className="m-0 text-[13px] leading-relaxed text-haze">{note}</p>
    </div>
  );
}
