"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";

// Every portal <Link> has prefetch={false}: on Workers Free one page render already costs far more than the 10 ms
// CPU allowance, and prefetching the whole nav at once got requests killed (Error 1102, 8 Dec).

/** While its page is on the way, a link shows a pulsing dot; the CSS also highlights it as the page being opened. */
function Label({ text }: { text: string }) {
  const { pending } = useLinkStatus();
  return (
    <>
      {text}
      {pending ? <span className="nav-pending" aria-hidden="true" /> : null}
    </>
  );
}

export function NavLinks({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname();
  return (
    <nav className="nav flex flex-col gap-0.5" aria-label="Admin">
      {items.map((i) => (
        <Link prefetch={false} key={i.href} href={i.href} aria-current={(i.href === "/" ? path === "/" : path.startsWith(i.href)) ? "page" : undefined}>
          <Label text={i.label} />
        </Link>
      ))}
    </nav>
  );
}
