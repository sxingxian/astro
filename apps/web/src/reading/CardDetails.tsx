import { correspondence, rootOf } from "@astro/cards";
import { useState } from "react";
import type { T } from "../session";

const EL = { fire: "app.card.fire", water: "app.card.water", air: "app.card.air", earth: "app.card.earth" } as const;

/** The rows of one card's details: element, number (with its root), astrology, or its court element and role. */
/** Marseille order: Justice is VIII and Strength XI. */
const MARSEILLE: Record<string, number> = { strength: 11, justice: 8 };

function rows(cardId: string, t: T, marseille: boolean): [string, string][] {
  const c = correspondence(cardId);
  if (marseille && MARSEILLE[cardId] !== undefined) c.number = { value: MARSEILLE[cardId]!, root: rootOf(MARSEILLE[cardId]!) };
  const out: [string, string][] = [[t("app.details.element"), t(EL[c.element])]];
  if (c.number) {
    const { value, root } = c.number;
    out.push([t("app.details.number"), `${value === root ? value : `${value} → ${root}`} · ${t(`app.details.num_${root}` as "app.details.num_0")}`]);
  }
  if (c.astrology) {
    const planet = c.astrology.planet ? t(`app.astro.${c.astrology.planet}`) : "";
    const sign = c.astrology.sign ? t(`app.astro.${c.astrology.sign}`) : "";
    out.push([t("app.details.astrology"), planet && sign ? t("app.details.in", { planet, sign }) : planet || sign]);
  }
  if (c.court) out.push([t("app.details.court"), `${t("app.details.of", { a: t(EL[c.court.element]), b: t(EL[c.element]) })} · ${t(`app.details.rank_${c.court.rank}`)}`]);
  return out;
}

/** "Card details" (professional reader plan, Part 4, board 6): traditional correspondences, folded away by default. */
export function CardDetails({ cardId, t, title, marseille = false }: { cardId: string; t: T; title?: string; marseille?: boolean }) {
  // Rendered only while open: a closed <details> still lays out its content in Chrome.
  const [open, setOpen] = useState(false);
  return (
    <details data-testid="card-details" className="text-sm" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer text-accent">{title ?? t("app.details.title")}</summary>
      {open ? (
        <>
      <dl className="m-0 mt-2.5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
        {rows(cardId, t, marseille).map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted">{k}</dt>
            <dd className="m-0">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="m-0 mt-2 text-xs text-muted">{t("app.details.tradition")}</p>
        </>
      ) : null}
    </details>
  );
}
