import { describe, expect, it } from "vitest";
import { addDays, addMonths, clampDay, daysIn, earliest, monthGrid, shiftMonth } from "@/lib/date-field";
import { parseTime } from "@/components/TimePicker";

describe("the date picker's calendar", () => {
  it("counts days in a month, leap years included", () => {
    expect(daysIn(2, 2024)).toBe(29);
    expect(daysIn(2, 2026)).toBe(28);
  });

  it("steps days and months across their edges", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
  });

  it("lays a month out from Sunday", () => {
    const dec = monthGrid("2026-12"); // 1 Dec 2026 is a Tuesday
    expect(dec.slice(0, 3)).toEqual([null, null, "2026-12-01"]);
    expect(dec.at(-1)).toBe("2026-12-31");
    expect(monthGrid("2026-11")[0]).toBe("2026-11-01"); // a Sunday
    expect(monthGrid("2026-08").indexOf("2026-08-01")).toBe(6); // a Saturday
  });

  it("offers ten years back, or further for an older saved day", () => {
    expect(earliest("2026-12-05", "2026-11-01")).toBe("2016-01-01");
    expect(earliest("2026-12-05", "2009-05-04")).toBe("2009-05-04");
  });

  it("moves a month or a year keeping the day, or the month's last day when it's shorter", () => {
    expect(shiftMonth("1992-10-12", 1)).toBe("1992-11-12");
    expect(shiftMonth("2024-01-31", 1)).toBe("2024-02-29");
    expect(shiftMonth("2023-03-31", -1)).toBe("2023-02-28");
    expect(shiftMonth("1992-10-12", -12 * 30)).toBe("1962-10-12");
  });

  it("keeps a day inside the allowed range", () => {
    expect(clampDay("1899-12-31", "1900-01-01", "2026-12-10")).toBe("1900-01-01");
    expect(clampDay("2027-01-01", "1900-01-01", "2026-12-10")).toBe("2026-12-10");
    expect(clampDay("1992-10-12", "1900-01-01", "2026-12-10")).toBe("1992-10-12");
  });

  it("reads a 24-hour time and refuses anything else", () => {
    expect(parseTime("07:45")).toEqual([7, 45]);
    expect(parseTime("23:59")).toEqual([23, 59]);
    for (const bad of ["", "7:45", "24:00", "12:60", "12:5a"]) expect(parseTime(bad)).toBeNull();
  });
});
