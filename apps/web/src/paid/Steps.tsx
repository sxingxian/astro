import type { Locale } from "@astro/copy";
import { formatDate, weekdayOf } from "@astro/copy/dates";

// The progress of a paid reading, shared by tarot and Zi Wei readings (Zi Wei Part D2).
export type Step = { key: string; title: string; note: string; state: "done" | "now" | "flag" | "later" };

/** "Wed, 02 Dec 2026, 09:42" (or "2026年12月2日 星期三 09:42") in the person's time zone. */
export function when(iso: string, zone: string, locale: Locale = "en"): string {
  const d = new Date(iso);
  const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zone }).format(d);
  if (locale === "zh") return `${formatDate(iso, zone, "zh")} ${weekdayOf(d, zone, "zh")} ${time}`;
  const day = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: zone }).format(d);
  return `${day}, ${formatDate(iso, zone)}, ${time}`;
}
export const timeOf = (iso: string, zone: string) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zone }).format(new Date(iso));

export function Steps({ label, steps }: { label: string; steps: Step[] }) {
  return (
    <ol aria-label={label} className="m-0 flex list-none flex-col gap-4 rounded-[18px] border border-accent/15 bg-ink/85 p-5">
      {steps.map((st) => (
        <li key={st.key} className={`flex items-start gap-3.5 ${st.state === "later" ? "opacity-50" : ""}`} aria-current={st.state === "now" ? "step" : undefined}>
          <span aria-hidden="true" className={`flex size-8 flex-none items-center justify-center rounded-full ${st.state === "done" ? "bg-ok" : st.state === "now" ? "border-2 border-accent" : "border border-dashed border-muted"}`}>
            {st.state === "done" ? (
              <svg width="16" height="16" viewBox="0 0 24 24">
                <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#06080F" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            ) : null}
          </span>
          <span className="flex flex-col gap-0.5">
            <span className="text-[15px] font-medium">{st.title}</span>
            {st.note ? <span className="text-xs leading-snug text-muted">{st.note}</span> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Waiting for a reader, with them, or being checked (R2). Cancel while no reader has taken it. */
