/** A Text screen address: the tab, the language (English unless 中文) and, optionally, a line to open. */
export function textHref(tab: "landing" | "app" | "email" | "legal", locale: "en" | "zh", key?: string): string {
  const sp = new URLSearchParams();
  if (tab !== "landing") sp.set("tab", tab);
  if (locale === "zh" && tab !== "legal") sp.set("lang", "zh");
  if (key) sp.set("key", key);
  const q = sp.toString();
  return q ? `/text?${q}` : "/text";
}
