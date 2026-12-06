import type { ReactNode } from "react";
import { useSession } from "../session";
import { BackLink } from "./AppShell";

/**
 * The phone top bar of a reading screen (liquid glass, boards L1, L3, L4): a round glass back button, the centre (the
 * screen's name, the date or the Past / Present / Future switcher) and an end slot for glass buttons. The frame's own
 * top bar and tabs are hidden on these screens. Desktop keeps the side menu and doesn't show this bar.
 */
export function GlassBar({ back, center, end }: { back?: string; center?: ReactNode; end?: ReactNode }) {
  const { t } = useSession();
  return (
    <div className="glass-bar">
      {back ? <BackLink href={back} label={t("app.layout.back")} /> : <span className="w-11" />}
      <div className="flex min-w-0 justify-center">{typeof center === "string" ? <span className="truncate text-base font-semibold">{center}</span> : center}</div>
      <div className="flex min-w-11 justify-end">{end}</div>
    </div>
  );
}
