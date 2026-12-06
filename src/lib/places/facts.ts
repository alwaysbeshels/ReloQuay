import { catalog } from "@/lib/data/catalog";
import type { PlaceClimate, SeasonTemperatures } from "@/lib/types";

type FactRow = {
  timezone?: string;
  temperatureC?: SeasonTemperatures;
};

type FactFile = {
  cities: Record<string, FactRow>;
};

function loadFacts(): FactFile {
  return catalog.facts;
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
