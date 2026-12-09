import { postJson } from "@/lib/client";
import { useState } from "react";
import { Failed, Loading, refreshData, useData } from "../data";
import { useSession, useTitle } from "../session";
import type { DeskData } from "./Desk";

const FOCUS = ["love", "career", "growth", "family", "spiritual", "general"] as const;

/** The reader's public profile: name, bio and up to 3 focus tags. Changes wait for the owner's approval. */
export default function DeskProfilePage() {
  const { t } = useSession();
  useTitle(t("app.desk.profile_meta"));
  const { data, error } = useData<DeskData>("/api/desk");
  if (error) return <Failed error={error} />;
  if (!data) return <Loading />;
  return <ProfileForm data={data} />;
}

function ProfileForm({ data }: { data: DeskData }) {
  const { t, features } = useSession();
  const p = data.profile;
  const [name, setName] = useState(p?.pending?.displayName ?? p?.displayName ?? "");
  const [bio, setBio] = useState(p?.pending?.bio ?? p?.bio ?? "");
  const [focus, setFocus] = useState<string[]>(p?.pending?.focus ?? p?.focus ?? []);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<"saved" | "contact" | "failed" | null>(null);
  const valid = name.trim().length >= 2 && name.trim().length <= 40 && bio.length <= 300;
  const toggle = (f: string) => setFocus((cur) => (cur.includes(f) ? cur.filter((x) => x !== f) : cur.length < 3 ? [...cur, f] : cur));
  async function save() {
    setBusy(true);
    setState(null);
    const res = await postJson("/api/desk/profile", { displayName: name.trim(), bio: bio.trim(), focus }, {}, "PUT");
    setBusy(false);
    if (res.ok) return setState("saved"), refreshData();
    setState((res.data as { error?: string }).error === "contact_details" ? "contact" : "failed");
  }
  return (
    <div data-page className="flex max-w-xl flex-col gap-6">
      <div className="flex flex-col gap-2">
        <a href="/desk" className="hidden text-sm lg:inline">← {t("app.desk.back")}</a>
        <h1 className="m-0 font-display text-4xl font-medium">{t("app.desk.profile_title")}</h1>
        <p className="m-0 text-sm leading-relaxed text-haze">{t("app.desk.profile_note")}</p>
      </div>
      {p?.pending ? <p role="status" className="m-0 rounded-xl border border-accent/30 bg-accent/10 px-4 py-3 text-sm">{t("app.desk.profile_waiting")}</p> : null}
      <form className="panel flex flex-col gap-5 p-5" onSubmit={(e) => (e.preventDefault(), void save())}>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="pf-name" className="text-sm font-medium text-haze">{t("app.desk.name")}</label>
          <input id="pf-name" className="input" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} aria-describedby="pf-name-hint" />
          <span id="pf-name-hint" className="text-xs text-muted">{t("app.desk.name_hint")}</span>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="pf-bio" className="text-sm font-medium text-haze">{t("app.desk.bio")}</label>
          <textarea id="pf-bio" className="input min-h-28 resize-none" maxLength={300} value={bio} onChange={(e) => setBio(e.target.value)} />
          <span className="text-right text-xs text-muted">{t("app.desk.count", { n: String(bio.length), max: "300" })}</span>
        </div>
        <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
          <legend className="mb-2 p-0 text-sm font-medium text-haze">{t("app.desk.focus")}</legend>
          <div className="flex flex-wrap gap-2">
            {FOCUS.map((f) => (
              <button key={f} type="button" aria-pressed={focus.includes(f)} onClick={() => toggle(f)} className={`min-h-11 rounded-full border px-3.5 text-sm ${focus.includes(f) ? "border-accent bg-accent text-night" : "border-accent/25 text-haze"}`}>
                {t(`app.reader.focus_${f}`)}
              </button>
            ))}
          </div>
        </fieldset>
        {state ? (
          <p role={state === "saved" ? "status" : "alert"} className={`m-0 text-sm ${state === "saved" ? "text-ok" : "text-error"}`}>
            {state === "saved" ? t("app.desk.profile_saved") : state === "contact" ? t("app.desk.profile_contact") : t("app.common.went_wrong")}
          </p>
        ) : null}
        <button type="submit" className="btn-primary" disabled={busy || !valid} aria-busy={busy || undefined}>{t("app.desk.profile_save")}</button>
      </form>
      {p ? <Languages initial={p.languages} /> : null}
      {p ? <ReadsOracle initial={p.readsOracle ?? false} /> : null}
      {p && features?.ziwei ? <ReadsZiwei initial={p.readsZiwei ? (p.ziweiApproved ? "approved" : "waiting") : "off"} /> : null}
    </div>
  );
}

const LANGUAGES = [
  { id: "en", name: "English", lang: "en" },
  { id: "zh", name: "中文", lang: "zh-Hans" }
] as const;

/** The languages a reader reads in: saved on each tap (no approval), shown on their card in Ask. */
function Languages({ initial }: { initial: string[] }) {
  const { t } = useSession();
  const [chosen, setChosen] = useState<string[]>(initial.length ? initial : ["en"]);
  const [state, setState] = useState<"saved" | "one" | "failed" | null>(null);
  const [busy, setBusy] = useState(false);
  async function toggle(id: string) {
    const next = chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id];
    if (!next.length) return setState("one");
    setBusy(true);
    setState(null);
    const res = await postJson("/api/desk/languages", { languages: next }, {}, "PUT");
    setBusy(false);
    if (!res.ok) return setState("failed");
    setChosen(next);
    setState("saved");
  }
  return (
    <fieldset className="panel m-0 flex min-w-0 flex-col gap-3 p-5">
      <legend className="float-left mb-1 p-0 text-sm font-medium text-haze">{t("app.desk.languages")}</legend>
      <div className="flex flex-wrap gap-2">
        {LANGUAGES.map((l) => (
          <button key={l.id} type="button" lang={l.lang} aria-pressed={chosen.includes(l.id)} disabled={busy} onClick={() => void toggle(l.id)} className={`min-h-11 rounded-full border px-3.5 text-sm ${chosen.includes(l.id) ? "border-accent bg-accent text-night" : "border-accent/25 text-haze"}`}>
            {l.name}
          </button>
        ))}
      </div>
      <span className="text-xs text-muted">{t("app.desk.languages_note")}</span>
      {state ? (
        <p role={state === "saved" ? "status" : "alert"} className={`m-0 text-sm ${state === "saved" ? "text-ok" : "text-error"}`}>
          {state === "saved" ? t("app.desk.languages_saved") : state === "one" ? t("app.desk.languages_one") : t("app.common.went_wrong")}
        </p>
      ) : null}
    </fieldset>
  );
}

/**
 * "I read oracle cards" (guidance card, spec 2026-12-09 §6.6, board G13): saved on each tap, like the languages. Only
 * readers with it on are offered requests that carry a guidance card.
 */
/** "I read Zi Wei Dou Shu": turning it on asks for approval; turning it off removes it (Zi Wei Part D). */
function ReadsZiwei({ initial }: { initial: "off" | "waiting" | "approved" }) {
  const { t } = useSession();
  const [state, setState] = useState(initial);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const on = state !== "off";
  async function toggle() {
    setBusy(true);
    setFailed(false);
    const res = await postJson("/api/desk/ziwei", { on: !on }, {}, "PUT");
    setBusy(false);
    if (!res.ok) return setFailed(true);
    setState(on ? "off" : "waiting");
  }
  return (
    <section aria-labelledby="ziwei-h" data-testid="reads-ziwei" className="panel flex flex-col gap-3 p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 id="ziwei-h" className="m-0 text-base font-semibold">{t("app.ziwei_reader.desk_title")}</h2>
        <button type="button" role="switch" aria-checked={on} aria-labelledby="ziwei-h" disabled={busy} onClick={() => void toggle()} className={`relative h-8 w-[52px] flex-none rounded-full border-0 ${on ? "bg-accent" : "bg-nebula"}`}>
          <span aria-hidden="true" className={`absolute top-[3px] size-[26px] rounded-full bg-moon shadow transition-[left] duration-200 ${on ? "left-[23px]" : "left-[3px]"}`} />
        </button>
      </div>
      <p className="m-0 text-sm leading-relaxed text-haze">{t("app.ziwei_reader.desk_note")}</p>
      {state !== "off" ? <p role="status" className={`m-0 text-sm ${state === "approved" ? "text-ok" : "text-accent"}`}>{t(state === "approved" ? "app.ziwei_reader.desk_approved" : "app.ziwei_reader.desk_waiting")}</p> : null}
      <p className="m-0 text-xs text-muted">{t("app.ziwei_reader.desk_off")}</p>
      {failed ? <p role="alert" className="m-0 text-sm text-error">{t("app.common.went_wrong")}</p> : null}
    </section>
  );
}

function ReadsOracle({ initial }: { initial: boolean }) {
  const { t } = useSession();
  const [on, setOn] = useState(initial);
  const [state, setState] = useState<"saved" | "failed" | null>(null);
  const [busy, setBusy] = useState(false);
  async function toggle() {
    setBusy(true);
    setState(null);
    const res = await postJson("/api/desk/oracle", { on: !on }, {}, "PUT");
    setBusy(false);
    if (!res.ok) return setState("failed");
    setOn(!on);
    setState("saved");
  }
  return (
    <section aria-labelledby="oracle-h" data-testid="reads-oracle" className="panel flex flex-col gap-3 p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 id="oracle-h" className="m-0 text-base font-semibold">{t("app.guidance.desk_title")}</h2>
        <button type="button" role="switch" aria-checked={on} aria-labelledby="oracle-h" disabled={busy} onClick={() => void toggle()} className={`relative h-8 w-[52px] flex-none rounded-full border-0 ${on ? "bg-accent" : "bg-nebula"}`}>
          <span aria-hidden="true" className={`absolute top-[3px] size-[26px] rounded-full bg-moon shadow transition-[left] duration-200 ${on ? "left-[23px]" : "left-[3px]"}`} />
        </button>
      </div>
      <p className="m-0 text-sm leading-relaxed text-haze">{t("app.guidance.desk_note")}</p>
      <p className="m-0 text-xs text-muted">{t("app.guidance.desk_keep")}</p>
      {state ? (
        <p role={state === "saved" ? "status" : "alert"} className={`m-0 text-sm ${state === "saved" ? "text-ok" : "text-error"}`}>
          {state === "saved" ? t(on ? "app.guidance.desk_saved_on" : "app.guidance.desk_saved_off") : t("app.common.went_wrong")}
        </p>
      ) : null}
    </section>
  );
}
