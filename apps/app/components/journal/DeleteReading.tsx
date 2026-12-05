"use client";

import { useState } from "react";
import { useT } from "../CopyProvider";
import { postJson } from "@/lib/client";

/** "Delete this reading" for a saved free reading (mockup T2): asks twice, then calls `onDeleted`. */
export function DeleteReading({ sessionId, onDeleted, confirmText }: { sessionId: string; onDeleted: () => void; confirmText?: string }) {
  const t = useT();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function remove() {
    setBusy(true);
    const res = await postJson(`/api/reading/${encodeURIComponent(sessionId)}/delete`, {});
    setBusy(false);
    if (res.ok) return onDeleted();
    setConfirming(false);
    setFailed(true);
  }

  return (
    <div className="flex flex-col gap-3">
      {failed ? <p role="alert" className="m-0 text-sm text-error">{t("app.common.went_wrong")}</p> : null}
      {confirming ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-error/40 p-4 lg:max-w-md">
          <p className="m-0 text-sm leading-relaxed">{confirmText ?? t("app.privacy.delete_confirm")}</p>
          <div className="flex gap-3">
            <button type="button" className="btn-primary flex-1 bg-error" disabled={busy} onClick={remove}>{t("app.privacy.delete_yes")}</button>
            <button type="button" className="btn-ghost flex-1" onClick={() => setConfirming(false)}>{t("app.account.cancel")}</button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn-ghost self-start border-error/60 text-error max-sm:w-full" onClick={() => setConfirming(true)}>{t("app.privacy.delete")}</button>
      )}
    </div>
  );
}
