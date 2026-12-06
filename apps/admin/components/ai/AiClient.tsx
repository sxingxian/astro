"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FormError } from "../FormError";
import { PageHeader } from "../PageHeader";
import { StepUpDialog } from "../StepUpDialog";
import { postJson } from "@/lib/client";
import { SERVICE_ERRORS, Services } from "./Services";

export type Provider = "anthropic" | "openai" | "gemini" | "openai_compatible" | "workers_ai";
type Role = "writer" | "checker_1" | "checker_2";

export interface ServiceView {
  id: string;
  provider: Provider;
  name: string;
  company: string;
  baseUrl: string | null;
  model: string;
  keyLast4: string | null;
  enabled: boolean;
  lastTestAt: string | null;
  lastTestOk: boolean | null;
  lastError: string | null;
  /** When a paid reading's call last failed; lastError then holds why. */
  lastErrorAt?: string | null;
  cooldownUntil: string | null;
  /** USD per million tokens, in millionths of a dollar. */
  priceInMicro?: number;
  priceOutMicro?: number;
}

interface Props {
  services: ServiceView[];
  slots: { role: Role; position: number; serviceId: string }[];
  readiness: { ok: boolean; errors: string[]; warnings: string[]; companies: number };
  limits: { ai_max_tokens: number; ai_temperature: number; ai_timeout_seconds: 30 | 45 | 60; ai_daily_cap_usd: number; ai_per_person_per_day: number };
  /** Today's AI spend (UTC day), in millionths of a dollar. */
  spentToday?: number;
}

const ROLES: { role: Role; label: string }[] = [
  { role: "writer", label: "Writer" },
  { role: "checker_1", label: "Checker 1" },
  { role: "checker_2", label: "Checker 2" }
];

const spotName = (role: Role, position: number) => `${ROLES.find((r) => r.role === role)!.label} · ${position === 0 ? "Main" : `Fallback ${position}`}`;

function roleError(code: string, services: ServiceView[]): string {
  const [kind, arg] = code.split(":");
  const role = ROLES.find((r) => r.role === arg)?.label;
  const name = services.find((s) => s.id === arg)?.name ?? "A chosen service";
  if (kind === "too_few") return `${role} needs a main service and at least 2 fallbacks.`;
  if (kind === "duplicate") return `${role} uses the same service twice.`;
  if (kind === "not_ready") return `${name} is turned off or hasn't passed a test.`;
  if (kind === "too_few_companies") return "Roles must use at least 3 different companies.";
  return "A chosen service no longer exists.";
}


export function AiClient({ services, slots, readiness, limits, spentToday }: Props) {
  const router = useRouter();
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<null | { description: string; confirm: string; send: (code: string) => Promise<string | null> }>(null);

  // Roles
  const initialRoles = Object.fromEntries(ROLES.map(({ role }) => {
    const mine = slots.filter((s) => s.role === role);
    const ids: string[] = Array(Math.max(3, ...mine.map((s) => s.position + 1))).fill("");
    for (const s of mine) ids[s.position] = s.serviceId;
    return [role, ids];
  })) as Record<Role, string[]>;
  const [roles, setRoles] = useState(initialRoles);
  const [roleErrors, setRoleErrors] = useState<string[]>([]);
  const setSlot = (role: Role, i: number, v: string) => setRoles((r) => ({ ...r, [role]: r[role].map((x, j) => (j === i ? v : x)) }));

  function saveRoles() {
    setRoleErrors([]);
    const payload = ROLES.flatMap(({ role }) => roles[role].filter(Boolean).map((serviceId, position) => ({ role, position, serviceId })));
    setAsking({
      description: "Save the AI roles? Enter the code from your authenticator app to continue.",
      confirm: "Save roles",
      send: async (code) => {
        const res = await postJson<{ errors?: string[] }>("/api/ai/roles", { slots: payload, code });
        if (!res.ok && res.data.error === "invalid_roles") {
          setAsking(null);
          setRoleErrors(res.data.errors?.map((e) => roleError(e, services)) ?? []);
          return null;
        }
        if (!res.ok) return res.data.error ?? "server_error";
        setAsking(null);
        setNotice("Roles saved.");
        router.refresh();
        return null;
      }
    });
  }

  // Writing and limits
  const [lim, setLim] = useState({ ...limits, ai_daily_cap_usd: limits.ai_daily_cap_usd.toFixed(2), ai_per_person_per_day: String(limits.ai_per_person_per_day), ai_max_tokens: String(limits.ai_max_tokens) });
  function saveLimits(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const values = {
      ai_max_tokens: Number(lim.ai_max_tokens),
      ai_temperature: Number(lim.ai_temperature),
      ai_timeout_seconds: Number(lim.ai_timeout_seconds),
      ai_daily_cap_usd: Number(lim.ai_daily_cap_usd),
      ai_per_person_per_day: Number(lim.ai_per_person_per_day)
    };
    setAsking({
      description: "Save the writing and spending limits? Enter the code from your authenticator app to continue.",
      confirm: "Save limits",
      send: async (code) => {
        const res = await postJson<{ fields?: string[] }>("/api/settings", { values, code });
        if (!res.ok && res.data.fields?.length) {
          setAsking(null);
          setError("Check the writing and limit values.");
          return null;
        }
        if (!res.ok) return res.data.error ?? "server_error";
        setAsking(null);
        setNotice("Writing and limits saved.");
        return null;
      }
    });
  }

  const options = services.map((s) => <option key={s.id} value={s.id}>{`${s.name} · ${s.company}`}</option>);

  return (
    <div className="flex flex-col gap-5 max-w-[1140px]">
      <PageHeader title="AI settings" badge="Owner only" />
      <div role="status" aria-label="Readiness" className={`flex flex-wrap gap-3 items-center px-4 py-3.5 rounded-xl border ${readiness.ok ? "border-[rgba(127,200,160,.4)]" : "border-[rgba(232,184,106,.45)]"}`}>
        <span className={`font-semibold ${readiness.ok ? "text-ok" : "text-[#E8B86A]"}`}>{readiness.ok ? "Ready" : "Not ready"}</span>
        <span className="text-sm text-haze">
          {readiness.ok
            ? `All three roles have a main service and 2 fallbacks, across ${readiness.companies} companies. AI readings switch on when paid readings launch.`
            : "Each role needs a main service and 2 fallbacks, all tested, across at least 3 companies."}
        </span>
      </div>
      {notice ? <p role="status" className="m-0 text-sm text-ok">{notice}</p> : null}
      <FormError message={error} />

      <section className="panel p-5 flex flex-col gap-3.5" aria-labelledby="how-h">
        <h2 id="how-h" className="m-0 text-base font-semibold">How every AI reading is checked</h2>
        <ol className="m-0 p-0 list-none grid gap-3 grid-cols-[repeat(auto-fit,minmax(200px,1fr))]">
          {[
            ["1 · Writer", "Writes the reading from the cards drawn and your card meanings."],
            ["2 · Checkers 1 and 2", 'Each checks it against the cards, the meanings and the safety rules. Pass, or "fix this".'],
            ["3 · If flagged", "The writer revises once and both check again. Still failing: the user isn't charged."],
            ["4 · Shown", "Only readings both checkers passed reach the user."]
          ].map(([h, t]) => (
            <li key={h} className="flex flex-col gap-1.5 p-3.5 rounded-xl border border-accent/16">
              <span className="label">{h}</span>
              <span className="text-sm leading-relaxed">{t}</span>
            </li>
          ))}
        </ol>
        <p className="m-0 text-[13px] text-muted">Each reading always uses three different companies. A fallback from a company already used in that reading is skipped.</p>
      </section>

      <section className="panel p-5 flex flex-col gap-4" aria-labelledby="roles-h">
        <div className="flex flex-col gap-1">
          <h2 id="roles-h" className="m-0 text-base font-semibold">Roles</h2>
          <span className="text-[13px] text-muted">The main service is tried first. Fallbacks are used, in order, when it times out, fails, runs out of credit or has a rejected key.</span>
        </div>
        <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(260px,1fr))]">
          {ROLES.map(({ role, label }) => (
            <fieldset key={role} className="m-0 flex flex-col gap-2.5 p-4 rounded-2xl bg-[#0A0E1A] border border-accent/25">
              <legend className="sr-only">{label}</legend>
              <span aria-hidden="true" className="serif text-2xl font-semibold">{label}</span>
              {roles[role].map((id, i) => (
                <label key={i} className="field">
                  {i === 0 ? "Main" : `Fallback ${i}`}
                  <select className="input" value={id} onChange={(e) => setSlot(role, i, e.target.value)}>
                    <option value="">Choose a service</option>
                    {options}
                  </select>
                </label>
              ))}
              <div className="flex gap-2">
                {roles[role].length < 6 ? <button type="button" className="btn min-h-9" onClick={() => setRoles((r) => ({ ...r, [role]: [...r[role], ""] }))}>Add a fallback</button> : null}
                {roles[role].length > 3 ? <button type="button" className="btn min-h-9" onClick={() => setRoles((r) => ({ ...r, [role]: r[role].slice(0, -1) }))}>Remove the last</button> : null}
              </div>
            </fieldset>
          ))}
        </div>
        {roleErrors.length ? <div role="alert" className="error m-0">{roleErrors.map((e) => <p key={e} className="m-0">{e}</p>)}</div> : null}
        {readiness.warnings.includes("fragile") ? (
          <p className="m-0 px-3.5 py-3 rounded-[10px] bg-accent/8 text-[13px] leading-relaxed">Tip: with only three companies, one outage would pause AI readings, because each reading needs three different ones. Four or more keep readings running.</p>
        ) : null}
        <button type="button" className="btn btn-primary self-start" onClick={saveRoles}>Save roles</button>
      </section>

      <Services
        services={services}
        ask={(a) => setAsking({ ...a, send: async (code) => { const err = await a.send(code); if (!err) setAsking(null); return err; } })}
        notify={(text) => { setError(null); setNotice(text); }}
        spotsOf={(id) => ROLES.flatMap(({ role }) => roles[role].flatMap((x, i) => (x === id ? [spotName(role, i)] : [])))}
        // The page's role choices are kept in this form, so empty the deleted service's spots here too.
        onDeleted={(id) => setRoles((r) => Object.fromEntries(ROLES.map(({ role }) => [role, r[role].map((x) => (x === id ? "" : x))])) as Record<Role, string[]>)}
      />

      <form onSubmit={saveLimits} className="grid gap-5 grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))]">
        <section className="panel p-5 flex flex-col gap-3.5" aria-labelledby="gen-h">
          <h2 id="gen-h" className="m-0 text-base font-semibold">Writing</h2>
          <label className="field">Longest reading (tokens)<input className="input" inputMode="numeric" value={lim.ai_max_tokens} onChange={(e) => setLim({ ...lim, ai_max_tokens: e.target.value })} /></label>
          <label className="field">Creativity · {Number(lim.ai_temperature).toFixed(1)}<input type="range" min={0} max={1} step={0.1} value={lim.ai_temperature} onChange={(e) => setLim({ ...lim, ai_temperature: Number(e.target.value) })} className="accent-accent" /></label>
          <label className="field">Move to the next service after<select className="input" value={lim.ai_timeout_seconds} onChange={(e) => setLim({ ...lim, ai_timeout_seconds: Number(e.target.value) as 30 | 45 | 60 })}>{[30, 45, 60].map((n) => <option key={n} value={n}>{n} seconds</option>)}</select></label>
        </section>
        <section className="panel p-5 flex flex-col gap-3.5" aria-labelledby="bud-h">
          <h2 id="bud-h" className="m-0 text-base font-semibold">Limits</h2>
          <SpendToday spent={spentToday ?? 0} cap={Math.round(Number(lim.ai_daily_cap_usd || 0) * 1_000_000)} />
          <label className="field">Daily spending cap, all services (USD)<input className="input" inputMode="decimal" value={lim.ai_daily_cap_usd} onChange={(e) => setLim({ ...lim, ai_daily_cap_usd: e.target.value })} /></label>
          <label className="field">AI readings per person per day<input className="input" inputMode="numeric" value={lim.ai_per_person_per_day} onChange={(e) => setLim({ ...lim, ai_per_person_per_day: e.target.value })} /></label>
          <button type="submit" className="btn btn-primary self-start">Save writing and limits</button>
        </section>
      </form>

      <StepUpDialog
        open={asking !== null}
        description={asking?.description ?? ""}
        confirmLabel={asking?.confirm ?? "Confirm"}
        onConfirm={(code) => asking?.send(code) ?? Promise.resolve(null)}
        onCancel={() => setAsking(null)}
        messages={SERVICE_ERRORS}
      />
    </div>
  );
}

const dollars = (micro: number) => `$${(micro / 1_000_000).toFixed(2)}`;

/** Today's AI spend against the cap: at the cap AI readings and paid challenges stop selling until midnight UTC. */
function SpendToday({ spent, cap }: { spent: number; cap: number }) {
  const reached = spent > 0 && spent >= cap;
  const share = cap > 0 ? Math.min(100, (spent / cap) * 100) : spent > 0 ? 100 : 0;
  return (
    <div className="rounded-xl border border-accent/15 px-4 py-3">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span>Spent today (UTC)</span>
        <span className="font-semibold">{dollars(spent)} <span className="font-normal text-muted">of {dollars(cap)}</span></span>
      </div>
      <div className="my-2 h-1.5 overflow-hidden rounded-full bg-white/10" role="img" aria-label={`${Math.round(share)}% of the cap`}>
        <div className={`h-full ${reached ? "bg-[#F0997B]" : "bg-accent"}`} style={{ width: `${share}%` }} />
      </div>
      <p className={`m-0 text-xs ${reached ? "text-[#F0997B]" : "text-muted"}`}>
        {reached ? "Cap reached: AI readings and paid challenges are paused until midnight UTC, or until you raise the cap." : "AI readings and paid challenges pause when this reaches the cap, until midnight UTC. Each service's prices are set under Edit."}
      </p>
    </div>
  );
}

