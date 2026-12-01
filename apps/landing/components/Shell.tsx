import type { ReactNode } from "react";
import { display, ui } from "@/app/fonts";
import { wording, type Locale } from "@/content/copy";

export { metadataFor } from "@/content/meta";

const HTML_LANG: Record<Locale, string> = { en: "en", zh: "zh-Hans" };

/** The page's <html>: its language, Astro's fonts (Chinese falls back to the phone's own), and the skip link. */
export function Shell({ lang, children }: { lang: Locale; children: ReactNode }) {
  const { copy } = wording(lang);
  return (
    <html lang={HTML_LANG[lang]} className={`${display.variable} ${ui.variable}`}>
      <body>
        <a className="skip-link" href="#main">{copy("landing.skip_link")}</a>
        <main id="main" tabIndex={-1} className="outline-none">
          {children}
        </main>
      </body>
    </html>
  );
}
