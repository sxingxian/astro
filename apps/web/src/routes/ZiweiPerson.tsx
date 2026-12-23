import { formatDate } from "@astro/copy/dates";
import type { StoredBirth, ZiweiChart } from "@astro/ziwei";
import { useId, useMemo, useState } from "react";
import { useParams } from "react-router";
import { postJson } from "@/lib/client";
import { ApiError } from "../api";
import { Failed, Loading, refreshData, useData } from "../data";
import { useSession, useTitle } from "../session";
import { BirthForm } from "../ziwei/BirthForm";
import { ChartGrid } from "../ziwei/ChartGrid";
import { chartFor, localToday, monthNow } from "../ziwei/compute";
import { RELATIONS, type Kept, type Relation } from "../ziwei/KeptCharts";
import { MonthReading } from "../ziwei/MonthReading";
import { Together } from "../ziwei/Together";

// Part 6, board R5: add, open, correct (first day) and delete a chart kept for someone else, with their permission.

/** Name, relationship and (when adding) the permission tick, around the birth details form. */
function PersonForm({ initial, adding, onDone, onCancel }: { initial?: Kept; adding: boolean; onDone: (id: string) => void; onCancel?: () => void }) {
  const { t } = useSession();
  const id = useId();
  const [label, setLabel] = useState(initial?.label ?? "");
  const [relation, setRelation] = useState<Relation>(initial?.relation ?? "parent");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (birth: StoredBirth) => {
    if (!label.trim()) return setError(t("app.chart.people_name"));
    if (adding && !consent) return setError(t("app.chart.people_consent_needed"));
    const built = chartFor(birth);
    if (!built) return setError(t("app.chart.error_date"));
    setBusy(true);
    setError(null);
    const body = { label: label.trim(), relation, birth, chart: built.chart, ...(adding ? { consent: true } : {}) };
    const res = adding ? await postJson<{ id?: string; error?: string }>("/api/ziwei/people", body) : await postJson<{ error?: string }>(`/api/ziwei/people/${initial!.id}`, body, {}, "PUT");
    setBusy(false);
    if (res.ok) {
      refreshData();
      return onDone(adding ? ((res.data as { id?: string }).id ?? "") : initial!.id);
    }
    const code = res.data.error;
    setError(t(code === "people_full" ? "app.chart.people_full" : code === "people_adds" ? "app.chart.people_adds" : code === "person_locked" ? "app.chart.people_locked" : "app.chart.people_error"));
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="field">
        <label htmlFor={`${id}-name`}>{t("app.chart.people_name")}</label>
        <input id={`${id}-name`} className="input" maxLength={40} autoComplete="off" value={label} onChange={(e) => (setLabel(e.target.value), setError(null))} aria-describedby={`${id}-name-note`} />
        <span id={`${id}-name-note`} className="text-xs text-muted">{t("app.chart.people_name_note")}</span>
      </div>
      <div className="field">
        <label htmlFor={`${id}-rel`}>{t("app.chart.people_relation")}</label>
        <select id={`${id}-rel`} className="input" value={relation} onChange={(e) => setRelation(e.target.value as Relation)}>
          {RELATIONS.map((r) => (
            <option key={r} value={r}>{t(`app.chart.rel_${r}`)}</option>
          ))}
        </select>
      </div>
      <BirthForm
        initial={initial?.birth}
        submitLabel={t("app.chart.people_save")}
        note={t("app.chart.people_privacy")}
        busy={busy}
        error={error}
        onSubmit={(b) => void save(b)}
        onCancel={onCancel}
        extra={
          adding ? (
            <label className="flex items-start gap-3 text-[14px] leading-relaxed">
              <input type="checkbox" required checked={consent} onChange={(e) => (setConsent(e.target.checked), setError(null))} className="mt-1 size-5 flex-none accent-[var(--color-accent)]" />
              <span>{t("app.chart.people_consent")}</span>
            </label>
          ) : null
        }
      />
    </div>
  );
}

export default function ZiweiPerson() {
  const { t, user } = useSession();
  const params = useParams();
  // /chart/people/new is its own route, so it carries no :id.
  const adding = !params.id;
  useTitle(t(adding ? "app.chart.people_new_title" : "app.chart.people_meta"));
  const { data, error } = useData<{ people: Kept[] }>(user ? "/api/ziwei/people" : null);
  // Your own chart, for Together (合盘). Missing: Together asks you to save it first.
  const { data: me } = useData<{ profile: { chart: ZiweiChart } | null }>(user && !adding ? "/api/ziwei/me" : null);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const person = data?.people.find((p) => p.id === params.id) ?? null;
  const month = useMemo(() => {
    try {
      return person ? monthNow(person.chart, localToday(user?.timeZone ?? "UTC")) : null;
    } catch {
      return null;
    }
  }, [person, user?.timeZone]);

  if (!user) {
    return (
      <div data-page className="flex page-narrow flex-col gap-3">
        <h1 className="m-0 text-[19px] font-semibold">{t("app.chart.signup_title")}</h1>
        <p className="m-0 text-sm text-haze">{t("app.chart.signup_body")}</p>
        <a href="/sign-up" className="btn-primary self-start px-6">{t("app.chart.signup")}</a>
      </div>
    );
  }
  if (error) return <Failed error={error} />;
  if (!data) return <Loading />;

  if (adding) {
    return (
      <div data-page className="flex page-narrow flex-col gap-5">
        <h1 className="m-0 font-display text-3xl font-medium">{t("app.chart.people_new_title")}</h1>
        <PersonForm adding onDone={(id) => window.location.assign(`/chart/people/${id}`)} onCancel={() => window.location.assign("/chart")} />
      </div>
    );
  }
  if (!person) return <Failed error={new ApiError(404, "not_found")} />;

  const remove = async () => {
    setBusy(true);
    const res = await postJson(`/api/ziwei/people/${person.id}`, {}, {}, "DELETE");
    setBusy(false);
    if (res.ok) {
      refreshData();
      window.location.assign("/chart");
    }
  };

  if (editing) {
    return (
      <div data-page className="flex page-narrow flex-col gap-5">
        <h1 className="m-0 font-display text-3xl font-medium">{t("app.chart.people_chart_title", { name: person.label })}</h1>
        <PersonForm initial={person} adding={false} onDone={() => setEditing(false)} onCancel={() => setEditing(false)} />
      </div>
    );
  }

  return (
    <div data-page className="flex flex-col gap-6">
      <div className="flex page-narrow flex-col gap-1.5">
        <p className="eyebrow text-accent">{t(`app.chart.rel_${person.relation}`)}</p>
        <h1 className="m-0 font-display text-4xl font-medium">{t("app.chart.people_chart_title", { name: person.label })}</h1>
      </div>
      <ChartGrid chart={person.chart} now={month?.timing ?? null} owner={{ firstName: null, sunTime: person.birth.time.kind === "clock" }} />
      {me ? <Together me={me.profile?.chart ?? null} them={person.chart} name={person.label} relation={person.relation} personId={person.id} /> : null}
      <a href={`/chart/year?person=${person.id}`} className="page-narrow flex items-center justify-between gap-3 rounded-[18px] border border-nebula bg-ink p-4 text-moon no-underline">
        <span className="text-[16px] font-semibold">{t("app.chart.people_year")}</span>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="flex-none text-accent"><path d="m9 6 6 6-6 6" /></svg>
      </a>
      {month ? <div className="page-narrow"><MonthReading chart={person.chart} month={month} share={false} /></div> : null}
      <div className="flex page-narrow flex-col gap-3 border-t border-nebula pt-5">
        <p className="m-0 text-[13px] leading-relaxed text-haze">
          {person.editableUntil ? t("app.chart.people_edit_until", { time: formatDate(person.editableUntil, user.timeZone, t.locale) }) : t("app.chart.people_locked")}
        </p>
        <div className="flex flex-wrap gap-2">
          {person.editableUntil ? <button type="button" onClick={() => setEditing(true)} className="btn-ghost">{t("app.chart.people_edit")}</button> : null}
          {deleting ? null : <button type="button" onClick={() => setDeleting(true)} className="btn-ghost border-error/60 text-error">{t("app.chart.people_delete")}</button>}
        </div>
        {deleting ? (
          <div role="alertdialog" aria-labelledby="zp-del" className="flex flex-col gap-3 rounded-2xl border border-error/40 bg-ink p-4">
            <p id="zp-del" className="m-0 text-sm leading-relaxed">{t("app.chart.people_delete_confirm", { name: person.label })}</p>
            <div className="flex gap-2">
              <button type="button" disabled={busy} onClick={() => void remove()} className="btn-primary flex-1 bg-error">{t("app.chart.people_delete_yes")}</button>
              <button type="button" onClick={() => setDeleting(false)} className="btn-ghost flex-1">{t("app.chart.cancel")}</button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
