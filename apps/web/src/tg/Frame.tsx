import type { ReactNode } from "react";
import { Loading } from "../data";
import { useSession } from "../session";
import type { TgPass, TgReadings, TgState } from "./session";
import { closePage } from "./telegram";

/** A /tg page's frame: no app tabs or menu (Telegram has its own top bar), the app's night sky and width. */
export function TgFrame({ children }: { children: ReactNode }) {
  return <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-6 px-4 pb-10 pt-6">{children}</div>;
}

export function TgHeader({ eyebrow, title, intro }: { eyebrow: string; title: string; intro?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="eyebrow text-accent">{eyebrow}</p>
      <h1 className="m-0 font-display text-4xl font-medium">{title}</h1>
      {intro ? <p className="m-0 text-sm leading-relaxed text-haze">{intro}</p> : null}
    </div>
  );
}

export const BackToChat = () => (
  <button type="button" onClick={closePage} className="btn-ghost self-start">
    {useSession().t("app.tg.back")}
  </button>
);

/** Until the session is known, and when the page can't be used: a short reason and the way back to the chat. */
export function TgGate({ state, children }: { state: TgState; children: (token: string, pass: TgPass, readings: TgReadings) => ReactNode }) {
  const { t } = useSession();
  if (state.status === "loading") return <Loading />;
  if (state.status === "ok") return <>{children(state.token, state.pass, state.readings)}</>;
  const text = t(state.status === "outside" ? "app.tg.outside" : state.status === "off" ? "app.tg.off" : "app.tg.failed");
  return (
    <div className="flex flex-col gap-4">
      <p role="status" className="m-0 rounded-xl bg-accent/8 px-4 py-3 text-sm leading-relaxed text-moon">{text}</p>
      <BackToChat />
    </div>
  );
}

/** "Remember on this phone", or why it can't be offered here. */
export function Remember({ on, onChange, available }: { on: boolean; onChange: (v: boolean) => void; available: boolean }) {
  const { t } = useSession();
  if (!available) return <p className="m-0 text-[12.5px] leading-relaxed text-muted">{t("app.tg.remember_none")}</p>;
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-5 flex-none accent-accent" />
      <span className="flex flex-col gap-0.5">
        <span className="text-[13.5px] text-moon">{t("app.tg.remember")}</span>
        <span className="text-[12.5px] leading-relaxed text-haze">{t("app.tg.remember_help")}</span>
      </span>
    </label>
  );
}

/** The Stars price, as Telegram shows it. */
export const stars = (n: number) => `${n.toLocaleString("en")} ⭐`;
