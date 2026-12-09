// Builds src/cities-data.ts: the birth-city list (about 450 places) with longitude and IANA time zone.
//
// Data: GeoNames (CC BY 4.0, https://www.geonames.org), through the `all-the-cities` npm package; time zones from
// the tz database's zone.tab (public domain). Not a dependency of the monorepo; run it by hand when the list changes:
//
//   mkdir /tmp/cities && cd /tmp/cities && npm i --no-save all-the-cities@3.1.0
//   node packages/ziwei/scripts/build-cities.mjs /tmp/cities/node_modules/all-the-cities/cities.json /usr/share/zoneinfo/zone.tab
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const [citiesPath, zoneTabPath] = process.argv.slice(2);
if (!citiesPath || !zoneTabPath) throw new Error("usage: build-cities.mjs <all-the-cities json or module dir> <zone.tab>");
const all = citiesPath.endsWith(".json") ? JSON.parse(readFileSync(citiesPath, "utf8")) : createRequire(import.meta.url)(citiesPath);

// zone.tab: country, ±DDMM±DDDMM, zone.
const zones = new Map();
for (const line of readFileSync(zoneTabPath, "utf8").split("\n")) {
  if (!line || line.startsWith("#")) continue;
  const [cc, coord, tz] = line.split("\t");
  const m = /^([+-])(\d{2})(\d{2})(\d{2})?([+-])(\d{3})(\d{2})(\d{2})?$/.exec(coord);
  if (!m) continue;
  const lat = (m[1] === "-" ? -1 : 1) * (Number(m[2]) + Number(m[3]) / 60);
  const lon = (m[5] === "-" ? -1 : 1) * (Number(m[6]) + Number(m[7]) / 60);
  if (!zones.has(cc)) zones.set(cc, []);
  zones.get(cc).push({ tz, lat, lon });
}

// Countries with more than one zone: by state or province (GeoNames admin codes), or by name.
const US = {
  AK: "America/Anchorage", HI: "Pacific/Honolulu", AZ: "America/Phoenix", IN: "America/Indiana/Indianapolis", MI: "America/Detroit", KY: "America/Kentucky/Louisville",
  CA: "America/Los_Angeles", NV: "America/Los_Angeles", OR: "America/Los_Angeles", WA: "America/Los_Angeles",
  CO: "America/Denver", ID: "America/Boise", MT: "America/Denver", NM: "America/Denver", UT: "America/Denver", WY: "America/Denver",
  AL: "America/Chicago", AR: "America/Chicago", IL: "America/Chicago", IA: "America/Chicago", KS: "America/Chicago", LA: "America/Chicago",
  MN: "America/Chicago", MS: "America/Chicago", MO: "America/Chicago", NE: "America/Chicago", ND: "America/Chicago", OK: "America/Chicago",
  SD: "America/Chicago", TN: "America/Chicago", TX: "America/Chicago", WI: "America/Chicago"
};
const CA = { "01": "America/Edmonton", "02": "America/Vancouver", "03": "America/Winnipeg", "04": "America/Moncton", "05": "America/St_Johns", "07": "America/Halifax", "08": "America/Toronto", "09": "America/Halifax", "10": "America/Toronto", "11": "America/Regina", "12": "America/Whitehorse", "13": "America/Edmonton", "14": "America/Iqaluit" };
const AU = { "01": "Australia/Sydney", "02": "Australia/Sydney", "03": "Australia/Darwin", "04": "Australia/Brisbane", "05": "Australia/Adelaide", "06": "Australia/Hobart", "07": "Australia/Melbourne", "08": "Australia/Perth" };
const ID_WITA = new Set(["Makassar", "Denpasar", "City of Balikpapan", "Balikpapan", "Manado", "Samarinda", "Banjarmasin", "Kupang", "Mataram", "Palu", "Kendari"]);
const ID_WIT = new Set(["Jayapura", "Ambon", "Sorong"]);

// Single places the rules above get wrong.
const BY_NAME = { "El Paso": "America/Denver", "Nur-Sultan": "Asia/Almaty", Salvador: "America/Bahia" };

function zoneFor(c) {
  if (BY_NAME[c.name]) return BY_NAME[c.name];
  // China keeps one official clock (Beijing time), which birth records use.
  if (c.country === "CN") return "Asia/Shanghai";
  if (c.country === "MY") return ["11", "16", "15"].includes(c.adminCode) ? "Asia/Kuching" : "Asia/Kuala_Lumpur";
  if (c.country === "US") return US[c.adminCode] ?? "America/New_York";
  if (c.country === "CA") return CA[c.adminCode] ?? null;
  if (c.country === "AU") return AU[c.adminCode] ?? null;
  if (c.country === "ID") return ID_WITA.has(c.name) ? "Asia/Makassar" : ID_WIT.has(c.name) ? "Asia/Jayapura" : c.name === "Pontianak" ? "Asia/Pontianak" : "Asia/Jakarta";
  if (c.country === "BR") return "America/Sao_Paulo";
  if (c.country === "MX") return "America/Mexico_City";
  const list = zones.get(c.country);
  if (!list) return null;
  const [lon, lat] = c.loc.coordinates;
  let best = null;
  for (const z of list) {
    const dLat = z.lat - lat;
    const dLon = (z.lon - lon) * Math.cos((lat * Math.PI) / 180);
    const dist = dLat * dLat + dLon * dLon;
    if (!best || dist < best.dist) best = { tz: z.tz, dist };
  }
  return best.tz;
}

const places = all.filter((c) => c.featureClass !== "A" && !["PPLX", "PPLH", "PPLQ", "PPLW"].includes(c.featureCode));
const byPop = (cc) => places.filter((c) => c.country === cc).sort((a, b) => b.population - a.population);

// How many of each country's largest places to keep, beyond the capitals.
const DEPTH = {
  SG: 1, MY: 25, CN: 45, TW: 14, HK: 1, MO: 1, ID: 20, TH: 10, PH: 14, VN: 10, MM: 4, KH: 3, BN: 2, LA: 2,
  JP: 12, KR: 8, IN: 20, LK: 3, BD: 3, PK: 4, AU: 12, NZ: 5, GB: 12, IE: 2, US: 35, CA: 10, FR: 4, DE: 5, NL: 2,
  IT: 3, ES: 3, AE: 3, SA: 2, TR: 2, BR: 3, MX: 3, ZA: 3, RU: 3, EG: 1, NG: 1
};
// Parts of big cities that GeoNames lists as places of their own.
const SKIP = new Set(["Brooklyn", "Queens", "Manhattan", "The Bronx", "Staten Island", "North York", "Scarborough", "Etobicoke", "Kampung Baru Subang", "South Tangerang", "Kowloon", "Tsuen Wan", "Yuen Long Kau Hui", "Iztapalapa", "Ecatepec de Morelos", "Gustavo A. Madero"]);

const chosen = new Map();
const add = (c) => {
  if (SKIP.has(c.name) || chosen.has(c.cityId)) return;
  const tz = zoneFor(c);
  if (!tz) return;
  chosen.set(c.cityId, {
    id: c.cityId,
    name: c.name,
    country: c.country,
    lon: Math.round(c.loc.coordinates[0] * 100) / 100,
    lat: Math.round(c.loc.coordinates[1] * 100) / 100,
    tz,
    pop: c.population
  });
};
for (const c of places.filter((p) => p.featureCode === "PPLC")) add(c);
for (const [cc, n] of Object.entries(DEPTH)) byPop(cc).slice(0, n).forEach(add);
// The world's largest places not already in.
places.slice().sort((a, b) => b.population - a.population).slice(0, 80).forEach(add);

const list = [...chosen.values()].sort((a, b) => b.pop - a.pop || a.id - b.id);
const rows = list.map((c) => `  [${c.id}, ${JSON.stringify(c.name)}, ${JSON.stringify(c.country)}, ${c.lon}, ${c.lat}, ${JSON.stringify(c.tz)}]`);
writeFileSync(
  new URL("../src/cities-data.ts", import.meta.url),
  `// Generated by scripts/build-cities.mjs. Do not edit by hand.\n// Data: GeoNames (CC BY 4.0, https://www.geonames.org); time zones from the tz database (public domain).\n` +
    `/** [GeoNames id, name, country, longitude, latitude, IANA time zone] */\n` +
    `export const CITY_ROWS: readonly (readonly [number, string, string, number, number, string])[] = [\n${rows.join(",\n")}\n];\n`
);
console.log(`${list.length} places`);
