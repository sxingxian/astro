import { wording, type Locale } from "@/content/copy";
import { serviceFaq } from "@/content/faq";
import { linksFor, pageHref, SERVICES, type ServiceId } from "@/content/site";
import { structuredDataJson } from "@/content/structured";
import { FaqList } from "./FaqList";
import { Footer } from "./Footer";
import { Header } from "./Header";
import { MotionProvider } from "./motion/MotionProvider";

/** What each table row costs: free, priced in the app, or the same price as without it (guidance cards). */
export const SERVICE_ROWS: Record<ServiceId, readonly ("free" | "priced" | "same")[]> = {
  tarot: ["free", "free", "free", "priced"],
  guide: ["free", "free", "same"],
  ziwei: ["free", "free", "priced", "priced"]
};

const HOW_COUNT = 5;

/**
 * A page for one way to read (/tarot/, /guidance-cards/, /zi-wei-dou-shu/, and the same under /zh/): what it is, what's
 * free and what costs, how Astro does it, questions, and links to the other two. Written for people arriving from a
 * search, so every word is on the page as text, from published wording.
 */
export function ServicePage({ service, lang }: { service: ServiceId; lang: Locale }) {
  const { copy } = wording(lang);
  const links = linksFor(lang);
  const k = `landing.page_${service}` as const;
  const t = (field: string) => copy(`${k}.${field}` as Parameters<typeof copy>[0]);
  const primary = service === "ziwei" ? { href: links.chart, label: copy("landing.hero.secondary") } : { href: links.today, label: copy("landing.hero.primary") };
  const secondary = service === "ziwei" ? links.chart : "#how";
  const price = { free: copy("landing.page.free"), priced: copy("landing.page.priced"), same: copy("landing.page.same_price") };
  return (
    <MotionProvider>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredDataJson(lang, service) }} />
      <div className="progress" data-anim="progress" aria-hidden="true" />
      <Header lang={lang} page={service} />
      <article className="mx-auto flex max-w-[880px] flex-col gap-14 px-5 pb-24 pt-12 sm:px-10">
        <div className="flex flex-col gap-5">
          <nav aria-label={copy("landing.page.breadcrumb")} className="font-mono text-xs text-muted">
            <a href={pageHref("home", lang)} className="text-haze">{copy("landing.page.home")}</a>
            <span aria-hidden="true"> / </span>
            <span aria-current="page">{copy(service === "tarot" ? "landing.header.nav_tarot" : service === "guide" ? "landing.header.nav_guidance" : "landing.header.nav_ziwei")}</span>
          </nav>
          <h1 className="m-0 text-[clamp(2.25rem,6vw,3.75rem)] font-semibold leading-[1.02] tracking-[-0.05em]">{t("h1")}</h1>
          <p className="m-0 text-[clamp(1.0625rem,1.8vw,1.1875rem)] leading-relaxed text-haze">{t("intro")}</p>
          <div className="flex flex-wrap gap-3">
            <a className="btn-primary" href={primary.href}>{primary.label}</a>
            <a className="btn-ghost" href={secondary}>{t("secondary")}</a>
          </div>
        </div>

        <section aria-labelledby="s-what" className="flex flex-col gap-4" data-anim="reveal">
          <h2 id="s-what" className="m-0 text-[clamp(1.75rem,4vw,2.25rem)] font-semibold tracking-[-0.04em]">{t("what_title")}</h2>
          <p className="m-0 text-[17px] leading-[1.7] text-haze">{t("what_body")}</p>
        </section>

        <section aria-labelledby="s-cost" className="flex flex-col gap-4" data-anim="reveal">
          <h2 id="s-cost" className="m-0 text-[clamp(1.75rem,4vw,2.25rem)] font-semibold tracking-[-0.04em]">{copy("landing.page.table_title")}</h2>
          {/* Wide tables scroll inside their own box on phones, never the page. */}
          <div className="overflow-x-auto">
            <table className="service-table">
              <thead>
                <tr><th scope="col">{copy("landing.page.table_what")}</th><th scope="col">{copy("landing.page.table_who")}</th><th scope="col">{copy("landing.page.table_price")}</th></tr>
              </thead>
              <tbody>
                {SERVICE_ROWS[service].map((kind, i) => (
                  <tr key={i}><td>{t(`row${i + 1}_what`)}</td><td>{t(`row${i + 1}_who`)}</td><td>{price[kind]}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section id="how" aria-labelledby="s-how" tabIndex={-1} className="panel flex flex-col gap-3.5 p-7" data-anim="reveal">
          <h2 id="s-how" className="m-0 text-2xl font-semibold tracking-[-0.03em]">{t("how_title")}</h2>
          <ul className="m-0 flex flex-col gap-2 pl-5 leading-relaxed text-[#CBD3E1]">
            {Array.from({ length: HOW_COUNT }, (_, i) => <li key={i}>{t(`how_${i + 1}`)}</li>)}
          </ul>
        </section>

        <section aria-labelledby="s-faq" className="flex flex-col gap-4">
          <h2 id="s-faq" className="m-0 text-[clamp(1.75rem,4vw,2.25rem)] font-semibold tracking-[-0.04em]">{t("faq_title")}</h2>
          <FaqList items={serviceFaq(service, lang)} />
        </section>

        <section aria-labelledby="s-also" className="flex flex-col gap-3.5" data-anim="reveal">
          <h2 id="s-also" className="m-0 text-2xl font-semibold tracking-[-0.03em]">{copy("landing.page.also")}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {SERVICES.filter((s) => s !== service).map((s) => (
              <a key={s} href={pageHref(s, lang)} className="panel lift flex min-h-11 flex-col gap-1.5 p-5 text-moon no-underline">
                <span className="chapter">{copy(s === "tarot" ? "landing.header.nav_tarot" : s === "guide" ? "landing.header.nav_guidance" : "landing.header.nav_ziwei")}</span>
                <span>{copy(`landing.page_${s}.also`)}</span>
              </a>
            ))}
          </div>
        </section>
      </article>
      <Footer lang={lang} page={service} />
    </MotionProvider>
  );
}
