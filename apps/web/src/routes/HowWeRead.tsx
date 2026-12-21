import { AstroMark } from "@astro/ui";
import { useSession, useTitle } from "../session";

/** How Astro reads (professional reader plan, Part 2, board 9): the rules every reading follows, in the app's copy. */
const RULES = ["decide", "fear", "you", "advice", "private", "checked"] as const;
/** An international directory of crisis and support lines. */
const HELP_URL = "https://findahelpline.com";

export default function HowWeRead() {
  const { t } = useSession();
  useTitle(t("app.how.meta"));
  return (
    <article data-page className="flex page-narrow flex-col gap-3">
      <AstroMark size={30} />
      <p className="eyebrow mt-2">{t("app.how.meta")}</p>
      <h1 className="m-0 font-display text-[clamp(2rem,8vw,2.75rem)] font-medium leading-tight">{t("app.how.title")}</h1>
      <p className="m-0 text-[15px] leading-relaxed text-haze">{t("app.how.intro")}</p>
      <ol className="m-0 mt-2 flex list-none flex-col p-0">
        {RULES.map((r) => (
          <li key={r} className="flex flex-col gap-1.5 border-t border-accent/10 py-4">
            <h2 className="m-0 font-display text-xl font-medium leading-snug">{t(`app.how.${r}_title`)}</h2>
            <p className="m-0 text-[15px] leading-relaxed text-haze">{t(`app.how.${r}_text`)}</p>
            {r === "advice" ? <a href={HELP_URL} target="_blank" rel="noopener noreferrer" className="self-start text-sm">{t("app.how.help_link")}</a> : null}
          </li>
        ))}
      </ol>
      <section aria-labelledby="how-asking" className="panel flex flex-col gap-2 p-5">
        <h2 id="how-asking" className="m-0 text-base font-semibold">{t("app.how.asking_title")}</h2>
        <p className="m-0 text-sm leading-relaxed text-haze">{t("app.how.asking_text")}</p>
      </section>
    </article>
  );
}
