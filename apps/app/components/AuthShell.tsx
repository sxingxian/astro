import type { ReactNode } from "react";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { AstroMark } from "@astro/ui";

/** Sign-in and its friends. Phones: a plain column. Desktop: a framed card in the middle of the screen. */
export function AuthShell({ title, lede, children, footer }: { title: string; lede?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[440px] flex-col gap-7 px-5 py-10 lg:max-w-[520px] lg:justify-center lg:gap-6">
      <a href="/today" className="flex items-center gap-2.5 text-moon no-underline lg:self-center">
        <AstroMark size={22} />
        <span className="font-display text-2xl font-semibold lowercase tracking-[-0.03em]">Astro</span>
      </a>
      <div className="form-card flex flex-col gap-7 lg:rounded-3xl lg:border lg:border-accent/20 lg:bg-ink lg:p-8">
        <div className="flex flex-col gap-2">
          <h1 className="m-0 font-display text-4xl font-medium leading-tight">{title}</h1>
          {lede ? <p className="m-0 leading-relaxed text-haze">{lede}</p> : null}
        </div>
        {children}
      </div>
      {footer ? <div className="text-sm text-haze lg:text-center">{footer}</div> : null}
      <div className="lg:self-center">
        <LanguageSwitch />
      </div>
    </div>
  );
}

export function CheckEmail({ title, lede, note, back }: { title: string; lede: string; note: string; back: string }) {
  return (
    <AuthShell title={title} lede={lede} footer={<a href="/sign-in">{back}</a>}>
      <p className="m-0 text-sm text-muted">{note}</p>
    </AuthShell>
  );
}

export function FormError({ message }: { message: string | null }) {
  return message ? <p role="alert" className="error-text m-0">{message}</p> : null;
}
