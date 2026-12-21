import { describe, expect, it } from "vitest";
import { buildExport, type ExportPart } from "../lib/export";

type Page = { rows: unknown[]; next: string | null };

const pages: Record<ExportPart, Page[]> = {
  account: [{ rows: [{ email: "a@example.com", name: "", timeZone: "Asia/Singapore", joined: "2026-11-01" }], next: null }],
  readings: [{ rows: [{ date: "2026-11-01" }, { date: "2026-11-02" }], next: "c1" }, { rows: [{ date: "2026-11-03" }], next: null }],
  paid: [{ rows: [], next: null }],
  ziwei: [{ rows: [], next: null }],
  ziwei_journal: [{ rows: [], next: null }],
  ziwei_people: [{ rows: [], next: null }],
  numbers: [{ rows: [{ birth: "1990-05-14", calculateAs: "male", expression: null, sounds: true }], next: null }],
  passes: [{ rows: [{ days: 14, status: "paid", startsOn: "2026-12-09", endsOn: "2026-12-22" }], next: null }]
};

function fakeFetch(fail?: { part: ExportPart; cursor: string | null }) {
  const calls: string[] = [];
  const fetchPage = async (part: ExportPart, cursor: string | null, includePrivate: boolean): Promise<Page> => {
    calls.push(`${part}:${cursor ?? "-"}:${includePrivate}`);
    if (fail && fail.part === part && fail.cursor === cursor) throw new Error("network");
    return pages[part][cursor ? 1 : 0]!;
  };
  return { fetchPage, calls };
}

describe("buildExport", () => {
  it("joins every page of every part into one file and reports progress", async () => {
    const { fetchPage, calls } = fakeFetch();
    const seen: number[] = [];
    const blob = await buildExport(fetchPage, true, (n) => seen.push(n), new Date("2026-11-30T04:00:00Z"));
    expect(blob.type).toBe("application/json");
    const file = JSON.parse(await blob.text());
    expect(Object.keys(file)).toEqual(["about", "exportedAt", "account", "readings", "paid", "ziwei", "ziweiJournal", "ziweiKept", "numbers", "passes"]);
    expect(file.exportedAt).toBe("2026-11-30T04:00:00.000Z");
    expect(file.account).toEqual(pages.account[0]!.rows[0]);
    expect(file.readings.map((r: { date: string }) => r.date)).toEqual(["2026-11-01", "2026-11-02", "2026-11-03"]);
    expect(file.paid).toEqual([]);
    expect(file.ziwei).toBeNull();
    expect(file.numbers).toEqual(pages.numbers[0]!.rows[0]);
    expect(seen).toEqual([2, 3]);
    expect(calls).toEqual(["account:-:true", "readings:-:true", "readings:c1:true", "paid:-:true", "ziwei:-:true", "ziwei_journal:-:true", "ziwei_people:-:true", "numbers:-:true", "passes:-:true"]);
  });

  it("makes no file when any page fails", async () => {
    const { fetchPage } = fakeFetch({ part: "readings", cursor: "c1" });
    await expect(buildExport(fetchPage, false, () => {})).rejects.toThrow();
  });
});
