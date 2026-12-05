"use client";

import { useState } from "react";
import { useT } from "../CopyProvider";
import { postJson } from "@/lib/client";
import { buildExport, fetchExportPage } from "@/lib/export";
import { saveBlob } from "@/lib/save";

/** Account → Privacy: "Download my data" (mockup T4). The file is made in the browser from small pages. */
export function DownloadData() {
  const t = useT();
  const [includePrivate, setIncludePrivate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const fileName = `astro-data-${new Date().toLocaleDateString("en-CA")}.json`;

  async function download() {
    setBusy(true);
    setFailed(false);
    setStatus(t("app.privacy.downloading", { n: "0" }));
    try {
      const blob = await buildExport(fetchExportPage, includePrivate, (n) => setStatus(t("app.privacy.downloading", { n: String(n) })));
      saveBlob(blob, fileName);
      setStatus(null);
      void postJson("/api/export/done", {});
    } catch {
      setStatus(null);
      setFailed(true);
    }
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h3 className="m-0 text-[15px] font-medium">{t("app.privacy.download")}</h3>
        <p className="m-0 text-sm leading-relaxed text-haze">{t("app.privacy.download_body")}</p>
      </div>
      <label htmlFor="export-private" className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm">
        {t("app.privacy.include_private")}
        <input id="export-private" type="checkbox" checked={includePrivate} onChange={(e) => setIncludePrivate(e.target.checked)} className="size-[22px] accent-accent" />
      </label>
      <button type="button" className="btn-primary sm:self-start" disabled={busy} onClick={download}>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /><path d="M5 19h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
        {t("app.privacy.download")}
      </button>
      <p role="status" className="m-0 min-h-5 text-sm text-haze">{status}</p>
      {failed ? <p role="alert" className="m-0 text-sm text-error">{t("app.privacy.download_failed")}</p> : null}
      <p className="m-0 text-xs leading-relaxed text-muted">{t("app.privacy.download_note", { file: fileName })}</p>
    </div>
  );
}
