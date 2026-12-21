/** "Download my data" (Plan 5 Part 2): joins the API's pages into one JSON file, in the browser. */
export type ExportPart = "account" | "readings" | "paid" | "ziwei" | "ziwei_journal" | "ziwei_people" | "numbers" | "passes";
type Page = { rows: unknown[]; next: string | null };
export type FetchPage = (part: ExportPart, cursor: string | null, includePrivate: boolean) => Promise<Page>;

const ABOUT =
  "Your Astro data: your account, your free and own-deck readings (with cards, notes and check-ins) and your paid readings (with any review you wrote of a reader) and, if you saved them, your Zi Wei birth details and chart (with the Zi Wei readings saved in your Journal, and the charts you keep for other people) and your Numbers details, and any Daily passes. Dates are your local day; finishedAt is in UTC.";

async function allRows(fetchPage: FetchPage, part: ExportPart, includePrivate: boolean, onPage?: (total: number) => void): Promise<unknown[]> {
  const rows: unknown[] = [];
  let cursor: string | null = null;
  do {
    const page: Page = await fetchPage(part, cursor, includePrivate);
    rows.push(...page.rows);
    onPage?.(rows.length);
    cursor = page.next;
  } while (cursor);
  return rows;
}

/** Builds the whole file, or rejects (no file at all) if any page fails. `onProgress` gets the readings so far. */
export async function buildExport(fetchPage: FetchPage, includePrivate: boolean, onProgress: (readings: number) => void, now: Date = new Date()): Promise<Blob> {
  const [account] = await allRows(fetchPage, "account", includePrivate);
  const readings = await allRows(fetchPage, "readings", includePrivate, onProgress);
  const paid = await allRows(fetchPage, "paid", includePrivate);
  const [ziwei] = await allRows(fetchPage, "ziwei", includePrivate);
  const ziweiJournal = await allRows(fetchPage, "ziwei_journal", includePrivate);
  const ziweiKept = await allRows(fetchPage, "ziwei_people", includePrivate);
  const [numbers] = await allRows(fetchPage, "numbers", includePrivate);
  const passes = await allRows(fetchPage, "passes", includePrivate);
  const file = { about: ABOUT, exportedAt: now.toISOString(), account: account ?? null, readings, paid, ziwei: ziwei ?? null, ziweiJournal, ziweiKept, numbers: numbers ?? null, passes };
  return new Blob([JSON.stringify(file, null, 2)], { type: "application/json" });
}

/** The real page fetcher: same-origin GET with the person's cookie. */
export const fetchExportPage: FetchPage = async (part, cursor, includePrivate) => {
  const q = new URLSearchParams({ part });
  if (cursor) q.set("cursor", cursor);
  if (includePrivate) q.set("private", "1");
  const res = await fetch(`/api/export?${q}`, { credentials: "same-origin", headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`export_${res.status}`);
  return (await res.json()) as Page;
};
