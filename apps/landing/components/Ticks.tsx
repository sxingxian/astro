import type { ReactNode } from "react";

/** A list with blue ticks, used in the tarot, guidance and Zi Wei sections. */
export function Ticks({ items }: { items: readonly ReactNode[] }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0">
      {items.map((item, i) => (
        <li key={i} className="flex items-start gap-2.5 text-[15px] leading-normal text-[#CBD3E1]" data-anim="reveal">
          <svg className="mt-[3px] flex-none" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3 3 7-7" fill="none" stroke="#8CB2FF" strokeWidth="1.8" strokeLinecap="round" /></svg>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}
