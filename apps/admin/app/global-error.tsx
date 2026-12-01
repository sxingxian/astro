"use client";

import { PageError } from "@/components/PageError";
import "./globals.css";

/** The root layout itself failed (or the portal layout, e.g. staff lookup), so this brings its own page. */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  return (
    <html lang="en">
      <body>
        <main id="main" className="mx-auto max-w-xl px-6 py-16">
          <PageError error={error} />
        </main>
      </body>
    </html>
  );
}
