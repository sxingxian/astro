"use client";

import { useState } from "react";
import type { ShareInput } from "@/lib/share/layout";
import { useT } from "../CopyProvider";
import { ShareSheet } from "./ShareSheet";

/** "Share this draw" (mockup "P5 · Share button"): opens the share sheet. `day` (YYYY-MM-DD) names the file. */
/** `className` replaces the default ghost button (the reading page uses tinted glass). */
export function ShareButton({ input, day, hasQuestion, hasLines, className }: { input: ShareInput; day: string; hasQuestion: boolean; hasLines: boolean; className?: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className ?? "btn-ghost w-full sm:w-auto sm:self-start"} onClick={() => setOpen(true)}>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5" fill="none" stroke={className ? "currentColor" : "#8CB2FF"} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" fill="none" stroke={className ? "currentColor" : "#8CB2FF"} strokeWidth="1.6" strokeLinecap="round" /></svg>
        {t("app.share.button")}
      </button>
      <ShareSheet open={open} input={input} fileName={`astro-${/^\d{4}-\d{2}-\d{2}$/.test(day) ? day : "draw"}.png`} hasQuestion={hasQuestion} hasLines={hasLines} pairs={input.positions.length > 1} onClose={() => setOpen(false)} />
    </>
  );
}
