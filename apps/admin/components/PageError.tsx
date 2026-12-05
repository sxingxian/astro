"use client";

import { useEffect, useState } from "react";
import { isStaleChunk, reloadOnce } from "@/lib/stale";

/**
 * Shown when a portal page throws. A page file from before the latest deploy reloads once; anything else shows a
 * plain message and the error's reference (Next's digest, which matches the Worker log), never the error itself.
 */
export function PageError({ error }: { error: Error & { digest?: string } }) {
  const [failed, setFailed] = useState(() => !isStaleChunk(error));
  useEffect(() => {
    if (!failed && reloadOnce()) return;
    console.error(error);
    setFailed(true);
  }, [error, failed]);
  if (!failed) return <p className="m-0 text-sm text-muted" role="status">Loading the latest version…</p>;
  return (
    <section className="panel p-6 flex flex-col gap-3" aria-labelledby="page-error" role="alert">
      <h1 id="page-error" className="m-0 text-[22px] font-semibold">This page couldn&apos;t load</h1>
      <p className="m-0 text-sm text-muted">Try again. If it keeps happening, send the reference below to whoever looks after Astro.</p>
      {error.digest ? <p className="m-0 text-xs text-muted">Reference: <code>{error.digest}</code></p> : null}
      <div>
        <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Try again</button>
      </div>
    </section>
  );
}
