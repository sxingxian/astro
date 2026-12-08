import { describe, expect, it } from "vitest";
import { addDays, addMonths, daysIn, earliest, monthGrid } from "@/lib/date-field";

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
});
