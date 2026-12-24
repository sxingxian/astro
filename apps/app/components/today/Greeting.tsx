"use client";

import { useEffect, useState } from "react";
import { useLocale, useT } from "../CopyProvider";
import { localGreeting, type DayPart } from "@/lib/greeting";

/**
 * "Good morning. Friday · 27 November", a quiet line above Today's heading (Astro doesn't ask for names, so none is shown). Members' days follow their account's
 * time zone; guests' follow the browser, worked out after the page loads.
 */
export function Greeting({ timeZone, initial }: { timeZone: string | null; initial: { part: DayPart; day: string } }) {
  const t = useT();
  const locale = useLocale();
  const [now, setNow] = useState(initial);
  useEffect(() => setNow(localGreeting(timeZone, new Date(), locale)), [timeZone, locale]);
  const greeting = t(`app.today.greet_${now.part}`);
  return <p className="eyebrow">{t("app.today.greeting", { greeting })} {now.day}</p>;
}

