import fs from "node:fs";
import path from "node:path";
import type { PlaceClimate, SeasonTemperatures } from "@/lib/types";

type FactRow = {
  timezone?: string;
  temperatureC?: SeasonTemperatures;
};

type FactFile = {
  cities: Record<string, FactRow>;
};

const file = path.join(process.cwd(), "data", "places", "facts.json");

let cache: FactFile | null = null;

function loadFacts(): FactFile {
  if (cache && process.env.NODE_ENV !== "development") return cache;
  if (!fs.existsSync(file)) {
    cache = { cities: {} };
    return cache;
  }
  cache = JSON.parse(fs.readFileSync(file, "utf8")) as FactFile;
  return cache;
}

function temperatures(value: SeasonTemperatures | undefined): SeasonTemperatures | null {
  if (!value) return null;
  const seasons = [value.spring, value.summer, value.autumn, value.winter];
  if (seasons.some((season) => typeof season !== "number" || !Number.isFinite(season))) return null;
  return value;
}

export function placeFacts(cityId: string): PlaceClimate {
  const row = loadFacts().cities[cityId];
  const timezone = row?.timezone?.trim() || null;
  return {
    cityId,
    timezone,
    temperatureC: temperatures(row?.temperatureC),
  };
}
