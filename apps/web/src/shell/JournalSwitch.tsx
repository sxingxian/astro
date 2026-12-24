import { useSession } from "../session";

/** Readings or Patterns, as plain words beside the Journal's title. */
export function JournalSwitch({ current }: { current: "readings" | "patterns" }) {
  const { t } = useSession();
  return (
    <nav aria-label={t("app.journal.switch_label")} className="flex">
      <a href="/journal" aria-current={current === "readings" ? "page" : undefined} className="word-tab">{t("app.journal.readings")}</a>
      <a href="/journal/patterns" aria-current={current === "patterns" ? "page" : undefined} className="word-tab">{t("app.journal.patterns")}</a>
    </nav>
  );
}
