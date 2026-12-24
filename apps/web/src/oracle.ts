import type { OracleMeaning } from "@astro/meanings/oracle";
import type { ComponentType } from "react";
import { useEffect, useMemo, useState } from "react";
import { busy } from "./busy";
import { useSession } from "./session";
import { useHold } from "./Whole";

/**
 * Astro Oracle's faces and meanings (guidance card, spec 2026-12-09), each its own file, fetched only by a page that
 * shows a guidance card (like marseille.ts). Pages without one never download them.
 */
export interface Oracle {
  Face: ComponentType<{ id: string; size?: "lg" | "md" | "sm" | "xs"; locale?: "en" | "zh"; className?: string }>;
  /** A card's meaning in the page's language, with the owner's published wording on top. */
  meaning: (cardId: string) => OracleMeaning;
}
type Loaded = { Face: Oracle["Face"]; meaning: (id: string) => OracleMeaning; apply: (m: OracleMeaning, o: Readonly<Record<string, string>>) => OracleMeaning };

let all: Promise<Loaded> | null = null;
let loaded: Loaded | null = null;

function load(locale: "en" | "zh"): Promise<Loaded> {
  all ??= Promise.all([
    import("@astro/ui/oracle"),
    import("@astro/meanings/oracle"),
    locale === "zh" ? import("@astro/meanings/oracle/zh").then((m) => (id: string) => m.oracleMeaningIn(id, "zh")) : Promise.resolve(null)
  ]).then(([ui, en, zh]) => (loaded = { Face: ui.OracleFace, meaning: zh ?? en.oracleMeaning, apply: en.applyOracleOverrides }));
  return all;
}

/** The oracle files while `enabled`; null until they've loaded. A failed download goes to the route's error screen. */
export function useOracle(enabled: boolean): Oracle | null {
  const { locale, wording } = useSession();
  const [value, setValue] = useState<Loaded | null>(loaded);
  const [failed, setFailed] = useState<unknown>(null);
  useEffect(() => {
    if (!enabled || value) return;
    let live = true;
    busy.track(load(locale)).then(
      (v) => live && setValue(() => v),
      (e: unknown) => {
        all = null;
        if (live) setFailed(e ?? new Error("oracle"));
      }
    );
    return () => void (live = false);
  }, [enabled, value, locale]);
  const oracle = useMemo<Oracle | null>(() => (value ? { Face: value.Face, meaning: (id) => value.apply(value.meaning(id), wording.meanings) } : null), [value, wording.meanings]);
  useHold(enabled && !value);
  if (failed) throw failed;
  return enabled ? oracle : null;
}
