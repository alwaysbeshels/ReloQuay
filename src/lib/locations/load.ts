import { catalog } from "@/lib/data/catalog";
import type { Country, FlatCity } from "@/lib/types";

let countriesCache: Country[] | null = null;

export function loadCountries(): Country[] {
  if (countriesCache) return countriesCache;
  const countries = [...catalog.locations];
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
