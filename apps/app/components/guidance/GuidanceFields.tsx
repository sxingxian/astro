"use client";

import type { GuidanceRole } from "@astro/cards";
import { useT } from "../CopyProvider";

export interface TypedCard {
  role: GuidanceRole;
  deckName: string;
  cardName: string;
  message: string;
}

const LIMITS = { deckName: 60, cardName: 60, message: 280 } as const;

/** True when a typed oracle card can be saved: a name, and every field within its limit. */
export const typedCardOk = (c: TypedCard) => c.cardName.trim().length > 0 && c.deckName.trim().length <= LIMITS.deckName && c.cardName.trim().length <= LIMITS.cardName && c.message.trim().length <= LIMITS.message;

/** A typed card as the API takes it: empty fields left out. */
export const typedCardBody = (c: TypedCard) => ({
  role: c.role,
  cardName: c.cardName.trim(),
  ...(c.deckName.trim() ? { deckName: c.deckName.trim() } : {}),
  ...(c.message.trim() ? { message: c.message.trim() } : {})
});

/** Theme · Advice as a two-way switch (the guidance card's role on a log). */
export function RoleSwitch({ value, onChange, id }: { value: GuidanceRole; onChange: (r: GuidanceRole) => void; id: string }) {
  const t = useT();
  return (
    <div role="radiogroup" aria-label={t("app.guidance.role_label")} id={id} className="flex gap-1 rounded-full border border-accent/20 bg-ink p-1 lg:max-w-sm">
      {(["theme", "advice"] as const).map((r) => (
        <button key={r} type="button" role="radio" aria-checked={value === r} onClick={() => onChange(r)} className={`min-h-11 flex-1 rounded-full text-sm font-medium ${value === r ? "bg-[#16203A] text-moon" : "text-haze"}`}>
          {t(`app.guidance.${r}`)}
        </button>
      ))}
    </div>
  );
}

/**
 * An oracle card from the person's own deck (board G7): role, deck, card and its message in their own words. Astro
 * keeps only what's typed; nothing is pre-filled except the deck they last named.
 */
export function TypedCardFields({ value, onChange, idPrefix }: { value: TypedCard; onChange: (c: TypedCard) => void; idPrefix: string }) {
  const t = useT();
  const set = (patch: Partial<TypedCard>) => onChange({ ...value, ...patch });
  const optional = <span className="font-normal text-muted">{t("app.guidance.log_optional")}</span>;
  return (
    <div className="flex flex-col gap-3">
      <RoleSwitch value={value.role} onChange={(role) => set({ role })} id={`${idPrefix}-role`} />
      <div className="field">
        <label htmlFor={`${idPrefix}-deck`}>{t("app.guidance.log_deck")} {optional}</label>
        <input id={`${idPrefix}-deck`} className="input" maxLength={LIMITS.deckName} value={value.deckName} onChange={(e) => set({ deckName: e.target.value })} autoComplete="off" />
      </div>
      <div className="field">
        <label htmlFor={`${idPrefix}-card`}>{t("app.guidance.log_card")}</label>
        <input id={`${idPrefix}-card`} className="input" maxLength={LIMITS.cardName} value={value.cardName} onChange={(e) => set({ cardName: e.target.value })} autoComplete="off" required />
      </div>
      <div className="field">
        <label htmlFor={`${idPrefix}-words`}>{t("app.guidance.log_words")} {optional}</label>
        <textarea id={`${idPrefix}-words`} className="input min-h-[72px] resize-none py-2.5" rows={2} maxLength={LIMITS.message} value={value.message} onChange={(e) => set({ message: e.target.value })} />
      </div>
    </div>
  );
}
