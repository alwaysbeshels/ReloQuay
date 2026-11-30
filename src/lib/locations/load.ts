import fs from "node:fs";
import path from "node:path";
import type { Country, FlatCity } from "@/lib/types";

const dir = path.join(process.cwd(), "data", "locations");

let countriesCache: Country[] | null = null;

export function loadCountries(): Country[] {
  if (countriesCache && process.env.NODE_ENV !== "development") return countriesCache;
  const countries: Country[] = [];
  for (const file of fs.readdirSync(dir).filter((name) => name.endsWith(".json") && !name.startsWith("_"))) {
    countries.push(JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")) as Country);
  }
  countries.sort((a, b) => a.name.en.localeCompare(b.name.en));
  countriesCache = countries;
  return countries;
}

export function flattenCities(countries = loadCountries()): FlatCity[] {
  const rows: FlatCity[] = [];
  for (const country of countries) {
    for (const division of country.divisions) {
      for (const city of division.cities) {
        rows.push({ city, division, country });
      }
    }
  }
  return rows;
}

export function findCity(cityId: string): FlatCity | null {
  return flattenCities().find((row) => row.city.id === cityId) ?? null;
}

export function clearLocationCache(): void {
  countriesCache = null;
}
