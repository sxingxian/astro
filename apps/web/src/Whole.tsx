import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Loading } from "./data";

type Part = "main" | "extra";
const Hold = createContext<((part: Part) => () => void) | null>(null);

/**
 * Keeps the screen behind its placeholder while `on`. A "main" part always does; an "extra" one (a section that joins
 * once its data is in) only until the screen has first shown, so nothing blinks out later. False outside a screen.
 */
export function useHold(on: boolean, part: Part = "extra"): boolean {
  const hold = useContext(Hold);
  useLayoutEffect(() => (on && hold ? hold(part) : undefined), [on, hold, part]);
  return hold !== null;
}

/**
 * Shows a screen whole (owner, 24 Dec): never half of it with the rest still to come. While any part is missing, its
 * parts load out of sight and one placeholder stands in; they all appear in the same frame. They keep their size while
 * hidden, so anything measured from them is right.
 */
export function Whole({ children }: { children: ReactNode }) {
  const [waiting, setWaiting] = useState(false);
  const missing = useRef({ main: 0, extra: 0 });
  const shown = useRef(false);
  const hold = useCallback((part: Part) => {
    const n = missing.current;
    const settle = () => setWaiting(n.main > 0 || (n.extra > 0 && !shown.current));
    n[part]++;
    settle();
    return () => {
      n[part]--;
      settle();
    };
  }, []);
  // After the parts' own effects, in the same frame: a part that has just arrived may have brought more to wait for.
  useLayoutEffect(() => {
    if (!missing.current.main && !missing.current.extra) shown.current = true;
  });
  return (
    <div className={waiting ? "grid" : "contents"} data-whole={waiting ? undefined : ""}>
      {waiting ? <div className="min-w-0 [grid-area:1/1]"><Loading /></div> : null}
      <div className={waiting ? "invisible min-w-0 [grid-area:1/1]" : "contents"}>
        <Hold.Provider value={hold}>{children}</Hold.Provider>
      </div>
    </div>
  );
}
