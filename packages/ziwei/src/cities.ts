import { CITY_ROWS } from "./cities-data.ts";

/** A birth city: only its longitude and time zone matter for the chart; the reader also sees its name. */
export interface City {
  id: number;
  name: string;
  /** ISO 3166 country code. */
  country: string;
  longitude: number;
  latitude: number;
  timeZone: string;
}

export const CITIES: readonly City[] = CITY_ROWS.map(([id, name, country, longitude, latitude, timeZone]) => ({ id, name, country, longitude, latitude, timeZone }));

const BY_ID = new Map(CITIES.map((c) => [c.id, c]));
export const cityById = (id: number): City | undefined => BY_ID.get(id);

const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().trim();

/**
 * Cities whose name starts with the query (then contains it), accents ignored, largest places first within each
 * group (the list is stored largest first). `countryNames` adds a country's own words, so "malaysia"
 * finds every Malaysian city.
 */
export function searchCities(query: string, countryNames: Record<string, string> = {}, limit = 8): City[] {
  const q = fold(query);
  if (!q) return [];
  const starts: City[] = [];
  const contains: City[] = [];
  for (const c of CITIES) {
    const name = fold(c.name);
    const country = fold(countryNames[c.country] ?? "");
    if (name.startsWith(q)) starts.push(c);
    else if (name.includes(q) || (country && country.startsWith(q))) contains.push(c);
  }
  return [...starts, ...contains].slice(0, limit);
}
