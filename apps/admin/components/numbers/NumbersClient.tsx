"use client";

import { DATE_LAYERS, PATTERN_METHODS, PATTERN_POINTS, PATTERN_STARTS, PERSONAL_LAYERS, POINT_MAX, POINT_MIN, SOUND_DIGITS, dateNumbers, parseYmd, patternNumbers, personalNumbers, personalWeights, type CalculateAs, type DatePoints, type PatternMethod, type PatternStart, type PersonalPoints, type PersonalResult } from "@astro/numbers";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { FormError } from "../FormError";
import { StepUpDialog } from "../StepUpDialog";
import { postJson } from "@/lib/client";
import type { MethodWeek, VersionView, WeightsState } from "@/lib/numbers";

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
  taste: "Your taste: most points a person's marks give a digit (0–5; 0 = off)",
  patternTriangle12: "12-digit triangle (0–5)",
  patternMirror: "+5 mirror of today (0–5)",
  patternComplement: "9-complement of today (0–5)",
  patternTriangleHeart: "Triangle heart of today (0–5)",
  patternLearn: "Learning: most a person's marks move a method (0–5; 0 = off)"
};
/** Points that can't go below 0. */
const ZERO_UP = new Set(["taste", ...Object.values(PATTERN_POINTS), "patternLearn"]);
const METHOD_LABEL: Record<PatternMethod, string> = { triangle12: "12-digit triangle", mirror: "+5 mirror", complement: "9-complement", triangleHeart: "Triangle heart" };
const START_LABEL: Record<PatternStart, string> = { birthDayMonth: "Birth day and month", birthYear: "Birth year", today: "Today's day and month" };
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
  invalid_points: `Every point must be a whole number from ${POINT_MIN} to ${POINT_MAX}; Your taste, the pattern points and Learning from 0 to ${POINT_MAX}.`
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
    if (![...layers, ...SOUND_DIGITS.map((x) => `sound${x}`)].every((k) => ok(vals[k]) && (!ZERO_UP.has(k) || Number(vals[k]) >= 0))) return null;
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

/** How the test profile's pattern numbers are worked out, as on the owner's methods sheet. People never see this. */
function Workings({ birth, day, live, draft }: { birth: string; day: string; live?: PersonalResult; draft?: PersonalResult | null }) {
  const b = parseYmd(birth);
  const d = parseYmd(day);
  if (!b || !d || birth > day) return null;
  const p = patternNumbers(b, d);
  const rank = (r: PersonalResult | null | undefined, v: string) => {
    const i = r?.fourDigit.findIndex((x) => x.value === v) ?? -1;
    return i >= 0 ? i + 1 : null;
  };
  const where = (v: string) => [rank(live, v) && `#${rank(live, v)} live`, rank(draft, v) && `#${rank(draft, v)} in draft`].filter(Boolean).join(" · ");
  const num = (v: string, bonus: boolean) => (
    <>
      <span className={bonus ? "" : "text-muted"}>{v}</span>
      {bonus && where(v) ? <span className="ml-2 font-sans text-xs text-accent">{where(v)}</span> : null}
    </>
  );
  const tri = (rows: number[][], label: string) => (
    <pre aria-label={label} className="m-0 inline-block text-center font-mono text-xs leading-relaxed text-haze">
      {rows.map((r) => r.join(" ")).join("\n")}
    </pre>
  );
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-[rgba(140,178,255,0.16)] p-3">
      <h3 className="m-0 text-sm font-semibold">Pattern workings · {birth} · {day}</h3>
      <p className="m-0 text-xs text-muted">The methods sheet starts from a draw&apos;s 1st, 2nd and 3rd prizes. Astro starts from the person&apos;s own dates instead. Only today&apos;s numbers and the 12-digit triangle get points; the birth ones never change, so they get none.</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="py-2 font-normal">Starts from</th>
              <th className="py-2 font-normal">Triangle</th>
              <th className="py-2 font-normal">{METHOD_LABEL.mirror}</th>
              <th className="py-2 font-normal">{METHOD_LABEL.complement}</th>
              <th className="py-2 font-normal">{METHOD_LABEL.triangleHeart}</th>
            </tr>
          </thead>
          <tbody>
            {PATTERN_STARTS.map((k) => {
              const s = p.starts[k];
              const bonus = k === "today";
              return (
                <tr key={k} className="border-t border-[rgba(140,178,255,0.12)] align-top">
                  <td className="py-2">
                    <span className="block">{START_LABEL[k]}</span>
                    <span className="font-mono">{s.value}</span>
                    <span className="block text-xs text-muted">{bonus ? "Gets points" : "Same for life · no points"}</span>
                  </td>
                  <td className="py-2">{tri(s.rows, `${START_LABEL[k]} ${s.value} as a triangle: each row adds neighbouring digits and keeps the last digit`)}</td>
                  <td className="py-2 font-mono">{num(s.mirror, bonus)}</td>
                  <td className="py-2 font-mono">{num(s.complement, bonus)}</td>
                  <td className="py-2 font-mono">{num(s.triangleHeart, bonus)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex flex-col gap-1">
        <p className="m-0 text-sm">
          {METHOD_LABEL.triangle12}: the three in a row, folded to 4 · <span className="font-mono">{num(p.triangle12, true)}</span>
        </p>
        {tri(p.rows, "The 12 digits folded to 4: each row adds neighbouring digits and keeps the last digit")}
      </div>
      <p className="m-0 text-xs text-muted">The heart is the middle digit of a triangle&apos;s second row, both digits of its third row, then its tip. People never see these workings. When one of these numbers reaches their top 5, its reasons say only &ldquo;One of today&apos;s pattern numbers&rdquo;.</p>
    </div>
  );
}

/** Suggested points per method from the last 4 weeks: up 1 when marks lean clearly to Feels right, down 1 when they lean to Not for me. */
function suggest(weeks: MethodWeek[], live: PersonalPoints): Record<PatternMethod, { shown: number; yes: number; no: number; now: number; next: number | null }> {
  const from = new Date(Date.now() - 28 * 86_400_000).toISOString().slice(0, 10);
  return Object.fromEntries(
    PATTERN_METHODS.map((m) => {
      const rows = weeks.filter((w) => w.method === m && w.week >= from);
      const sum = (k: "shown" | "yes" | "no") => rows.reduce((a, r) => a + r[k], 0);
      const [shown, yes, no] = [sum("shown"), sum("yes"), sum("no")];
      const now = live[PATTERN_POINTS[m]];
      // shortcut: fixed thresholds (30 showings, 20 marks, a 0.3 lean); tune once real counts come in.
      const lean = yes + no >= 20 ? (yes - no) / (yes + no) : 0;
      const next = shown < 30 || yes + no < 20 ? null : Math.max(0, Math.min(POINT_MAX, now + (lean >= 0.3 ? 1 : lean <= -0.3 ? -1 : 0)));
      return [m, { shown, yes, no, now, next }];
    })
  ) as Record<PatternMethod, { shown: number; yes: number; no: number; now: number; next: number | null }>;
}

function MethodWeeks({ weeks, live, onCopy, busy }: { weeks: MethodWeek[]; live: PersonalPoints; onCopy: (next: Partial<Record<PatternMethod, number>>) => void; busy: boolean }) {
  const s = suggest(weeks, live);
  const changes = Object.fromEntries(PATTERN_METHODS.flatMap((m) => (s[m].next !== null && s[m].next !== s[m].now ? [[m, s[m].next]] : [])));
  return (
    <section className="panel flex flex-col gap-3 p-5" aria-labelledby="pm-h">
      <div className="flex flex-col gap-1">
        <h2 id="pm-h" className="m-0 text-base font-semibold">Pattern methods · last 4 weeks</h2>
        <p className="m-0 text-sm text-haze">Across everyone, counts only: how often each method&apos;s number reached a top 5, and how people marked them. This shows what people like, not what wins.</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] border-collapse text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="py-2 font-normal">Method</th>
              <th className="py-2 text-right font-normal">In a top 5</th>
              <th className="py-2 text-right font-normal">Feels right</th>
              <th className="py-2 text-right font-normal">Not for me</th>
              <th className="py-2 text-right font-normal">Points now → suggested</th>
            </tr>
          </thead>
          <tbody>
            {PATTERN_METHODS.map((m) => (
              <tr key={m} className="border-t border-[rgba(140,178,255,0.12)]">
                <td className="py-2">{METHOD_LABEL[m]}</td>
                <td className="py-2 text-right font-mono">{s[m].shown}</td>
                <td className="py-2 text-right font-mono">{s[m].yes}</td>
                <td className="py-2 text-right font-mono">{s[m].no}</td>
                <td className="py-2 text-right font-mono">{s[m].next === null ? <span className="font-sans text-xs text-muted">Not enough yet</span> : `${s[m].now} → ${s[m].next}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="m-0 text-xs text-muted">A suggestion needs at least 30 showings and 20 marks in 4 weeks. Copying puts it in the draft; publishing still asks for your code.</p>
      <div>
        <button type="button" className="btn" disabled={busy || !Object.keys(changes).length} onClick={() => onCopy(changes)}>Copy suggestions to the draft</button>
      </div>
    </section>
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
      <Workings birth={input.birth} day={input.day} live={out?.live} draft={draft ? out?.draft : null} />
    </section>
  );
}

export function NumbersClient({ initial, on, weeks }: { initial: WeightsState; on: boolean; weeks: MethodWeek[] }) {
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

      <MethodWeeks weeks={weeks} live={state.live.personal} busy={busy} onCopy={(next) => setDraft((d) => ({ ...d, personal: { ...d.personal, ...Object.fromEntries(Object.entries(next).map(([m, v]) => [PATTERN_POINTS[m as PatternMethod], String(v)])) } }))} />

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
