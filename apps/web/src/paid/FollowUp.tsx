import type { PaidView } from "@astro/app-core/paid/checkout";
import { formatDate } from "@astro/copy/dates";
import { postJson } from "@/lib/client";
import { useState } from "react";
import { useSession } from "../session";

// Shared by tarot and Zi Wei reader readings (Zi Wei Part D2).
/** The one follow-up: ask it (within the window), wait for it, or read the answer. */
export function FollowUp({ view, name, onChange }: { view: { id: string; status: string; followUp: PaidView["followUp"] }; name: string; onChange: () => void }) {
  const { t, user } = useSession();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"support" | "contact" | "closed" | "failed" | null>(null);
  const f = view.followUp;
  if (!f) return null;
  const box = "panel flex flex-col gap-2.5 p-4";
  if (f.question)
    return (
      <section aria-labelledby="fu-h" className={box}>
        <h2 id="fu-h" className="m-0 text-base font-semibold">
          {t("app.paid.fu_asked")}
        </h2>
        <p className="m-0 whitespace-pre-line text-sm leading-relaxed text-moon">{f.question}</p>
        {f.answer ? (
          <>
            <h3 className="m-0 mt-2 text-sm font-semibold text-accent">{t("app.paid.fu_answer", { name })}</h3>
            <p className="m-0 whitespace-pre-line text-[15px] leading-relaxed text-[#D9E0EA]">{f.answer}</p>
          </>
        ) : (
          <p className="m-0 text-sm leading-relaxed text-haze">{t("app.paid.fu_waiting", { name })}</p>
        )}
      </section>
    );
  const open = view.status === "ready" && f.until !== null && new Date(f.until).getTime() > Date.now();
  if (!open) return <p className="m-0 text-sm text-muted">{t("app.paid.fu_closed")}</p>;
  async function send() {
    const q = text.trim();
    if (!q) return;
    setBusy(true);
    setError(null);
    const res = await postJson(`/api/ask/${encodeURIComponent(view.id)}/follow-up`, { question: q });
    setBusy(false);
    if (res.ok) return onChange();
    const code = (res.data as { error?: string }).error;
    setError(code === "support" ? "support" : code === "contact_details" ? "contact" : code === "closed" ? "closed" : "failed");
  }
  return (
    <form aria-labelledby="fu-h" className="flex flex-col gap-2.5 rounded-2xl border border-accent bg-ink p-4" onSubmit={(e) => (e.preventDefault(), void send())}>
      <h2 id="fu-h" className="m-0 text-base font-semibold">
        {t("app.paid.fu_title", { name })}
      </h2>
      <span className="text-[13px] leading-relaxed text-haze">{t("app.paid.fu_text", { date: formatDate(f.until!, user?.timeZone, t.locale) })}</span>
      <label htmlFor="fu-q" className="sr-only">
        {t("app.paid.fu_label")}
      </label>
      <textarea id="fu-q" className="input min-h-24 resize-none" rows={3} maxLength={500} placeholder={t("app.paid.fu_placeholder")} value={text} onChange={(e) => (setText(e.target.value), setError(null))} />
      {error ? (
        <p role="alert" className="m-0 text-sm text-error">
          {error === "support" ? t("app.paid.fu_support") : error === "contact" ? t("app.paid.fu_contact") : error === "closed" ? t("app.paid.fu_closed") : t("app.common.went_wrong")}
        </p>
      ) : null}
      <button type="submit" className="btn-primary" disabled={busy || !text.trim()} aria-busy={busy || undefined}>
        {t("app.paid.fu_send")}
      </button>
    </form>
  );
}
