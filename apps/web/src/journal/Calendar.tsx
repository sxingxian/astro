import { getCard } from "@astro/cards";
import { formatDate, weekdayOf } from "@astro/copy/dates";
import type { JournalEntry } from "@astro/app-core/journal";
import { glyphFor } from "@astro/ui";
import { useSession } from "../session";
import { monthDays } from "./calendar";

/** A day's first card, small: a tarot card's own mark on its face, an oracle card's back, or the chart for Zi Wei. */
function Mini({ it }: { it: JournalEntry }) {
  if ("ziwei" in it)
    return (
      <span className="cal-card cal-chart">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3h18v18H3zM3 9h18M3 15h18M9 3v6M15 3v6M9 15v6M15 15v6" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>
      </span>
    );
  const card = it.spread.startsWith("oracle") ? null : it.cards[0];
  if (!card) return <span className="cal-card oracle-back" />;
  return (
    <span className="cal-card card-face">
      <svg viewBox="0 0 64 60" aria-hidden="true" style={card.reversed ? { transform: "rotate(180deg)" } : undefined}>
        <path d={glyphFor(card.id, getCard(card.id).suit)} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

/** One month of the Journal: each day with something in it shows its card, and tapping it lists that day. */
export function Calendar({ month, today, items, day, onDay }: { month: string; today: string; items: JournalEntry[]; day: string | null; onDay: (day: string | null) => void }) {
  const { t } = useSession();
  const { before, days } = monthDays(month);
  const by = new Map<string, JournalEntry[]>();
  for (const it of items) by.set(it.localDay, [...(by.get(it.localDay) ?? []), it]);
  return (
    <div className="cal">
      {/* 1 to 7 January 2024: a Monday to a Sunday. */}
      {[1, 2, 3, 4, 5, 6, 7].map((d) => <span key={d} aria-hidden="true" className="cal-head">{weekdayOf(new Date(Date.UTC(2024, 0, d)), "UTC", t.locale, true)}</span>)}
      {before ? <span aria-hidden="true" style={{ gridColumn: `span ${before}` }} /> : null}
      {days.map((d) => {
        const list = by.get(d);
        const n = Number(d.slice(8));
        if (!list) return <span key={d} className="cal-day" data-today={d === today || undefined}><span>{n}</span></span>;
        const first = list.find((it) => !("ziwei" in it)) ?? list[0]!; // a card before a chart
        return (
          <button key={d} type="button" className="cal-day" data-today={d === today || undefined} data-more={list.length > 1 || undefined} aria-pressed={d === day} aria-label={t(list.length === 1 ? "app.journal.day_one" : "app.journal.day_many", { date: formatDate(d, "UTC", t.locale), n: String(list.length) })} onClick={() => onDay(d === day ? null : d)}>
            <span>{n}</span>
            <Mini it={first} />
          </button>
        );
      })}
    </div>
  );
}
