import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const citiesPath = "/tmp/cities500.txt";
const adminPath = "/tmp/admin1CodesASCII.txt";
const locationDir = path.join(root, "data", "locations");
const nasaCachePath = "/tmp/reloquay-nasa.json";

function strip(value) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function slug(value) {
  return strip(value).replace(/ /g, "").slice(0, 40);
}

const SKIP = new Set(["PPLX", "PPLH", "PPLQ", "PPLW"]);
const ALIASES = {
  "DE:RP": ["rheinland pfalz"],
};
const OVERSEAS = {
  "FR:GUA": "GP",
  "FR:MTQ": "MQ",
  "FR:GUF": "GF",
  "FR:LRE": "RE",
  "FR:MAY": "YT",
};

function parseCities() {
  const byCountry = new Map();
  for (const line of fs.readFileSync(citiesPath, "utf8").split("\n")) {
    if (!line) continue;
    const parts = line.split("\t");
    if (parts[6] !== "P" || !parts[7]?.startsWith("PPL") || SKIP.has(parts[7])) continue;
    const row = {
      name: parts[1],
      lat: Number(parts[4]),
      lon: Number(parts[5]),
      admin1: parts[10],
      pop: Number(parts[14]) || 0,
      tz: parts[17] || null,
    };
    const list = byCountry.get(parts[8]) ?? [];
    list.push(row);
    byCountry.set(parts[8], list);
  }
  return byCountry;
}

function parseAdmin() {
  const byCountry = new Map();
  for (const line of fs.readFileSync(adminPath, "utf8").split("\n")) {
    if (!line) continue;
    const [id, name, ascii] = line.split("\t");
    const [cc, code] = id.split(".");
    const row = { code, key: strip(name), asciiKey: strip(ascii ?? name) };
    const list = byCountry.get(cc) ?? [];
    list.push(row);
    byCountry.set(cc, list);
  }
  return byCountry;
}

function largest(rows) {
  let best = null;
  for (const row of rows) {
    if (!best || row.pop > best.pop) best = row;
  }
  return best;
}

function matchAdmin(country, division, admins) {
  const list = admins.get(country) ?? [];
  const byCode = list.find((row) => row.code.toLowerCase() === division.code.toLowerCase());
  if (byCode) return byCode;
  const names = new Set([
    strip(division.name.en),
    strip(division.name.fr),
    ...(ALIASES[`${country}:${division.code}`] ?? []),
  ]);
  return list.find((row) => names.has(row.key) || names.has(row.asciiKey)) ?? null;
}

function nearestZone(rows, lat, lon, name) {
  const key = strip(name);
  let named = null;
  for (const row of rows ?? []) {
    if (strip(row.name) === key && (!named || row.pop > named.pop)) named = row;
  }
  if (named?.tz) return named.tz;
  let best = null;
  let bestDistance = Infinity;
  for (const row of rows ?? []) {
    if (!row.tz) continue;
    const distance = (row.lat - lat) ** 2 + (row.lon - lon) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = row;
    }
  }
  return best?.tz ?? null;
}

function validZone(zone) {
  if (!zone) return null;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone }).format(new Date());
    return zone;
  } catch {
    return null;
  }
}

const cities = parseCities();
const admins = parseAdmin();
const zones = new Map();
const ids = new Set();
let added = 0;
const unmatched = [];

for (const file of fs.readdirSync(locationDir).filter((name) => name.endsWith(".json") && !name.startsWith("_"))) {
  const full = path.join(locationDir, file);
  const country = JSON.parse(fs.readFileSync(full, "utf8"));
  let changed = false;
  for (const division of country.divisions) {
    for (const city of division.cities) ids.add(city.id);
    if (division.cities.length > 0) continue;
    const overseas = OVERSEAS[`${country.code}:${division.code}`];
    const admin = overseas ? null : matchAdmin(country.code, division, admins);
    const pool = overseas
      ? (cities.get(overseas) ?? [])
      : (cities.get(country.code) ?? []).filter((row) => row.admin1 === admin?.code);
    const pick = largest(pool);
    if (!pick) {
      unmatched.push(`${country.code}:${division.code}`);
      continue;
    }
    let id = `${country.code.toLowerCase()}-${division.code.toLowerCase()}-${slug(pick.name)}`;
    if (ids.has(id)) id = `${id}-${division.code.toLowerCase()}`;
    ids.add(id);
    division.cities.push({
      id,
      name: { en: pick.name, fr: pick.name },
      aliases: [pick.name],
      metro: null,
      lat: Math.round(pick.lat * 1e5) / 1e5,
      lon: Math.round(pick.lon * 1e5) / 1e5,
    });
    zones.set(id, pick.tz);
    added += 1;
    changed = true;
    console.log(`city ${id} ← ${pick.name} (${pick.pop.toLocaleString("en-US")})`);
  }
  if (changed) {
    const note = " The largest city is listed for each division that had none.";
    const noteFr = " La plus grande ville est indiquée pour chaque division qui n'en avait pas.";
    if (country.coverageNote) {
      if (!country.coverageNote.en.includes("largest city")) country.coverageNote.en += note;
      if (!country.coverageNote.fr.includes("plus grande ville")) country.coverageNote.fr += noteFr;
    }
    fs.writeFileSync(full, `${JSON.stringify(country, null, 2)}\n`);
  }
}

console.log(`added ${added} cities`);
if (unmatched.length) console.log("unmatched", unmatched.join(", "));

const allCities = [];
for (const file of fs.readdirSync(locationDir).filter((name) => name.endsWith(".json") && !name.startsWith("_"))) {
  const country = JSON.parse(fs.readFileSync(path.join(locationDir, file), "utf8"));
  const pool = cities.get(country.code) ?? [];
  for (const division of country.divisions) {
    for (const city of division.cities) {
      const tz = validZone(zones.get(city.id) ?? nearestZone(pool, city.lat, city.lon, city.name.en));
      allCities.push({ id: city.id, lat: city.lat, lon: city.lon, tz });
    }
  }
}

const nasaCache = fs.existsSync(nasaCachePath) ? JSON.parse(fs.readFileSync(nasaCachePath, "utf8")) : {};

function mean(table, months) {
  const values = months.map((month) => table[month]);
  if (values.some((value) => typeof value !== "number" || value < -80)) return null;
  return Math.round((values.reduce((total, value) => total + value, 0) / values.length) * 10) / 10;
}

async function fetchClimate(lat, lon) {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  if (nasaCache[key]) return nasaCache[key];
  const url = `https://power.larc.nasa.gov/api/temporal/climatology/point?parameters=T2M&community=RE&longitude=${lon}&latitude=${lat}&format=JSON`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  const body = await response.json();
  const table = body?.properties?.parameter?.T2M;
  const temperatureC = table
    ? {
        spring: mean(table, ["MAR", "APR", "MAY"]),
        summer: mean(table, ["JUN", "JUL", "AUG"]),
        autumn: mean(table, ["SEP", "OCT", "NOV"]),
        winter: mean(table, ["DEC", "JAN", "FEB"]),
      }
    : null;
  const stored = temperatureC && Object.values(temperatureC).every((value) => value != null) ? temperatureC : null;
  nasaCache[key] = stored;
  return stored;
}

async function pool(items, limit, task) {
  const results = new Array(items.length);
  let index = 0;
  async function worker() {
    while (index < items.length) {
      const current = index;
      index += 1;
      results[current] = await task(items[current], current);
    }
  }
  await Promise.all(Array.from({ length: limit }, () => worker()));
  return results;
}

console.log(`climate for ${allCities.length} cities`);
let climateDone = 0;
await pool(allCities, 6, async (city) => {
  try {
    city.temperatureC = await fetchClimate(city.lat, city.lon);
  } catch (error) {
    console.error("climate", city.id, error instanceof Error ? error.message : error);
    city.temperatureC = null;
  }
  climateDone += 1;
  if (climateDone % 40 === 0) {
    fs.writeFileSync(nasaCachePath, JSON.stringify(nasaCache));
    console.log(`climate ${climateDone}/${allCities.length}`);
  }
});
fs.writeFileSync(nasaCachePath, JSON.stringify(nasaCache));

const facts = { cities: {} };
for (const city of allCities) {
  facts.cities[city.id] = {
    timezone: city.tz,
    ...(city.temperatureC ? { temperatureC: city.temperatureC } : {}),
  };
}
fs.mkdirSync(path.join(root, "data", "places"), { recursive: true });
fs.writeFileSync(path.join(root, "data", "places", "facts.json"), `${JSON.stringify(facts, null, 2)}\n`);
const withTemp = allCities.filter((city) => city.temperatureC).length;
console.log(`facts ${Object.keys(facts.cities).length}, temperatures ${withTemp}`);

async function worldBank(indicator) {
  const rows = [];
  let page = 1;
  let pages = 1;
  while (page <= pages) {
    const url = `https://api.worldbank.org/v2/country/all/indicator/${indicator}?format=json&mrnev=1&per_page=1000&page=${page}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${indicator} ${response.status}`);
    const [meta, data] = await response.json();
    pages = meta.pages ?? 1;
    if (Array.isArray(data)) rows.push(...data);
    page += 1;
  }
  const map = new Map();
  for (const row of rows) {
    if (row.countryiso3code && row.value != null) map.set(row.countryiso3code, Number(row.value));
  }
  return map;
}

const [ppp, officialFx] = await Promise.all([worldBank("PA.NUS.PPP"), worldBank("PA.NUS.FCRF")]);
const fallback = JSON.parse(fs.readFileSync(path.join(root, "data", "fx", "fallback.json"), "utf8"));
const montreal = JSON.parse(fs.readFileSync(path.join(root, "data", "col", "ca-qc-montreal.json"), "utf8"));
const anchorOf = (id) => montreal.items.find((item) => item.id === id)?.monthly;
const anchors = {
  rent_condo_1: anchorOf("rent_condo_1"),
  utilities_electric_heat: anchorOf("utilities_electric_heat"),
  telecom_internet_mobile: anchorOf("telecom_internet_mobile"),
  transport_pass: anchorOf("transport_pass"),
  groceries: anchorOf("groceries"),
};
if (Object.values(anchors).some((value) => typeof value !== "number")) {
  throw new Error("Montreal anchors missing");
}
const rentScale = {
  rent_condo_studio: 0.78,
  rent_condo_1: 1,
  rent_condo_2: 1.35,
  rent_condo_3: 1.65,
  rent_house_studio: 1.05,
  rent_house_1: 1.25,
  rent_house_2: 1.6,
  rent_house_3: 1.95,
};
const canadaLevel = ppp.get("CAN") / officialFx.get("CAN");
const countries = {};
let skipped = 0;
for (const file of fs.readdirSync(locationDir).filter((name) => name.endsWith(".json") && !name.startsWith("_"))) {
  const country = JSON.parse(fs.readFileSync(path.join(locationDir, file), "utf8"));
  const pppValue = ppp.get(country.iso3);
  const fxValue = officialFx.get(country.iso3);
  const market = fallback.rates[country.currency];
  if (!pppValue || !fxValue || !market || !fallback.rates.CAD) {
    skipped += 1;
    continue;
  }
  const relative = pppValue / fxValue / canadaLevel;
  const intoLocal = market / fallback.rates.CAD;
  const items = {};
  for (const [id, scale] of Object.entries(rentScale)) {
    items[id] = Math.max(1, Math.round(anchors.rent_condo_1 * scale * relative * intoLocal));
  }
  for (const id of ["utilities_electric_heat", "telecom_internet_mobile", "transport_pass", "groceries"]) {
    items[id] = Math.max(1, Math.round(anchors[id] * relative * intoLocal));
  }
  countries[country.code] = { currency: country.currency, items };
}

const benchmarks = {
  asOf: "2026-11-29",
  source: {
    id: "wb-price-level",
    title: "World Bank PPP conversion factor (PA.NUS.PPP) and official exchange rate (PA.NUS.FCRF), most recent value, scaled from the Montreal basket",
    url: "https://data.worldbank.org/indicator/PA.NUS.PPP",
    retrieved: "2026-11-29",
    publisher: "World Bank",
  },
  summary: {
    en: "Planning basket. Amounts start from the Montreal basket, are scaled by the World Bank price level relative to Canada, then converted. This is not a survey of this city.",
    fr: "Panier de planification. Les montants partent du panier de Montréal, sont ajustés par le niveau de prix de la Banque mondiale par rapport au Canada, puis convertis. Ce n'est pas une enquête sur cette ville.",
  },
  rentNote: {
    en: "Scaled from Montreal’s published one-bedroom condo rent. Other sizes use a fixed factor (studio 0.78, two bedrooms 1.35, three bedrooms 1.65, house from 1.05 to 1.95). Not a local survey.",
    fr: "Calculé à partir du loyer publié d’un condo d’une chambre à Montréal. Les autres tailles utilisent un facteur fixe (studio 0,78, deux chambres 1,35, trois chambres 1,65, maison de 1,05 à 1,95). Pas une enquête locale.",
  },
  baselineNote: {
    en: "Scaled from the Montreal planning figure by the World Bank price level. The internet anchor is home internet only. Not a local survey.",
    fr: "Calculé à partir du chiffre de planification de Montréal et du niveau de prix de la Banque mondiale. Le point de départ d’internet est l’internet résidentiel seulement. Pas une enquête locale.",
  },
  countries,
};
fs.writeFileSync(path.join(root, "data", "col", "benchmarks.json"), `${JSON.stringify(benchmarks, null, 2)}\n`);
console.log(`benchmarks ${Object.keys(countries).length}, skipped ${skipped}`);
