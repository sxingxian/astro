"use client";

import { DATE_LAYERS, PERSONAL_LAYERS, POINT_MAX, POINT_MIN, SOUND_DIGITS, dateNumbers, personalNumbers, personalWeights, type CalculateAs, type DatePoints, type PersonalPoints, type PersonalResult } from "@astro/numbers";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { FormError } from "../FormError";
import { StepUpDialog } from "../StepUpDialog";
import { postJson } from "@/lib/client";
import type { VersionView, WeightsState } from "@/lib/numbers";

// Portal → Numbers (board N8): points per layer with a draft, publish and history, and a preview worked out here.

const PERSONAL_LABEL: Record<(typeof PERSONAL_LAYERS)[number], string> = {
  lifePath: "Life Path",
  personalDay: "Personal Day",
  expression: "Expression (name)",
  personalYear: "Personal Year",
  personalMonth: "Personal Month",
  birthDay: "Birth day",
  kuaOwn: "Kua element",
  kuaFeeder: "Element feeding it",
  kuaDrain: "Element it feeds",
  dayFeedsKua: "Day element feeds it",
  dayClashesKua: "Day element clashes with it",
  loShuMissing: "Lo Shu missing",
  taste: "Your taste: most points a person's marks give a digit (0–5; 0 = off)"
};
const DATE_LABEL: Record<(typeof DATE_LAYERS)[number], string> = {
  universalDay: "Universal Day",
  weekdayPlanet: "Weekday planet",
  universalMonth: "Universal Month",
  universalYear: "Universal Year",
  dayOfMonth: "Day of the month",
  stemElement: "Day stem's element",
  branchElement: "Day branch's element",
  feedsStem: "Element feeding the stem"
};
const MESSAGES: Record<string, string> = {
  no_changes: "The draft is the same as the live points: nothing to publish.",
  no_draft: "There's no saved draft to publish.",
  invalid_points: `Every point must be a whole number from ${POINT_MIN} to ${POINT_MAX}, and Your taste from 0 to ${POINT_MAX}.`
};
const PREVIEW_KEY = "portal-preview";

type Set = "personal" | "date";
type Draft = { personal: Record<string, string>; date: Record<string, string> };

const toDraft = (v: VersionView): Draft => {
  const flat = (p: PersonalPoints | DatePoints) => Object.fromEntries([...Object.entries(p).filter(([k]) => k !== "sounds").map(([k, n]) => [k, String(n)]), ...SOUND_DIGITS.map((d) => [`sound${d}`, String(p.sounds[d])])]);
  return { personal: flat(v.personal), date: flat(v.date) };
};
/** The typed values as points, or null if any isn't a whole number in range. */
function fromDraft(d: Draft): { personal: PersonalPoints; date: DatePoints } | null {
  const ok = (s: string | undefined) => /^-?\d$/.test((s ?? "").trim()) && Number(s) >= POINT_MIN && Number(s) <= POINT_MAX;
  const build = (vals: Record<string, string>, layers: readonly string[]) => {
    if (![...layers, ...SOUND_DIGITS.map((x) => `sound${x}`)].every((k) => ok(vals[k]) && (k !== "taste" || Number(vals[k]) >= 0))) return null;
    return { ...Object.fromEntries(layers.map((k) => [k, Number(vals[k])])), sounds: Object.fromEntries(SOUND_DIGITS.map((x) => [x, Number(vals[`sound${x}`])])) };
  };
  const personal = build(d.personal, PERSONAL_LAYERS);
  const date = build(d.date, DATE_LAYERS);
  return personal && date ? { personal: personal as PersonalPoints, date: date as DatePoints } : null;
}
/** Same points, whatever order the keys came back in (Postgres reorders jsonb keys). */
const same = (a: Draft, b: Draft) => (["personal", "date"] as const).every((set) => Object.keys(b[set]).every((k) => Number(a[set][k]) === Number(b[set][k])) && Object.keys(a[set]).length === Object.keys(b[set]).length);
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Singapore" });

function PointsTable({ set, live, draft, onChange }: { set: Set; live: VersionView; draft: Draft; onChange: (set: Set, key: string, value: string) => void }) {
  const labels: Record<string, string> = set === "personal" ? PERSONAL_LABEL : DATE_LABEL;
  const layers = set === "personal" ? PERSONAL_LAYERS : DATE_LAYERS;
  const liveOf = (k: string) => (k.startsWith("sound") ? live[set].sounds[k.slice(5) as (typeof SOUND_DIGITS)[number]] : (live[set] as unknown as Record<string, number>)[k]);
  const row = (k: string, label: string) => {
    const v = draft[set][k] ?? "";
    const changed = v.trim() !== String(liveOf(k));
    return (
      <tr key={k}>
        <th scope="row" className="text-left font-normal">{label}</th>
        <td data-label="Live" className="text-haze">{liveOf(k)}</td>
        <td data-label="Draft">
          <label className="sr-only" htmlFor={`${set}-${k}`}>{`${label}, draft points`}</label>
          <input id={`${set}-${k}`} inputMode="numeric" className={`input max-w-[84px] ${changed ? "border-accent" : ""}`} value={v} onChange={(e) => onChange(set, k, e.target.value)} />
        </td>
      </tr>
    );
  };
  return (
    <table className="data-table stack sm:min-w-[420px]">
      <thead><tr><th scope="col">Layer</th><th scope="col">Live</th><th scope="col">Draft</th></tr></thead>
      <tbody>
        {layers.map((k) => row(k, labels[k]!))}
        {SOUND_DIGITS.map((d) => row(`sound${d}`, `Cantonese sound of ${d}`))}
      </tbody>
    </table>
  );
}

/** Live and draft side by side for one test profile and date. Worked out in this browser; nothing is saved. */
function Preview({ live, draft }: { live: VersionView; draft: { personal: PersonalPoints; date: DatePoints } | null }) {
  const [birth, setBirth] = useState("1990-05-14");
  const [calculateAs, setCalculateAs] = useState<CalculateAs>("male");
  const [day, setDay] = useState(() => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Singapore" }));
  const [out, setOut] = useState<{ live: PersonalResult; draft: PersonalResult | null; dateLive: string; dateDraft: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useMemo(() => ({ birth, calculateAs, day }), [birth, calculateAs, day]);
  useEffect(() => {
    let stop = false;
    const profile = { birth: input.birth, calculateAs: input.calculateAs, expression: null, sounds: true };
    const run = async () => {
      const args = { userId: "preview", profile, today: input.day, key: PREVIEW_KEY };
      const top = async (p: DatePoints) => (await dateNumbers({ date: input.day, key: PREVIEW_KEY, weights: { ...p, sounds: { ...p.sounds }, jitter: 0.75 } })).fourDigit.map((x) => x.value).join(" · ");
      const [l, d, dl, dd] = await Promise.all([personalNumbers({ ...args, weights: personalWeights(live.personal) }), draft ? personalNumbers({ ...args, weights: personalWeights(draft.personal) }) : null, top(live.date), draft ? top(draft.date) : null]);
      if (!stop) setOut({ live: l, draft: d, dateLive: dl, dateDraft: dd });
    };
    run().then(() => setError(null), (e: unknown) => setError(e instanceof Error ? e.message : "Couldn't work it out."));
    return () => void (stop = true);
  }, [input, live, draft]);

  const col = (r: PersonalResult | null | undefined, date: string | null | undefined, label: string) => (
    <div className="flex min-w-0 flex-1 flex-col gap-2 rounded-xl border border-[rgba(140,178,255,0.16)] p-3">
      <h3 className="m-0 text-sm font-semibold">{label}</h3>
      {r ? (
        <dl className="m-0 flex flex-col gap-1.5 text-sm">
          <div><dt className="text-xs text-muted">Digit points 0–9</dt><dd className="m-0 font-mono">{r.digits.map((d) => d.score).join(" ")}</dd></div>
          <div><dt className="text-xs text-muted">Number of the day</dt><dd className="m-0 font-mono">{r.numberOfTheDay}</dd></div>
          <div><dt className="text-xs text-muted">4-digit top 5</dt><dd className="m-0 font-mono">{r.fourDigit.map((x) => x.value).join(" · ")}</dd></div>
          <div><dt className="text-xs text-muted">Set #1</dt><dd className="m-0 font-mono">{r.sets[0]!.main.join(" ")} + {r.sets[0]!.extra}</dd></div>
          <div><dt className="text-xs text-muted">Numbers for the date, 4-digit</dt><dd className="m-0 font-mono">{date}</dd></div>
        </dl>
      ) : (
        <p className="m-0 text-sm text-muted">{label === "Draft" ? "Fix the draft's points to see it." : "Working it out…"}</p>
      )}
    </div>
  );

  return (
    <section className="panel flex flex-col gap-4 p-5" aria-labelledby="pv-h">
      <div className="flex flex-col gap-1">
        <h2 id="pv-h" className="m-0 text-base font-semibold">Preview</h2>
        <p className="m-0 text-sm text-haze">A test profile, worked out in this browser with the points as typed. Nothing is saved. The app uses a secret key to break ties, so its exact picks can differ where scores are equal.</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <div className="field"><label htmlFor="pv-birth">Date of birth</label><input id="pv-birth" type="date" className="input" value={birth} onChange={(e) => setBirth(e.target.value)} /></div>
        <div className="field">
          <label htmlFor="pv-as">Calculate as</label>
          <select id="pv-as" className="input" value={calculateAs} onChange={(e) => setCalculateAs(e.target.value as CalculateAs)}><option value="male">Male</option><option value="female">Female</option></select>
        </div>
        <div className="field"><label htmlFor="pv-day">Day</label><input id="pv-day" type="date" className="input" value={day} onChange={(e) => setDay(e.target.value)} /></div>
      </div>
      <FormError message={error} />
      <div aria-live="polite" className="flex flex-col gap-3 sm:flex-row">
        {col(out?.live, out?.dateLive, `Live (v${live.version})`)}
        {col(draft ? out?.draft : null, out?.dateDraft, "Draft")}
      </div>
    </section>
  );
}

export function NumbersClient({ initial, on }: { initial: WeightsState; on: boolean }) {
  const [state, setState] = useState(initial);
  const [draft, setDraft] = useState<Draft>(() => toDraft(initial.draft ?? initial.live));
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const points = fromDraft(draft);
  const live = toDraft(state.live);
  const saved = state.draft ? toDraft(state.draft) : null;
  const unsaved = !!points && !same(draft, saved ?? live);
  const publishable = !!saved && !unsaved && !same(saved, live);

  const send = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    const res = await postJson<WeightsState>("/api/numbers", body);
    setBusy(false);
    if (!res.ok) return res.data.error ?? "failed";
    setState(res.data);
    setDraft(toDraft(res.data.draft ?? res.data.live));
    return null;
  };
  const act = async (body: Record<string, unknown>) => {
    const e = await send(body);
    if (e) setError(MESSAGES[e] ?? "That didn't work. Try again.");
  };

  return (
    <div className="flex flex-col gap-6">
      <section className="panel flex flex-wrap items-center justify-between gap-3 p-5" aria-label="Numbers in the app">
        <span className="text-sm">Numbers in the app: <strong>{on ? "On" : "Off"}</strong></span>
        <Link prefetch={false} href="/settings" className="text-sm">Change in Site settings</Link>
      </section>

      <section className="panel flex flex-col gap-4 p-5" aria-labelledby="pts-h">
        <div className="flex flex-col gap-1">
          <h2 id="pts-h" className="m-0 text-base font-semibold">
            Points per layer · Live {state.live.version ? `v${state.live.version}` : "v0 (built-in)"}
            {state.draft ? ` · draft v${state.draft.version}` : ""}
          </h2>
          <p className="m-0 text-sm text-haze">Whole numbers from {POINT_MIN} to {POINT_MAX}. A new version starts at each person&apos;s next local midnight, so nobody&apos;s numbers change during the day. Every save and publish is in the audit log.</p>
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="flex flex-col gap-2">
            <h3 className="m-0 text-sm font-semibold">A person&apos;s own numbers</h3>
            <PointsTable set="personal" live={state.live} draft={draft} onChange={(set, k, v) => setDraft((d) => ({ ...d, [set]: { ...d[set], [k]: v } }))} />
          </div>
          <div className="flex flex-col gap-2">
            <h3 className="m-0 text-sm font-semibold">Numbers for the date (the same for everyone)</h3>
            <PointsTable set="date" live={state.live} draft={draft} onChange={(set, k, v) => setDraft((d) => ({ ...d, [set]: { ...d[set], [k]: v } }))} />
          </div>
        </div>
        <FormError message={!points ? MESSAGES.invalid_points! : error} />
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn" disabled={busy || !unsaved} onClick={() => void act({ action: "save", ...points })}>Save draft</button>
          <button type="button" className="btn btn-primary" disabled={busy || !publishable} onClick={() => setAsking(true)}>{state.draft ? `Publish v${state.draft.version}` : "Publish"}</button>
          <button type="button" className="btn btn-danger" disabled={busy || !state.draft} onClick={() => void act({ action: "discard" })}>Discard draft</button>
          <span className="text-xs text-muted">{unsaved ? "Save the draft before publishing." : publishable ? "Publishing asks for your code." : ""}</span>
        </div>
      </section>

      <Preview live={state.live} draft={points} />

      <section className="panel flex flex-col gap-3 p-5" aria-labelledby="hist-h">
        <h2 id="hist-h" className="m-0 text-base font-semibold">History</h2>
        <ul className="m-0 flex list-none flex-col p-0">
          {[...state.history, { version: 0, publishedAt: null, by: null } as const].map((v) => (
            <li key={v.version} className="flex min-h-12 flex-wrap items-center justify-between gap-3 border-b border-[rgba(140,178,255,0.12)] text-sm">
              <span>
                <strong>v{v.version}</strong>
                <span className="text-haze">{v.publishedAt ? ` · published ${when(v.publishedAt)} (Singapore time)${v.by ? ` · ${v.by}` : ""}` : " · built-in defaults"}</span>
              </span>
              <button type="button" className="btn" disabled={busy} onClick={() => void act({ action: "copy", version: v.version })}>Copy to draft</button>
            </li>
          ))}
        </ul>
        <p className="m-0 text-xs text-muted">Copying replaces the current draft. Published versions can&apos;t be changed or deleted.</p>
      </section>

      <section className="panel flex flex-col gap-2 p-5" aria-labelledby="safe-h">
        <h2 id="safe-h" className="m-0 text-base font-semibold">Fixed safeguards · can&apos;t be turned off</h2>
        <p className="m-0 text-sm text-haze">The &ldquo;doesn&apos;t change any draw&rdquo; line on every Numbers screen (wording editable in Text) · no game names, results or draw reminders · no share images · the helpline in About these numbers · accounts 18+ only · no AI. The Daily pass (14 or 30 days) is priced in Pricing; one pass covers Numbers and the Zi Wei daily insight.</p>
      </section>

      <StepUpDialog
        open={asking}
        description={`Publish v${state.draft?.version ?? ""}? Each person starts using it at their next local midnight.`}
        confirmLabel="Publish"
        messages={MESSAGES}
        onCancel={() => setAsking(false)}
        onConfirm={async (code) => {
          const e = await send({ action: "publish", code });
          if (!e) setAsking(false);
          return e;
        }}
      />
    </div>
  );
}
