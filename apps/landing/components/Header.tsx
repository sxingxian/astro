import { wording, type Locale } from "@/content/copy";
import { linksFor, PAGES } from "@/content/site";
import { AstroMark } from "@astro/ui";

export function Header({ lang = "en" }: { lang?: Locale } = {}) {
  const { copy } = wording(lang);
  const links = linksFor(lang);
  return (
    <header className="absolute inset-x-0 top-0 z-20">
      <nav aria-label={copy("landing.header.nav_label")} className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-4 px-5 py-6 sm:px-10" data-anim="hero-intro">
        <a href="#top" className="flex items-center gap-2.5 text-moon no-underline">
          <AstroMark size={24} />
          <span className="font-display text-[26px] font-semibold lowercase tracking-[-0.03em]">Astro</span>
        </a>
        <div className="flex items-center gap-3">
          {/* The other language's page, named in itself. */}
          <a href={PAGES[lang === "zh" ? "en" : "zh"]} hrefLang={lang === "zh" ? "en" : "zh-Hans"} lang={lang === "zh" ? "en" : "zh-Hans"} className="flex min-h-11 items-center px-2 text-sm text-haze no-underline hover:text-moon">
            {lang === "zh" ? "English" : "中文"}
          </a>
          <a href={links.signIn} className="flex min-h-11 items-center px-2 text-sm text-haze no-underline hover:text-moon">{copy("landing.header.sign_in")}</a>
          <a href={links.today} className="btn-primary hidden min-h-11 px-5 text-sm sm:inline-flex">{copy("landing.header.cta")}</a>
        </div>
      </nav>
    </header>
  );
}
