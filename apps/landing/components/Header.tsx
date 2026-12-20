import { wording, type Locale } from "@/content/copy";
import { linksFor, pageHref, type PageId } from "@/content/site";
import { AstroMark } from "@astro/ui";

/** The top of every page: logo, the four ways to read, questions, the other language, sign in and Open Astro. */
export function Header({ lang = "en", page = "home" }: { lang?: Locale; page?: PageId } = {}) {
  const { copy } = wording(lang);
  const links = linksFor(lang);
  const other = lang === "zh" ? "en" : "zh";
  const otherTag = other === "zh" ? "zh-Hans" : "en";
  const nav = [
    { id: "tarot", href: pageHref("tarot", lang), label: copy("landing.header.nav_tarot") },
    { id: "oracle", href: pageHref("oracle", lang), label: copy("landing.header.nav_oracle") },
    { id: "guide", href: pageHref("guide", lang), label: copy("landing.header.nav_guidance") },
    { id: "ziwei", href: pageHref("ziwei", lang), label: copy("landing.header.nav_ziwei") },
    { id: "faq", href: page === "home" ? "#faq" : `${pageHref("home", lang)}#faq`, label: copy("landing.header.nav_faq") }
  ] as const;
  const navLinks = (className: string) =>
    nav.map((n) => (
      <li key={n.id}>
        <a href={n.href} aria-current={n.id === page ? "page" : undefined} className={className}>{n.label}</a>
      </li>
    ));
  const item = "flex min-h-11 items-center px-2.5 text-sm text-[#CBD3E1] no-underline hover:text-moon aria-[current=page]:text-moon";
  return (
    <header className="relative z-20 border-b border-accent/10">
      <nav aria-label={copy("landing.header.nav_label")} className="mx-auto flex max-w-[1280px] items-center justify-between gap-4 px-5 py-3 sm:px-10" data-anim="hero-intro">
        <a href={pageHref("home", lang)} className="flex min-h-11 items-center gap-2.5 text-moon no-underline">
          <AstroMark size={24} />
          <span className="font-display text-[22px] font-semibold lowercase tracking-[-0.03em]">Astro</span>
        </a>
        <ul className="m-0 hidden list-none gap-1 p-0 lg:flex">{navLinks(item)}</ul>
        <div className="flex items-center gap-1.5">
          {/* The same page in the other language, named in itself. */}
          <a href={pageHref(page, other)} hrefLang={otherTag} lang={otherTag} className="flex min-h-11 min-w-11 items-center justify-center px-2 text-sm text-haze no-underline hover:text-moon">
            {other === "en" ? "English" : "中文"}
          </a>
          <a href={links.signIn} className="hidden min-h-11 items-center px-2 text-sm text-haze no-underline hover:text-moon sm:flex">{copy("landing.header.sign_in")}</a>
          <a href={links.today} className="btn-primary hidden min-h-11 px-5 text-sm sm:inline-flex">{copy("landing.header.cta")}</a>
          {/* Phones: the same links in a plain disclosure, which opens without JavaScript. */}
          <details className="site-menu relative lg:hidden">
            <summary aria-label={copy("landing.header.menu")} className="flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center rounded-xl border border-accent/30 text-moon">
              <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M2 5h14M2 9h14M2 13h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
            </summary>
            <ul className="site-menu-panel m-0 list-none p-2">
              {navLinks(`${item} rounded-lg px-3`)}
              <li className="sm:hidden"><a href={links.signIn} className={`${item} rounded-lg px-3`}>{copy("landing.header.sign_in")}</a></li>
              <li className="sm:hidden"><a href={links.today} className={`${item} rounded-lg px-3 text-accent`}>{copy("landing.header.cta")}</a></li>
            </ul>
          </details>
        </div>
      </nav>
    </header>
  );
}
