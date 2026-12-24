import type { AppKey } from "@astro/copy";
import type { MouseEvent, ReactNode } from "react";
import { useNavigate } from "react-router";
import { useSession } from "../session";
import { World } from "../world/World";

// The frame every app screen sits in (Horizon, owner 24 Dec): the glass world low on every screen, the menu as plain words
// (on phones along the bottom, on the world; from 1024 px across the top) and one content column in the middle.
export type ShellTab = "today" | "chart" | "numbers" | "ask" | "journal" | "patterns" | "account" | "desk";

const ACCOUNT_ICON = <><circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M4 21a8 8 0 0 1 16 0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></>;

const ITEMS: { tab: ShellTab; href: string; label: AppKey }[] = [
  { tab: "today", href: "/today", label: "app.tabs.today" },
  { tab: "chart", href: "/chart", label: "app.tabs.chart" },
  { tab: "numbers", href: "/numbers", label: "app.tabs.numbers" },
  { tab: "journal", href: "/journal", label: "app.tabs.journal" },
  { tab: "ask", href: "/ask", label: "app.tabs.ask" },
  { tab: "account", href: "/account", label: "app.tabs.account" }
];
const DESK = { tab: "desk", href: "/desk", label: "app.tabs.desk" } as const satisfies (typeof ITEMS)[number];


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

const Account = ({ label, current }: { label: string; current: boolean }) => (
  <a href="/account" aria-label={label} aria-current={current ? "page" : undefined} className="menu-link relative size-11 flex-none">
    <svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true">{ACCOUNT_ICON}</svg>
    <span aria-hidden="true" className="menu-dot absolute bottom-0" />
  </a>
);

/**
 * `back` and `title` make a deeper screen: the phone top bar shows a back arrow and the screen's name instead of the
 * name. Patterns lives inside Journal (its switch at the top); Chart shows when Zi Wei is on, Numbers when Numbers is
 * on; readers get Desk. Account is the round button at the top right, so the menu keeps five words at most (six with
 * Desk). Reading screens (`immersive`) hide the world and the phone menu, and draw their own top bar.
 */
export function AppShell({ current, back, title, immersive = false, children }: { current?: ShellTab; back?: string; title?: string; immersive?: boolean; children: ReactNode }) {
  const { t, user, features } = useSession();
  const reader = user?.reader ?? false;
  const items = [
    ...ITEMS.filter((i) => i.tab !== "account" && (i.tab !== "chart" || features?.ziwei) && (i.tab !== "numbers" || features?.numbers)),
    ...(reader ? [DESK] : [])
  ];
  const here = current === "patterns" ? "journal" : current;
  // The desktop back link names its tab when it goes to one ("‹ Desk"), otherwise just "Back".
  const parent = back ? [...ITEMS, DESK].find((i) => i.href === back) : undefined;
  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip">
      <header className={`sticky top-0 z-30 h-14 flex-none items-center px-2 lg:hidden ${immersive ? "hidden" : "flex"} ${back ? "bg-night/80 backdrop-blur" : "top-fade"}`}>
        {back ? (
          <>
            <BackLink href={back} label={t("app.layout.back")} />
            <span className="min-w-0 flex-1 truncate text-center text-base text-haze">{title}</span>
            <span aria-hidden="true" className="w-11 flex-none" />
          </>
        ) : (
          <>
            <a href="/today" className="wordmark flex min-h-11 items-center px-3 text-base">Astro</a>
            <span className="ml-auto flex items-center">
              {user ? <Account label={t("app.tabs.account")} current={current === "account"} /> : <a href="/sign-in" className="menu-link px-3 text-base text-moon">{t("app.layout.sign_in")}</a>}
            </span>
          </>
        )}
      </header>
      <header className="sticky top-0 z-30 hidden h-[76px] flex-none grid-cols-[1fr_auto_1fr] items-center gap-6 top-fade px-10 lg:grid">
        <a href="/today" className="wordmark flex min-h-11 items-center justify-self-start text-[19px]">Astro</a>
        <nav aria-label={t("app.nav.label")} className="flex gap-1.5">
          {items.map((i) => (
            <a key={i.tab} href={i.href} aria-current={i.tab === here ? "page" : undefined} className="menu-link relative px-4 text-[17px]">
              {t(i.label)}
              <span aria-hidden="true" className="menu-dot absolute bottom-1" />
            </a>
          ))}
        </nav>
        <span className="flex items-center gap-2 justify-self-end">
          {user ? (
            <Account label={t("app.tabs.account")} current={current === "account"} />
          ) : (
            <>
              <a href="/sign-in" className="menu-link px-4 text-base">{t("app.layout.sign_in")}</a>
              <a href="/sign-up" className="btn-ghost self-center">{t("app.today.sign_up")}</a>
            </>
          )}
        </span>
      </header>
      <div className={`min-w-0 flex-1 ${immersive ? "reading-sky [--bar-offset:0px]" : ""}`}>
        <div className={`mx-auto w-full max-w-[560px] px-5 pt-5 lg:max-w-[1056px] lg:px-12 lg:pb-32 lg:pt-6 ${immersive ? "pb-10" : "pb-44"}`}>
          {back && !immersive ? <BackLink href={back} label={t("app.layout.back")} text={parent ? t(parent.label) : t("app.layout.back")} /> : null}
          {children}
        </div>
      </div>
      <World away={immersive} />
      <nav aria-label={t("app.tabs.label")} className={`menu-fade fixed inset-x-0 bottom-0 z-30 pb-[calc(var(--safe-bottom)+8px)] lg:hidden ${immersive ? "hidden" : ""}`}>
        <ul className="mx-auto m-0 flex max-w-[560px] list-none justify-between px-2 py-0">
          {items.map((i) => (
            <li key={i.tab} className="flex-auto">
              <a href={i.href} aria-current={i.tab === here ? "page" : undefined} className={`menu-link flex-col gap-1 ${items.length > 5 ? "px-1 text-[14px]" : "px-1.5 text-[15.5px]"}`}>
                {t(i.label)}
                <span aria-hidden="true" className="menu-dot" />
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
