/**
 * Chinese wording and card meanings, each its own file, fetched only when a page is shown in Chinese, before its
 * first screen renders. English pages never download them.
 */
type Meanings = typeof import("@astro/meanings/zh");
let meanings: Meanings | null = null;

/** The Chinese card meanings, once loaded. */
export const chineseMeanings = (): Meanings | null => meanings;

/** Loads both, once; returns the Chinese app wording defaults. */
export async function loadChinese(): Promise<Readonly<Record<string, string>>> {
  const [m, wording] = await Promise.all([import("@astro/meanings/zh"), import("@astro/copy/zh/app")]);
  meanings = m;
  return wording.zhApp;
}
