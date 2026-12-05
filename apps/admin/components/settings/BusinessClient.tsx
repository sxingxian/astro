"use client";

import { useState } from "react";
import { FormError } from "../FormError";
import { postJson } from "@/lib/client";

export interface BusinessDetails {
  business_name: string;
  business_uen: string;
  business_address: string;
  dpo_name: string;
  dpo_email: string;
}

const FIELDS: { key: keyof BusinessDetails; label: string; token: string; max: number; type?: string }[] = [
  { key: "business_name", label: "Business name", token: "{business_name}", max: 120 },
  { key: "business_uen", label: "UEN", token: "{business_uen}", max: 20 },
  { key: "business_address", label: "Business address", token: "{business_address}", max: 200 },
  { key: "dpo_name", label: "Data protection officer", token: "{dpo_name}", max: 80 },
  { key: "dpo_email", label: "Data protection email", token: "{dpo_email}", max: 254, type: "email" }
];
const LABEL: Record<string, string> = Object.fromEntries(FIELDS.map((f) => [f.key, f.label]));

/** Business details (owner): filled into the Terms, Privacy policy and refund wording wherever a page uses them. */
export function BusinessClient({ initial }: { initial: BusinessDetails }) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const changed = FIELDS.filter((f) => draft[f.key].trim() !== saved[f.key]);

  async function save() {
    setBusy(true);
    setError(null);
    setNotice(null);
    const values = Object.fromEntries(changed.map((f) => [f.key, draft[f.key].trim()]));
    const res = await postJson<{ ok: true; fields?: string[] }>("/api/settings", { values });
    setBusy(false);
    if (!res.ok) {
      const fields = (res.data as { fields?: string[] }).fields;
      return setError(fields?.length ? `Check: ${fields.map((k) => LABEL[k] ?? k).join(", ")}.` : res.data.error === "forbidden" ? "Only the owner can change business details." : "Something went wrong. Try again.");
    }
    const next = { ...saved, ...(values as Partial<BusinessDetails>) };
    setSaved(next);
    setDraft(next);
    setNotice("Saved. Published legal pages show the new details straight away.");
  }

  return (
    <section className="panel flex max-w-[760px] flex-col gap-4 p-5" aria-labelledby="biz-h">
      <div className="flex flex-col gap-1">
        <h2 id="biz-h" className="m-0 text-base font-semibold">Business details</h2>
        <p className="m-0 text-sm text-haze">
          Used in the legal pages wherever the text says, for example, <code>{"{business_name}"}</code>. A legal page that uses an empty detail can't be published. The support email comes from Support email above.
        </p>
      </div>
      {notice ? <p role="status" className="m-0 rounded-xl border border-accent/30 bg-accent/10 px-4 py-3 text-sm">{notice}</p> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        {FIELDS.map((f) => (
          <div key={f.key} className={`field ${f.key === "business_address" ? "sm:col-span-2" : ""}`}>
            <label htmlFor={f.key}>{f.label}</label>
            <input id={f.key} type={f.type ?? "text"} className="input" maxLength={f.max} value={draft[f.key]} onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))} />
            <span className="text-xs text-muted">{draft[f.key].trim() ? f.token : `${f.token} · not set`}</span>
          </div>
        ))}
      </div>
      <FormError message={error} />
      <div>
        <button type="button" className="btn btn-primary" disabled={busy || changed.length === 0} onClick={() => void save()}>Save business details</button>
      </div>
    </section>
  );
}
