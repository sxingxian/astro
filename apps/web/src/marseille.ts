import type { Meaning } from "@astro/meanings";
import { useEffect, useState } from "react";
import { busy } from "./busy";
import { useSession } from "./session";
import { useHold } from "./Whole";

/**
 * Astro Marseille's line art and meanings, each its own file, fetched only by a page that shows a Marseille card,
 * before it renders (like chinese.ts). Astro-deck pages never download them (spec §8.4).
 */
export type MarseilleArt = Readonly<Record<string, string>>;
export interface Marseille {
  art: MarseilleArt;
  /** A card's Astro Marseille meaning in the page's language, before the owner's overrides. */
  meaning: (cardId: string) => Meaning;
}

// Each part is fetched once per page load; the page's language doesn't change without a reload.
let art: Promise<MarseilleArt> | null = null;
let all: Promise<Marseille> | null = null;
let loadedArt: MarseilleArt | null = null;
let loaded: Marseille | null = null;

function loadArt(): Promise<MarseilleArt> {
  art ??= import("@astro/ui/marseille").then((m) => (loadedArt = m.marseilleArt));
  return art;
}

function loadAll(locale: "en" | "zh"): Promise<Marseille> {
  all ??= Promise.all([
    loadArt(),
    locale === "zh"
      ? import("@astro/meanings/marseille/zh").then((m): Marseille["meaning"] => (id) => m.marseilleMeaningIn(id, "zh"))
      : import("@astro/meanings/marseille").then((m): Marseille["meaning"] => m.marseilleMeaning)
  ]).then(([a, meaning]) => (loaded = { art: a, meaning }));
  return all;
}

/**
 * Loads one part while `enabled`; null until it has. A failed download goes to the route's error screen, unless
 * `optional`: then it stays null and the page goes on without it.
 */
function useLoaded<T>(enabled: boolean, ready: T | null, load: () => Promise<T>, optional = false, wait = !optional): T | null {
  const [value, setValue] = useState<T | null>(ready);
  const [failed, setFailed] = useState<unknown>(null);
  useEffect(() => {
    if (!enabled || value) return;
    let live = true;
    busy.track(load()).then(
      (v) => live && setValue(() => v),
      (e: unknown) => {
        art = all = null; // the retry on the error screen fetches again
        if (live) setFailed(e ?? new Error("marseille"));
      }
    );
    return () => void (live = false);
  }, [enabled, value]); // `load` and `optional` are fixed for each caller
  useHold(wait && enabled && !value && !failed);
  if (failed && !optional) throw failed;
  return enabled ? value : null;
}

/**
 * Astro Marseille's art alone, or null until loaded. `optional` (Account's sample card): a failed download leaves it
 * null instead of showing the error screen, and the screen doesn't wait for it unless `wait` (Today's own card).
 */
export function useMarseilleArt(enabled: boolean, { optional = false, wait }: { optional?: boolean; wait?: boolean } = {}): MarseilleArt | null {
  return useLoaded(enabled, loadedArt, loadArt, optional, wait);
}

/** The art and meanings, for a reading whose deck `isMarseille`; null until both have loaded. */
export function useMarseille(enabled: boolean): Marseille | null {
  const { locale } = useSession();
  return useLoaded(enabled, loaded, () => loadAll(locale));
}
