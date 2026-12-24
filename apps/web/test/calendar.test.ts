import { describe, expect, it } from "vitest";
import { monthDays, monthsBeside } from "../src/journal/calendar";

describe("the Journal's calendar", () => {
  it("starts weeks on Monday and knows each month's length", () => {
    expect(monthDays("2026-12")).toMatchObject({ before: 1 }); // 1 Dec 2026 is a Tuesday
    expect(monthDays("2026-12").days).toHaveLength(31);
    expect(monthDays("2026-02")).toMatchObject({ before: 6 }); // a Sunday
    expect(monthDays("2028-02").days.at(-1)).toBe("2028-02-29");
  });
  it("goes to the nearest month with something in it, and always back to this month", () => {
    const months = ["2026-03", "2026-09"];
    expect(monthsBeside("2026-12", months, "2026-12")).toEqual({ older: "2026-09", newer: null });
    expect(monthsBeside("2026-09", months, "2026-12")).toEqual({ older: "2026-03", newer: "2026-12" });
    expect(monthsBeside("2026-03", months, "2026-12")).toEqual({ older: null, newer: "2026-09" });
  });
});
