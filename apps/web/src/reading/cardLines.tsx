import type { ReactNode } from "react";
import type { describe } from "@/lib/draw/describe";
import type { T } from "../session";
import { CardDetails } from "./CardDetails";

/** What one card says at its place in a spread, line by line, for the wheel. */
export function cardLines(c: ReturnType<typeof describe>, place: string, t: T, marseille: boolean): ReactNode[] {
  return [
    <h2 key="name" className="wheel-name">{c.title}</h2>,
    <p key="place" className="m-0 text-haze">{place}</p>,
    <p key="summary" data-testid="meaning-summary" className="open-lead">{c.side.summary}</p>,
    <div key="body" className="flex flex-col gap-3">{c.side.body.map((p, k) => <p key={k} className="m-0 leading-relaxed text-haze">{p}</p>)}</div>,
    <CardDetails key="details" cardId={c.card.id} t={t} marseille={marseille} />
  ];
}
