"use client";

import { PageError } from "@/components/PageError";

/** A portal page that throws: the sidebar stays, the page area explains. */
export default function PortalError({ error }: { error: Error & { digest?: string } }) {
  return <PageError error={error} />;
}
