import type { Role } from "@astro/server";
import { Brand } from "./Brand";
import { MobileMenu } from "./MobileMenu";
import { NavLinks } from "./NavLinks";
import { SignOutButton } from "./SignOutButton";

type Props = { items: { href: string; label: string }[]; email: string; role: Role };

/** Who's signed in, and the way out: at the foot of the side menu, and of the phone menu. */
function Account({ email, role }: Pick<Props, "email" | "role">) {
  return (
    <div className="mt-auto flex flex-col gap-3">
      <div className="p-3 rounded-xl border border-accent/14 text-xs text-muted leading-relaxed">
        Signed in as <span className="text-moon break-all">{email}</span>
        <br />
        <span className="capitalize">{role}</span> · 2-step on
      </div>
      <SignOutButton />
    </div>
  );
}

/**
 * The portal's menu from the Plan 3 mockups, items already filtered by role. From 1024 px it's the side menu; narrower,
 * a top bar whose Menu button opens the same links in a panel, so a page's own content starts at the top of the screen.
 */
export function Sidebar({ items, email, role }: Props) {
  return (
    <>
      <aside className="max-lg:hidden flex-[0_0_240px] box-border px-3.5 py-5 border-r border-accent/12 bg-deep flex flex-col gap-4.5 sticky top-0 h-screen overflow-y-auto">
        <div className="flex items-center gap-2 px-2 py-1">
          <Brand />
          <span className="text-[11px] text-muted ml-auto">Admin</span>
        </div>
        <NavLinks items={items} />
        <Account email={email} role={role} />
      </aside>
      <MobileMenu>
        <NavLinks items={items} />
        <Account email={email} role={role} />
      </MobileMenu>
    </>
  );
}
