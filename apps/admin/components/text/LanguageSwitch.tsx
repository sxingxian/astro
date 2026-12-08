import Link from "next/link";

/** English / 中文 for the Text and Card library screens: each language has its own drafts, publish and history. */
export function LanguageSwitch({ locale, href }: { locale: "en" | "zh"; href: (locale: "en" | "zh") => string }) {
  return (
    <nav aria-label="Language" className="flex gap-1 rounded-full border border-accent/25 p-1">
      {([["en", "English"], ["zh", "中文"]] as const).map(([l, name]) => (
        <Link prefetch={false}
          key={l}
          href={href(l)}
          lang={l === "zh" ? "zh-Hans" : "en"}
          aria-current={l === locale ? "page" : undefined}
          className={`inline-flex min-h-9 items-center rounded-full px-3.5 text-sm no-underline ${l === locale ? "bg-accent font-semibold text-night" : "text-haze"}`}
        >
          {name}
        </Link>
      ))}
    </nav>
  );
}
