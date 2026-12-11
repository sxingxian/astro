import { localDay } from "@astro/draw";
import { useEffect, useState } from "react";
import { localTimeZone } from "@/lib/client";
import { Loading } from "../data";
import { useSession, useTitle } from "../session";
import { BackToChat, Remember, TgFrame, TgGate, TgHeader } from "../tg/Frame";
import { tgPost, useTgSession } from "../tg/session";
import { secureStorage } from "../tg/telegram";
import { About, DayView, Disclaimer, SetupForm, type Profile, type Today } from "./Numbers";

// Numbers inside Telegram (a Metadosi bot's Mini App): the free number of the day and free pick. The birth date goes
// with each request and isn't stored by Astro; only the phone remembers it (Telegram's secure storage), when the person
// ticks Remember. Numbers stay on this page: never in chat messages, reminders or images (spec 2026-12-09-numbers §8).

const KEY = "astro_numbers_profile";

function readProfile(raw: string | null): Profile | null {
  if (!raw || raw.length > 500) return null;
  try {
    const p = JSON.parse(raw) as Partial<Profile>;
    const ok = typeof p.birth === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p.birth) && (p.calculateAs === "male" || p.calculateAs === "female")
      && (p.expression === null || (typeof p.expression === "number" && Number.isInteger(p.expression))) && typeof p.sounds === "boolean";
    return ok ? { birth: p.birth!, calculateAs: p.calculateAs!, expression: p.expression ?? null, sounds: p.sounds! } : null;
  } catch {
    return null;
  }
}

function NumbersView({ token }: { token: string }) {
  const { t } = useSession();
  const tz = localTimeZone();
  const today = localDay(new Date(), tz);
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [remember, setRemember] = useState(true);
  const [day, setDay] = useState<Today | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const canKeep = secureStorage.available();

  const load = async (p: Profile) => {
    setBusy(true);
    setError(null);
    const r = await tgPost<Today>("/api/tg/numbers/today", token, { ...p, understood: true, timeZone: tz });
    setBusy(false);
    if (r.status === 401) return void setExpired(true);
    if (!r.ok) return void setError(t(r.status === 400 ? "app.numbers.error_date" : "app.numbers.error_save"));
    setDay(r.data);
    setProfile(p);
    setEditing(false);
  };

  useEffect(() => {
    void secureStorage.get(KEY).then((raw) => {
      const p = readProfile(raw);
      setProfile(p);
      if (p) void load(p);
    });
    // Once, on opening the page.
  }, []);

  if (expired) {
    return (
      <>
        <p role="status" className="m-0 rounded-xl bg-accent/8 px-4 py-3 text-sm leading-relaxed text-moon">{t("app.tg.expired")}</p>
        <BackToChat />
      </>
    );
  }
  if (profile === undefined || (profile && !day && busy)) return <Loading />;

  const submit = (p: Profile) => {
    setNote(null);
    void secureStorage.set(KEY, remember && canKeep ? JSON.stringify(p) : null);
    void load(p);
  };
  const forget = () => {
    void secureStorage.set(KEY, null);
    setProfile(null);
    setDay(null);
    setNote(t("app.tg.forgotten"));
  };

  if (!profile || !day || editing) {
    return (
      <>
        <TgHeader eyebrow={t("app.numbers.eyebrow")} title={t("app.numbers.setup_title")} intro={t("app.numbers.setup_intro")} />
        {note ? <p role="status" className="m-0 rounded-xl bg-accent/8 px-4 py-3 text-sm text-moon">{note}</p> : null}
        <SetupForm
          initial={editing ? (profile ?? null) : null}
          today={today}
          busy={busy}
          error={error}
          onSubmit={submit}
          onCancel={editing ? () => setEditing(false) : undefined}
          adult
          privacy={t("app.tg.numbers_privacy")}
          submitLabel={t("app.tg.see_numbers")}
          extra={<Remember on={remember} onChange={setRemember} available={canKeep} />}
        />
        <About />
        <Disclaimer />
        <BackToChat />
      </>
    );
  }

  return (
    <>
      <TgHeader eyebrow={t("app.numbers.eyebrow")} title={t("app.numbers.title")} />
      <DayView data={day} />
      <About />
      <Disclaimer />
      <div className="flex flex-wrap gap-2 border-t border-nebula pt-5">
        <button type="button" onClick={() => setEditing(true)} className="btn-ghost">{t("app.tg.change")}</button>
        <button type="button" onClick={forget} className="btn-ghost">{t("app.tg.forget")}</button>
        <BackToChat />
      </div>
    </>
  );
}

export default function TgNumbers() {
  const { t, features } = useSession();
  useTitle(t("app.numbers.meta"));
  const state = useTgSession("numbers");
  return <TgFrame>{features?.numbers ? <TgGate state={state}>{(token) => <NumbersView token={token} />}</TgGate> : <TgGate state={{ status: "off" }}>{() => null}</TgGate>}</TgFrame>;
}
