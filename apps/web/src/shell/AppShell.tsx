import type { AppKey } from "@astro/copy";
import type { MouseEvent, ReactNode } from "react";
import { useNavigate } from "react-router";
import { useSession } from "../session";
import { AstroMark } from "@astro/ui";

// The frame every app screen sits in (Stage 2 design): on phones a top bar and bottom tabs, on desktop (≥ 1024 px)
// a side menu, and one content column that starts at the same place on every screen.
export type ShellTab = "today" | "chart" | "numbers" | "ask" | "journal" | "patterns" | "account" | "desk";

const ICONS: Record<ShellTab, ReactNode> = {
  today: <><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></>,
  chart: <><rect x="3" y="3" width="18" height="18" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M3 9h18M3 15h18M9 3v18M15 3v18" fill="none" stroke="currentColor" strokeWidth="1.6" /></>,
  ask: <><path d="M4 5h16v11H9l-5 4z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /><path d="M12 8l.7 1.8 1.8.7-1.8.7L12 13l-.7-1.8-1.8-.7 1.8-.7z" fill="currentColor" /></>,
  journal: <><path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M5 17a3 3 0 0 1 3-3h11" fill="none" stroke="currentColor" strokeWidth="1.6" /></>,
  patterns: <path d="M4 19V9M10 19V5M16 19v-7M22 19H2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />,
  account: <><circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M4 21a8 8 0 0 1 16 0" fill="none" stroke="currentColor" strokeWidth="1.6" /></>,
  numbers: <path d="M9 4L7 20M17 4l-2 16M4 9h16M3 15h16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />,
  desk: <><rect x="3" y="7" width="18" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M8 7V5h8v2" fill="none" stroke="currentColor" strokeWidth="1.6" /></>
};

const ITEMS: { tab: ShellTab; href: string; label: AppKey }[] = [
  { tab: "today", href: "/today", label: "app.tabs.today" },
  { tab: "chart", href: "/chart", label: "app.tabs.chart" },
  { tab: "numbers", href: "/numbers", label: "app.tabs.numbers" },
  { tab: "ask", href: "/ask", label: "app.tabs.ask" },
  { tab: "journal", href: "/journal", label: "app.tabs.journal" },
  { tab: "account", href: "/account", label: "app.tabs.account" }
];


/** Back on a deeper screen: one step back in the app when there is one, otherwise the given screen. */
export function BackLink({ href, label, text }: { href: string; label: string; text?: string }) {
  const navigate = useNavigate();
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0 && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      void navigate(-1);
    }
  };
  // Desktop: a text link naming where it goes ("‹ Desk"); phones: the round glass arrow in the top bar.
  if (text)
    return (
      <a href={href} onClick={onClick} className="mb-4 hidden min-h-11 items-center gap-1 self-start text-sm text-haze no-underline hover:text-moon lg:inline-flex">
        <span aria-hidden="true">‹</span> {text}
      </a>
    );
  return (
    <a href={href} onClick={onClick} aria-label={label} className="glass glass-circle">
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </a>
  );
}

/**
 * `back` and `title` make a deeper screen: the phone top bar shows a back arrow and the screen's name instead of the
 * logo. Patterns lives inside Journal (its switch at the top); Chart shows when Zi Wei is on, Numbers when Numbers is
 * on; readers get Desk. On phones Account is the round button at the top right, not a tab (Numbers spec §2, board N1),
 * so the bar keeps five tabs at most (six with Desk).
 */
export function AppShell({ current, back, title, immersive = false, children }: { current?: ShellTab; back?: string; title?: string; immersive?: boolean; children: ReactNode }) {
  const { t, user, features } = useSession();
  const reader = user?.reader ?? false;
  const items = ITEMS.filter((i) => (i.tab !== "chart" || features?.ziwei) && (i.tab !== "numbers" || features?.numbers));
  const phoneTabs = [...items.filter((i) => i.tab !== "account"), ...(reader ? [{ tab: "desk" as const, href: "/desk", label: "app.tabs.desk" as const }] : [])];
  const phoneCurrent = current === "patterns" ? "journal" : current;
  // The desktop back link names its tab when it goes to one ("‹ Desk"), otherwise just "Back".
  const parent = back ? [...ITEMS, { tab: "desk" as const, href: "/desk", label: "app.tabs.desk" as const }].find((i) => i.href === back) : undefined;
  return (
    <div className="lg:flex lg:min-h-dvh">
      <header className={`sticky top-0 z-30 h-14 items-center gap-1 px-2 backdrop-blur lg:hidden ${immersive ? "hidden" : "flex"} ${back ? "bg-night/70" : "border-b border-accent/12 bg-night/95"}`}>
        {back ? (
          <>
            <BackLink href={back} label={t("app.layout.back")} />
            <span className="min-w-0 flex-1 truncate text-center text-base font-semibold">{title}</span>
            <span aria-hidden="true" className="w-11 flex-none" />
          </>
        ) : (
          <>
            <a href="/today" className="flex min-h-11 items-center gap-2 px-3 text-moon no-underline">
              <AstroMark size={20} />
              <span className="font-display text-[22px] font-semibold lowercase tracking-[-0.03em]">Astro</span>
            </a>
            {user ? (
              <a href="/account" aria-label={t("app.tabs.account")} aria-current={current === "account" ? "page" : undefined} className={`ml-auto mr-1 flex size-11 items-center justify-center rounded-full border no-underline ${current === "account" ? "border-accent text-accent" : "border-accent/25 text-haze"}`}>
                <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">{ICONS.account}</svg>
              </a>
            ) : (
              <a href="/sign-in" className="ml-auto flex min-h-11 items-center px-3 text-sm font-medium no-underline">{t("app.layout.sign_in")}</a>
            )}
          </>
        )}
      </header>
      {/* Desktop side menu: an inset glass panel floating 10 px in from the edges (liquid glass, board L5). */}
      <aside className="glass hidden lg:sticky lg:top-2.5 lg:m-2.5 lg:flex lg:h-[calc(100dvh-20px)] lg:w-[244px] lg:flex-none lg:flex-col lg:gap-6 lg:rounded-[22px] lg:px-3 lg:py-5">
        <a href="/today" className="flex items-center gap-2 px-3 py-1 text-moon no-underline">
          <AstroMark size={22} />
          <span className="font-display text-2xl font-semibold lowercase tracking-[-0.03em]">Astro</span>
        </a>
        <nav aria-label={t("app.nav.label")} className="flex flex-col gap-1">
          {items.map((i) => (
            <a key={i.tab} href={i.href} aria-current={i.tab === phoneCurrent ? "page" : undefined} className={`flex min-h-11 items-center gap-3 rounded-full px-3 text-[15px] no-underline ${i.tab === phoneCurrent ? "glass-lens font-semibold text-moon" : "text-haze"}`}>
              <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">{ICONS[i.tab]}</svg>
              {t(i.label)}
            </a>
          ))}
          {reader ? (
            <a href="/desk" aria-current={current === "desk" ? "page" : undefined} className={`flex min-h-11 items-center gap-3 rounded-full px-3 text-[15px] no-underline ${current === "desk" ? "glass-lens font-semibold text-moon" : "text-haze"}`}>
              <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">{ICONS.desk}</svg>
              {t("app.tabs.desk")}
            </a>
          ) : null}
        </nav>
        {user ? (
          <a href="/account" className="mt-auto flex flex-col gap-0.5 rounded-2xl bg-night/40 p-3 text-xs text-haze no-underline">
            <span className="truncate text-sm text-moon">{user.email}</span>
            <span>{reader ? t("app.nav.account_reader") : t("app.nav.account_free")} · {user.twoFactor ? t("app.nav.two_step_on") : t("app.nav.two_step_off")}</span>
          </a>
        ) : (
          <div className="mt-auto flex flex-col gap-2">
            <a href="/sign-up" className="btn-ghost min-h-11 text-sm">{t("app.today.sign_up")}</a>
            <a href="/sign-in" className="flex min-h-11 items-center justify-center text-sm no-underline">{t("app.layout.sign_in")}</a>
          </div>
        )}
      </aside>
      <div className={`min-w-0 flex-1 ${immersive ? "reading-sky [--bar-offset:0px]" : ""}`}>
        <div className={`mx-auto w-full max-w-[560px] px-5 pt-5 lg:mx-0 lg:max-w-[1056px] lg:px-12 lg:pb-16 lg:pt-10 ${immersive ? "pb-10" : "pb-28"}`}>
          {back && !immersive ? <BackLink href={back} label={t("app.layout.back")} text={parent ? t(parent.label) : t("app.layout.back")} /> : null}
          {children}
        </div>
      </div>
      <nav aria-label={t("app.tabs.label")} className={`fixed inset-x-0 bottom-0 z-30 border-t border-accent/15 bg-[#0A0E1A] pb-[env(safe-area-inset-bottom)] lg:hidden ${immersive ? "hidden" : ""}`}>
        <ul className="mx-auto m-0 flex max-w-[560px] list-none p-0">
          {phoneTabs.map((i) => (
            <li key={i.tab} className="flex-1">
              <a href={i.href} aria-current={i.tab === phoneCurrent ? "page" : undefined} className={`flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] no-underline ${i.tab === phoneCurrent ? "text-accent" : "text-muted"}`}>
                <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">{ICONS[i.tab]}</svg>
                {t(i.label)}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
