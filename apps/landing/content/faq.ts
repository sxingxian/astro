import { wording, type Locale } from "./copy";
import type { ServiceId } from "./site";

/** The home page's questions, in page order. */
const HOME = ["one", "ziwei", "birth", "guide", "two", "three", "four", "five", "six"] as const;

export function homeFaq(lang: Locale) {
  const { copy } = wording(lang);
  return HOME.map((n) => ({ q: copy(`landing.faq.${n}_q`), a: copy(`landing.faq.${n}_a`) }));
}

/** A service page's five questions. */
export function serviceFaq(service: ServiceId, lang: Locale) {
  const { copy } = wording(lang);
  return ([1, 2, 3, 4, 5] as const).map((i) => ({ q: copy(`landing.page_${service}.q${i}`), a: copy(`landing.page_${service}.a${i}`) }));
}
