/** A month ("2026-12") as a calendar with Monday first: how many empty places come before the 1st, and its days. */
export function monthDays(month: string): { before: number; days: string[] } {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { before: (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7, days: Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`) };
}

/** Where the arrows go: the nearest month with something in it each way, and always back to this month. */
export function monthsBeside(month: string, months: string[], now: string): { older: string | null; newer: string | null } {
  const all = [...new Set([...months, now])].sort();
  return { older: all.filter((m) => m < month).at(-1) ?? null, newer: all.find((m) => m > month) ?? null };
}
