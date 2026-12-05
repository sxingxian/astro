import type { ReactNode } from "react";
import { useLocale, useT } from "@/components/CopyProvider";

/** The reader guidelines document in a scrolling, keyboard-reachable box. In Chinese it says the text is English. */
export function GuidelinesBox({ label, children }: { label: string; children: ReactNode }) {
  const t = useT();
  const zh = useLocale() === "zh";
  return (
    <>
      {zh ? <p role="note" className="m-0 text-sm leading-relaxed text-haze">{t("app.legal.english_note")}</p> : null}
      <section aria-label={label} tabIndex={0} lang={zh ? "en-GB" : undefined} className="max-h-[320px] overflow-y-auto rounded-2xl border border-accent/20 bg-[rgba(14,20,36,.85)] p-5 text-sm focus:outline-2 focus:outline-accent">
        {children}
      </section>
    </>
  );
}
