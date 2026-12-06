"use client";

import { useRouter } from "next/navigation";
import { cloneElement, useId, useState } from "react";
import { FormError } from "../FormError";
import { Modal } from "../Modal";
import { postJson } from "@/lib/client";
import type { ServiceView } from "./AiClient";

export type Provider = ServiceView["provider"];
type Test = { ok: boolean; ms: number; failure?: string; error?: string };
/** Opens the "Confirm it's you" dialog; `send` returns an error code, or null when done. */
export type Ask = (a: { description: string; confirm: string; send: (code: string) => Promise<string | null> }) => void;

/** Each type, with what a new service of that type starts with, and where its key comes from. */
const TYPES: { value: Provider; label: string; name: string; company: string; keyHint?: string; modelHint: string }[] = [
  { value: "anthropic", label: "Anthropic", name: "Anthropic", company: "Anthropic", keyHint: "From console.anthropic.com → API keys.", modelHint: "For example claude-sonnet-5-5." },
  { value: "openai", label: "OpenAI", name: "OpenAI", company: "OpenAI", keyHint: "From platform.openai.com → API keys.", modelHint: "The model name exactly as OpenAI lists it." },
  { value: "gemini", label: "Google Gemini", name: "Google Gemini", company: "Google", keyHint: "From aistudio.google.com → Get API key.", modelHint: "The model name exactly as Google AI Studio lists it." },
  { value: "workers_ai", label: "Cloudflare Workers AI (built in)", name: "", company: "", modelHint: "Choose a suggestion, or type any model name starting @cf/." },
  { value: "openai_compatible", label: "Other service (OpenAI-compatible)", name: "", company: "", keyHint: "From the service's own website.", modelHint: "The model name exactly as the service lists it." }
];
const typeOf = (p: Provider) => TYPES.find((t) => t.value === p)!;

/**
 * Workers AI models Cloudflare lists as running on the Workers Free plan (changelog, 28 Jul 2026), with the company
 * that made each: that company, not Cloudflare, counts toward "three different companies". Any other @cf/ name can
 * be typed; Test tells whether it runs on this account.
 */
const WORKERS_AI_MODELS: { model: string; company: string; name: string }[] = [
  { model: "@cf/zai-org/glm-4.7-flash", company: "Z.ai", name: "GLM on Workers AI" },
  { model: "@cf/google/gemma-4-26b-a4b-it", company: "Google", name: "Gemma on Workers AI" },
  { model: "@cf/nvidia/nemotron-3-120b-a12b", company: "NVIDIA", name: "Nemotron on Workers AI" }
];

export const SERVICE_ERRORS: Record<string, string> = {
  invalid_base_url: "The address must be https, on the standard port, with a real domain name.",
  invalid_input: "Check every field. Model names use letters, numbers and . _ : / - only.",
  too_many_tests: "That's 10 tests this hour. Please wait a little.",
  no_key: "This service has no key yet.",
  not_found: "That service no longer exists. Reload the page.",
  provider_fixed: "A service's type can't change. Delete it and add a new one instead.",
  no_key_needed: "Cloudflare Workers AI doesn't use a key.",
  key_required: "Paste the service's key."
};

type Tone = "ok" | "warn" | "bad" | "off";
const TONE: Record<Tone, string> = {
  ok: "bg-[rgba(127,200,160,.14)] text-ok",
  warn: "bg-[rgba(232,184,106,.14)] text-[#E8B86A]",
  bad: "bg-[rgba(226,109,109,.14)] text-[#F0A0A0]",
  off: "bg-white/5 text-muted"
};
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** A service's state in plain words: a badge, one line on what to do, and the raw error for "Details". */
export function statusOf(s: ServiceView, live?: Test): { label: string; tone: Tone; line?: string; detail?: string } {
  const failed = (failure: string, detail: string) => {
    const wai = s.provider === "workers_ai";
    if (failure === "auth") return wai ? { label: "Not on this plan", tone: "bad" as const, line: "This model needs Workers Paid. Choose another model.", detail } : { label: "Key rejected", tone: "bad" as const, line: "Check the key, then paste it again under Edit → New key.", detail };
    if (failure === "quota") return wai ? { label: "Used up today", tone: "warn" as const, line: "The free daily allowance resets at 8 am Singapore time.", detail } : { label: "Out of credit", tone: "warn" as const, line: `Add credit or raise the limit with ${s.company}.`, detail };
    if (failure === "timeout") return { label: "No answer", tone: "warn" as const, line: "It didn't answer in time. Test again in a few minutes.", detail };
    if (failure === "server") return { label: "Busy", tone: "warn" as const, line: `${s.company}'s service is busy or down. Test again in a few minutes.`, detail };
    if (/not found|404|no such model|5007|invalid model|doesn't know this model/i.test(detail)) return { label: "Model not found", tone: "bad" as const, line: "Check the model name under Edit.", detail };
    return { label: "Test failed", tone: "bad" as const, line: "See the details, or test again.", detail };
  };
  const [failure = "other", ...rest] = (s.lastError ?? "other:").split(":");
  const detail = rest.join(":").trim();
  // A paid reading's call failed after the last test: say so until the service is tested again.
  const inReading = s.lastErrorAt && (!s.lastTestAt || s.lastErrorAt > s.lastTestAt) ? `Failed in a paid reading ${when(s.lastErrorAt)}.` : null;
  if (live) return live.ok ? { label: "Working", tone: "ok", line: "Tested just now" } : failed(live.failure ?? "other", live.error ?? "");
  if (!s.enabled) return { label: "Off", tone: "off", line: "Every role skips it." };
  if (s.cooldownUntil && new Date(s.cooldownUntil) > new Date()) return { label: "Resting", tone: "warn", line: `${inReading ? `${inReading} It's` : "After a failure it's"} skipped until ${new Date(s.cooldownUntil).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}.`, detail: inReading ? detail : undefined };
  if (inReading) {
    const f = failed(failure, detail);
    return { ...f, line: `${inReading} ${f.line ?? ""}`.trim() };
  }
  if (s.lastTestOk === true) return { label: "Working", tone: "ok", line: s.lastTestAt ? `Tested ${when(s.lastTestAt)}` : undefined };
  if (s.lastTestOk === false) return failed(failure, detail);
  return { label: "Not tested", tone: "off", line: "Test it before using it in a role." };
}

/** The table of services, and the one popup used to add or edit a service. */
export function Services({ services, ask, notify, spotsOf, onDeleted }: { services: ServiceView[]; ask: Ask; notify: (text: string) => void; spotsOf: (id: string) => string[]; onDeleted: (id: string) => void }) {
  const router = useRouter();
  const [live, setLive] = useState<Record<string, Test>>({});
  const [testing, setTesting] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<null | { mode: "add" } | { mode: "edit"; id: string }>(null);

  async function test(id: string) {
    setError(null);
    setTesting((t) => ({ ...t, [id]: true }));
    const res = await postJson<Test>("/api/ai/test", { serviceId: id });
    setTesting((t) => ({ ...t, [id]: false }));
    if (!res.ok) return setError(SERVICE_ERRORS[res.data.error ?? ""] ?? "The test couldn't run. Please try again.");
    setLive((l) => ({ ...l, [id]: res.data }));
    router.refresh();
  }

  const editing = open?.mode === "edit" ? services.find((s) => s.id === open.id) : undefined;

  return (
    <section className="panel px-2 pt-2 pb-4" aria-labelledby="svc-h">
      <div className="flex flex-wrap justify-between items-center gap-3 px-3 pt-3 pb-1">
        <h2 id="svc-h" className="m-0 text-base font-semibold">Services and keys</h2>
        <div className="flex gap-2">
          <button type="button" className="btn min-h-9" onClick={async () => { for (const s of services) await test(s.id); }} disabled={services.length === 0}>Test all</button>
          <button type="button" className="btn btn-primary min-h-9" onClick={() => setOpen({ mode: "add" })}>Add a service</button>
        </div>
      </div>
      <div className="px-3"><FormError message={error} /></div>
      <div className="overflow-x-auto">
        <table className="data-table stack sm:min-w-[760px] sm:table-fixed">
          <thead>
            <tr>
              <th scope="col" className="sm:w-[32%]">Service</th>
              <th scope="col" className="sm:w-[14%]">Company</th>
              <th scope="col" className="sm:w-[12%]">Key</th>
              <th scope="col">Status</th>
              <th scope="col" className="sm:w-[150px]"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {services.map((s) => {
              const st = statusOf(s, live[s.id]);
              return (
                <tr key={s.id}>
                  <td data-label="Service" className="min-w-0">
                    <span className="block truncate">{s.name}</span>
                    <span className="block truncate font-mono text-xs text-muted" title={`${typeOf(s.provider).label} · ${s.model}`}>{s.provider === "workers_ai" ? "Workers AI" : s.provider === "openai_compatible" ? "Other" : typeOf(s.provider).label} · {s.model}</span>
                  </td>
                  <td data-label="Company" className="truncate">{s.company}</td>
                  <td data-label="Key" className="whitespace-nowrap">{s.provider === "workers_ai" ? <span className="text-muted">None needed</span> : s.keyLast4 ? <span className="font-mono text-accent">••••{s.keyLast4}</span> : <span className="text-muted">No key</span>}</td>
                  <td data-label="Status">
                    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${TONE[st.tone]}`}>{st.label}</span>
                    {st.line ? <span className="block mt-1 text-xs text-haze leading-snug">{st.line}</span> : null}
                    {st.detail ? (
                      <details className="mt-1 text-xs text-muted">
                        <summary className="cursor-pointer w-fit">Details</summary>
                        <code className="mt-1 block max-h-28 overflow-auto whitespace-pre-wrap break-all rounded-md bg-deep p-2 text-left text-[11px] leading-relaxed">{st.detail}</code>
                      </details>
                    ) : null}
                  </td>
                  <td className="actions">
                    <div className="flex gap-2 justify-end">
                      <button type="button" className="btn min-h-9 whitespace-nowrap" onClick={() => test(s.id)} disabled={testing[s.id]} aria-label={`Test ${s.name}`}>{testing[s.id] ? "Testing…" : "Test"}</button>
                      <button type="button" className="btn min-h-9" onClick={() => setOpen({ mode: "edit", id: s.id })} aria-label={`Edit ${s.name}`}>Edit</button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {services.length === 0 ? <tr><td colSpan={5} className="text-muted">No services yet. Add one to start.</td></tr> : null}
          </tbody>
        </table>
      </div>
      <p className="mt-2 mx-3 mb-0 text-[13px] text-muted leading-relaxed">Keys are encrypted before they&apos;re stored. Nobody can view a key again, including you: only the last 4 characters show.</p>

      <Modal open={open !== null && (open.mode === "add" || editing !== undefined)} title={editing ? `Edit ${editing.name}` : "Add a service"} onClose={() => setOpen(null)}>
        <ServiceForm
          key={editing?.id ?? "add"}
          service={editing}
          ask={ask}
          onDone={async (text, testId) => {
            setOpen(null);
            notify(text);
            router.refresh();
            if (testId) await test(testId);
          }}
          onCancel={() => setOpen(null)}
          onDelete={editing ? () => remove(editing) : undefined}
        />
      </Modal>
    </section>
  );

  function remove(s: ServiceView) {
    const spots = spotsOf(s.id);
    const where = spots.length ? ` It's used in ${spots.join(", ")}; ${spots.length === 1 ? "that spot" : "those spots"} will be left empty, and AI readings pause until each role has 3 services again.` : "";
    ask({
      description: `Delete ${s.name}? ${s.provider === "workers_ai" ? "" : "Its key is erased and can't be recovered. "}${where} Enter the code from your authenticator app to continue. The owner will be emailed.`,
      confirm: "Delete service",
      send: async (code) => {
        const res = await postJson("/api/ai/service/delete", { id: s.id, code });
        if (!res.ok) return res.data.error ?? "server_error";
        setOpen(null);
        onDeleted(s.id);
        notify(spots.length ? `${s.name} deleted. Choose services for the empty spots, then save roles.` : `${s.name} deleted.`);
        router.refresh();
        return null;
      }
    });
  }
}

/** A labelled field with an optional hint read out after the label (kept out of the label, so names stay short). */
function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactElement<{ id?: string; "aria-describedby"?: string }> }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {cloneElement(children, { id, "aria-describedby": hint ? `${id}-hint` : undefined })}
      {hint ? <span id={`${id}-hint`} className="text-xs text-muted">{hint}</span> : null}
    </div>
  );
}

/** USD per million tokens for the form, from millionths of a dollar ("0.15"; "0" when free). */
const price = (micro?: number) => String((micro ?? 0) / 1_000_000);

/** Add a service, or edit one: name, company, model, address, prices, a new key and "In use". Saving asks for a code. */
function ServiceForm({ service, ask, onDone, onCancel, onDelete }: { service?: ServiceView; ask: Ask; onDone: (notice: string, testId?: string) => void; onCancel: () => void; onDelete?: () => void }) {
  const [provider, setProvider] = useState<Provider>(service?.provider ?? "anthropic");
  const [f, setF] = useState({ name: service?.name ?? typeOf("anthropic").name, company: service?.company ?? typeOf("anthropic").company, model: service?.model ?? "", baseUrl: service?.baseUrl ?? "", key: "", enabled: service?.enabled ?? true, priceIn: price(service?.priceInMicro), priceOut: price(service?.priceOutMicro) });
  const [touched, setTouched] = useState({ name: Boolean(service), company: Boolean(service) });
  const [error, setError] = useState<string | null>(null);
  const t = typeOf(provider);
  const keyless = provider === "workers_ai";
  const set = (k: keyof typeof f, v: string | boolean) => setF((x) => ({ ...x, [k]: v }));

  function chooseType(p: Provider) {
    setProvider(p);
    const next = typeOf(p);
    // A new service starts with its type's name and company until you type your own.
    setF((x) => ({ ...x, name: touched.name ? x.name : next.name, company: touched.company ? x.company : next.company, model: "", baseUrl: "", key: "" }));
  }

  function chooseModel(model: string) {
    const known = provider === "workers_ai" ? WORKERS_AI_MODELS.find((m) => m.model === model) : undefined;
    setF((x) => ({ ...x, model, name: !touched.name && known ? known.name : x.name, company: !touched.company && known ? known.company : x.company }));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const retest = service ? f.model !== service.model || (provider === "openai_compatible" && f.baseUrl !== (service.baseUrl ?? "")) || f.key !== "" : true;
    const body = { provider, name: f.name.trim(), company: f.company.trim(), model: f.model.trim(), baseUrl: provider === "openai_compatible" ? f.baseUrl.trim() : null, enabled: f.enabled, priceIn: Number(f.priceIn) || 0, priceOut: Number(f.priceOut) || 0, ...(f.key && !keyless ? { key: f.key } : {}) };
    ask({
      description: service
        ? `Save the changes to ${service.name}?${f.key ? " The new key replaces the old one, and the owner will be emailed." : ""} Enter the code from your authenticator app to continue.`
        : `Add ${body.name || "this service"}?${keyless ? " It runs on Astro's own Cloudflare account, so there's no key." : " The owner will be emailed about the new key."} Enter the code from your authenticator app to continue.`,
      confirm: service ? "Save changes" : "Add and test",
      send: async (code) => {
        const res = await postJson<{ id: string }>("/api/ai/service", { ...body, ...(service ? { id: service.id } : {}), code });
        if (!res.ok) {
          const msg = SERVICE_ERRORS[res.data.error ?? ""];
          if (!msg) return res.data.error ?? "server_error";
          setError(msg);
          return null;
        }
        if (service) onDone(retest ? "Changes saved. Testing it again…" : "Changes saved.", retest ? service.id : undefined);
        else onDone(`${body.name} added. Testing it…`, res.data.id);
        return null;
      }
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" autoComplete="off">
      {service ? null : (
        <Field label="Type">
          <select className="input" value={provider} onChange={(e) => chooseType(e.target.value as Provider)}>{TYPES.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</select>
        </Field>
      )}
      {provider === "openai_compatible" ? (
        <Field label="Address">
          <input className="input" type="url" required placeholder="https://api.example.com/v1" value={f.baseUrl} onChange={(e) => set("baseUrl", e.target.value)} />
        </Field>
      ) : null}
      <Field label="Model" hint={t.modelHint}>
        <input className="input font-mono" required maxLength={101} value={f.model} list={provider === "workers_ai" ? "workers-ai-models" : undefined} placeholder={provider === "workers_ai" ? "@cf/…" : undefined} onChange={(e) => chooseModel(e.target.value)} />
      </Field>
      {provider === "workers_ai" ? <datalist id="workers-ai-models">{WORKERS_AI_MODELS.map((m) => <option key={m.model} value={m.model}>{m.company}</option>)}</datalist> : null}
      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
        <Field label="Name">
          <input className="input" required maxLength={60} value={f.name} onChange={(e) => { setTouched((x) => ({ ...x, name: true })); set("name", e.target.value); }} />
        </Field>
        <Field label="Company" hint={provider === "workers_ai" || provider === "openai_compatible" ? "The company that made the model, not the service it runs on." : "Each reading uses three different companies."}>
          <input className="input" required maxLength={60} value={f.company} onChange={(e) => { setTouched((x) => ({ ...x, company: true })); set("company", e.target.value); }} />
        </Field>
      </div>
      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
        <Field label="Price in (USD per 1M tokens)" hint="From the company's price page. 0 for a free tier.">
          <input className="input" inputMode="decimal" pattern="[0-9]*[.]?[0-9]*" value={f.priceIn} onChange={(e) => set("priceIn", e.target.value)} />
        </Field>
        <Field label="Price out (USD per 1M tokens)" hint="Counts toward the daily spending cap.">
          <input className="input" inputMode="decimal" pattern="[0-9]*[.]?[0-9]*" value={f.priceOut} onChange={(e) => set("priceOut", e.target.value)} />
        </Field>
      </div>
      {keyless ? (
        <p className="m-0 text-xs text-muted leading-relaxed">No key or address: it runs on Astro&apos;s own Cloudflare account. The free plan allows 10,000 neurons a day, then stops until 8 am Singapore time, so it suits a fallback.</p>
      ) : (
        <Field label={service ? "New key" : "Key"} hint={t.keyHint}>
          <input className="input" type="password" required={!service} autoComplete="new-password" spellCheck={false} placeholder={service?.keyLast4 ? `Leave empty to keep ••••${service.keyLast4}` : undefined} value={f.key} onChange={(e) => set("key", e.target.value)} />
        </Field>
      )}
      {service ? (
        <div className="flex items-center gap-3">
          <button type="button" role="switch" aria-checked={f.enabled} aria-label="In use" onClick={() => set("enabled", !f.enabled)} className={`relative w-11 h-6 shrink-0 rounded-full border transition-colors duration-150 motion-reduce:transition-none ${f.enabled ? "bg-accent border-accent" : "bg-transparent border-accent/40"}`}>
            <span className={`absolute top-0.5 left-0.5 size-[18px] rounded-full transition-transform duration-150 motion-reduce:transition-none ${f.enabled ? "translate-x-5 bg-night" : "bg-moon"}`} />
          </button>
          <span className="text-sm">In use <span className="block text-xs text-muted">When off, every role skips it.</span></span>
        </div>
      ) : null}
      <FormError message={error} />
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex gap-2">
          <button type="submit" className="btn btn-primary">{service ? "Save changes" : "Add and test"}</button>
          <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        </div>
        {onDelete ? <button type="button" className="btn btn-danger" onClick={onDelete}>Delete service</button> : null}
      </div>
    </form>
  );
}
