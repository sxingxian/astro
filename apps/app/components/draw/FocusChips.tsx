"use client";

import { useState } from "react";
import { useT } from "../CopyProvider";
import { postJson } from "@/lib/client";

export type Focus = "self" | "love" | "work" | "growth";
const FOCUSES: readonly Focus[] = ["self", "love", "work", "growth"];

/**
 * Today's focus (professional reader plan, Part 3, board 1): members choose the area a free draw is read for. Optional;
 * tapping the chosen one again clears it. Only the area is saved, never anything they type.
 */
export function FocusChips({ sessionId, initial }: { sessionId: string; initial: Focus | null }) {
  const t = useT();
  const [focus, setFocus] = useState<Focus | null>(initial);
  async function choose(f: Focus) {
    const next = focus === f ? null : f;
    const before = focus;
    setFocus(next);
    const res = await postJson("/api/draw/focus", { sessionId, focus: next });
    if (!res.ok) setFocus(before);
  }
  return (
    <div role="group" aria-labelledby="focus-h" data-testid="focus-chips" className="flex flex-wrap items-center justify-center gap-x-1 lg:justify-start">
      <p id="focus-h" className="m-0 mr-1 text-[15px] text-haze">{t("app.focus.label")} {t("app.focus.optional")}</p>
      <div className="-mx-1 flex">
        {FOCUSES.map((f) => (
          <button key={f} type="button" className="word-tab !px-2.5" aria-pressed={focus === f} onClick={() => void choose(f)}>{t(`app.focus.${f}`)}</button>
        ))}
      </div>
    </div>
  );
}
