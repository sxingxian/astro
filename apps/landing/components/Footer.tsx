import { wording, type Locale } from "@/content/copy";
import { linksFor } from "@/content/site";

export function Footer({ lang = "en" }: { lang?: Locale } = {}) {
  const { copy, version } = wording(lang);
  const links = linksFor(lang);
  return (
    <footer className="border-t border-accent/10">
      <div className="mx-auto flex max-w-[1280px] flex-wrap justify-between gap-6 px-5 py-12 text-[13px] text-muted sm:px-10">
        <p className="m-0"><span className="font-display text-xl text-moon">Astro</span> · {copy("landing.footer.disclaimer")}</p>
        <p className="m-0 flex flex-wrap gap-5">
          <a href="#promise">{copy("landing.footer.promise")}</a>
          <a href="#faq">{copy("landing.footer.faq")}</a>
          <a href={links.terms}>{copy("landing.footer.terms")}</a>
          <a href={links.privacy}>{copy("landing.footer.privacy")}</a>
          <span>{copy("landing.footer.copyright")}</span>
          {/* Which published wording this build carries, so a publish can be confirmed live. */}
          {version > 0 ? <span title="Wording version">{`v${version}`}</span> : null}
        </p>
      </div>
    </footer>
  );
}
