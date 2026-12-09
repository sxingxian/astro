import { wording, type Locale } from "@/content/copy";
import { linksFor, pageHref, SERVICES, type PageId } from "@/content/site";

const NAV_KEY = { tarot: "landing.header.nav_tarot", guide: "landing.header.nav_guidance", ziwei: "landing.header.nav_ziwei" } as const;

export function Footer({ lang = "en", page = "home" }: { lang?: Locale; page?: PageId } = {}) {
  const { copy, version } = wording(lang);
  const links = linksFor(lang);
  const home = page === "home" ? "" : pageHref("home", lang);
  const other = lang === "zh" ? "en" : "zh";
  return (
    <footer className="border-t border-accent/10">
      <div className="mx-auto grid max-w-[1184px] gap-8 px-5 py-12 text-sm text-muted sm:grid-cols-2 sm:px-10 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="flex flex-col gap-2.5">
          <span className="font-display text-lg font-semibold lowercase text-moon">Astro</span>
          <span className="leading-relaxed">{copy("landing.footer.disclaimer")}</span>
          <span>
            {copy("landing.footer.copyright")}
            {/* Which published wording this build carries, so a publish can be confirmed live. */}
            {version > 0 ? <span title="Wording version">{` · v${version}`}</span> : null}
          </span>
        </div>
        <nav aria-label={copy("landing.footer.read")} className="flex flex-col gap-1">
          <span className="chapter mb-1">{copy("landing.footer.read")}</span>
          {SERVICES.map((s) => <a key={s} href={pageHref(s, lang)} className="flex min-h-11 items-center">{copy(NAV_KEY[s])}</a>)}
        </nav>
        <nav aria-label={copy("landing.footer.about")} className="flex flex-col gap-1">
          <span className="chapter mb-1">{copy("landing.footer.about")}</span>
          <a href={`${home}#promise`} className="flex min-h-11 items-center">{copy("landing.footer.promise")}</a>
          <a href={`${home}#faq`} className="flex min-h-11 items-center">{copy("landing.footer.faq")}</a>
          <a href={pageHref(page, other)} hrefLang={other === "zh" ? "zh-Hans" : "en"} lang={other === "zh" ? "zh-Hans" : "en"} className="flex min-h-11 items-center">{other === "zh" ? "中文" : "English"}</a>
        </nav>
        <nav aria-label={copy("landing.footer.legal")} className="flex flex-col gap-1">
          <span className="chapter mb-1">{copy("landing.footer.legal")}</span>
          <a href={links.terms} className="flex min-h-11 items-center">{copy("landing.footer.terms")}</a>
          <a href={links.privacy} className="flex min-h-11 items-center">{copy("landing.footer.privacy")}</a>
        </nav>
      </div>
    </footer>
  );
}
