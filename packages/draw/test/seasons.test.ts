import { describe, expect, it } from "vitest";
import { SEASON_POSITIONS, isBirthday, nextOpen, openSeasons, seasonOf } from "../src/seasons";

const keys = (day: string, birthday: string | null = null) => openSeasons(day, birthday).map((s) => s.key);

describe("openSeasons", () => {
  it("opens Lunar New Year from the eve to the Lantern Festival", () => {
    expect(keys("2027-02-04")).toEqual([]);
    expect(openSeasons("2027-02-05", null)).toEqual([{ kind: "lny", key: "lny-2027", opens: "2027-02-05", closes: "2027-02-20" }]);
    expect(keys("2027-02-20")).toEqual(["lny-2027"]);
    expect(keys("2027-02-21")).toEqual([]);
    expect(keys("2031-01-22")).toEqual(["lny-2031"]);
  });

  it("opens Mid-Autumn a week before to the day after", () => {
    expect(keys("2027-09-07")).toEqual([]);
    expect(keys("2027-09-08")).toEqual(["mid-autumn-2027"]);
    expect(keys("2027-09-16")).toEqual(["mid-autumn-2027"]);
    expect(keys("2027-09-17")).toEqual([]);
    expect(keys("2028-10-04")).toEqual(["mid-autumn-2028"]);
  });

  it("opens New Year's Eve from 26 Dec to 7 Jan, keyed by the year that starts", () => {
    expect(keys("2026-12-25")).toEqual([]);
    expect(keys("2026-12-26")).toEqual(["new-year-2027"]);
    expect(keys("2027-01-07")).toEqual(["new-year-2027"]);
    expect(keys("2027-01-08")).toEqual([]);
  });

  it("opens the birthday for a week, across the year turn and on 29 Feb", () => {
    expect(keys("2027-03-13", "03-14")).toEqual([]);
    expect(keys("2027-03-14", "03-14")).toEqual(["birthday-2027"]);
    expect(keys("2027-03-20", "03-14")).toEqual(["birthday-2027"]);
    expect(keys("2027-03-21", "03-14")).toEqual([]);
    expect(keys("2027-01-03", "12-30")).toEqual(["new-year-2027", "birthday-2026"]);
    expect(keys("2027-02-28", "02-29")).toEqual(["birthday-2027"]);
    expect(keys("2028-02-28", "02-29")).toEqual([]);
    expect(keys("2028-02-29", "02-29")).toEqual(["birthday-2028"]);
  });

  it("knows nothing past the table", () => {
    expect(keys("2036-01-28")).toEqual([]);
    expect(nextOpen("lny", "2035-03-01")).toBeNull();
  });
});

describe("nextOpen", () => {
  it("gives the window open now or the next one", () => {
    expect(nextOpen("lny", "2026-12-01")).toEqual({ opens: "2027-02-05", closes: "2027-02-20" });
    expect(nextOpen("lny", "2027-02-20")).toEqual({ opens: "2027-02-05", closes: "2027-02-20" });
    expect(nextOpen("lny", "2027-02-21")).toEqual({ opens: "2028-01-25", closes: "2028-02-09" });
    expect(nextOpen("mid_autumn", "2026-12-01")).toEqual({ opens: "2027-09-08", closes: "2027-09-16" });
    expect(nextOpen("new_year", "2026-12-01")).toEqual({ opens: "2026-12-26", closes: "2027-01-07" });
    expect(nextOpen("new_year", "2027-01-05")).toEqual({ opens: "2026-12-26", closes: "2027-01-07" });
    expect(nextOpen("birthday", "2026-12-01")).toBeNull();
  });
});

describe("helpers", () => {
  it("reads keys and birthdays", () => {
    expect(seasonOf("lny-2027")).toBe("lny");
    expect(seasonOf("mid-autumn-2030")).toBe("mid_autumn");
    expect(seasonOf("new-year-2028")).toBe("new_year");
    expect(seasonOf("birthday-2027")).toBe("birthday");
    expect(seasonOf("easter-2027")).toBeNull();
    expect(isBirthday("02-29")).toBe(true);
    expect(isBirthday("02-30")).toBe(false);
    expect(isBirthday("13-01")).toBe(false);
    expect(isBirthday("1-1")).toBe(false);
    expect(SEASON_POSITIONS.lny).toHaveLength(4);
    expect(SEASON_POSITIONS.birthday).toHaveLength(3);
  });
});
