import { describe, expect, it } from "vitest";
import { CITIES, cityById, searchCities } from "../src/cities.ts";

describe("cities", () => {
  it("has about 500 places with unique ids and real time zones", () => {
    expect(CITIES.length).toBeGreaterThan(450);
    expect(new Set(CITIES.map((c) => c.id)).size).toBe(CITIES.length);
    for (const c of CITIES) {
      expect(() => new Intl.DateTimeFormat("en", { timeZone: c.timeZone }), c.name).not.toThrow();
      expect(Math.abs(c.longitude)).toBeLessThanOrEqual(180);
    }
  });

  it("uses the official clock where it differs from the nearest zone", () => {
    for (const c of CITIES.filter((x) => x.country === "CN")) expect(c.timeZone, c.name).toBe("Asia/Shanghai");
    expect(searchCities("Kota Kinabalu")[0]?.timeZone).toBe("Asia/Kuching");
    expect(searchCities("Kuala Lumpur")[0]?.timeZone).toBe("Asia/Kuala_Lumpur");
    expect(searchCities("Medan")[0]?.timeZone).toBe("Asia/Jakarta");
    expect(searchCities("Houston")[0]?.timeZone).toBe("America/Chicago");
  });

  it("finds by the start of a name first, accents ignored, and by country words", () => {
    expect(searchCities("singa")[0]?.name).toBe("Singapore");
    expect(searchCities("montreal")[0]?.name).toBe("Montréal");
    expect(searchCities("kuala")[0]?.name).toBe("Kuala Lumpur");
    expect(searchCities("malaysia", { MY: "Malaysia" }, 50).every((c) => c.country === "MY")).toBe(true);
    expect(searchCities("  ")).toEqual([]);
  });

  it("looks up by id", () => {
    expect(cityById(1880252)?.name).toBe("Singapore");
    expect(cityById(-1)).toBeUndefined();
  });
});
