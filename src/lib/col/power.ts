import fs from "node:fs";
import path from "node:path";
import { loadFallbackBook } from "@/lib/fx/fx";
import { parseRentTier, type RentTier } from "@/lib/housing";
import { placeFacts } from "@/lib/places/facts";
import type { ColItem, ColSnapshot, Localized, SeasonTemperatures, SourceRef } from "@/lib/types";

/**
 * Floor area used only to scale electricity and heating.
 * A studio is much smaller than a three-bedroom, and a house has more
 * outside wall than a condo with the same number of rooms.
 */
const FLOOR_M2: Record<RentTier, number> = {
  rent_condo_studio: 32,
  rent_condo_1: 50,
  rent_condo_2: 75,
  rent_condo_3: 105,
  rent_house_studio: 55,
  rent_house_1: 90,
  rent_house_2: 130,
  rent_house_3: 170,
};

const BASE_KWH_PER_M2 = 3.2;
const HEAT_KWH_PER_M2_DEGREE = 0.9;
const COOL_KWH_PER_M2_DEGREE = 1.15;
const POWER_SOURCE = "global-petrol-prices-household";

type PriceFile = {
  source: SourceRef;
  usdPerKwh: Record<string, number>;
};

let priceFile: PriceFile | null = null;

function loadPrices(): PriceFile {
  if (priceFile && process.env.NODE_ENV !== "development") return priceFile;
  const file = path.join(process.cwd(), "data", "col", "electricity-prices.json");
  priceFile = JSON.parse(fs.readFileSync(file, "utf8")) as PriceFile;
  return priceFile;
}

/** Annualised monthly kWh from seasonal mean temperatures. */
export function monthlyKilowattHours(area: number, temps: SeasonTemperatures): number {
  const seasons = [temps.winter, temps.spring, temps.summer, temps.autumn];
  let heat = 0;
  let cool = 0;
  for (const temp of seasons) {
    heat += Math.max(0, 18 - temp);
    cool += Math.max(0, temp - 23);
  }
  return area * (BASE_KWH_PER_M2 + HEAT_KWH_PER_M2_DEGREE * (heat / 4) + COOL_KWH_PER_M2_DEGREE * (cool / 4));
}

function note(area: number, kwh: number, usdPerKwh: number): Localized {
  const price = usdPerKwh.toFixed(3);
  const usage = Math.round(kwh);
  return {
    en: `Annual average for a ${area} m² home: about ${usage} kWh a month. Usage follows this city's seasons. The price is the national household rate, ${price} USD/kWh, not a provincial tariff. Not a utility bill.`,
    fr: `Moyenne sur l'année pour un logement de ${area} m² : environ ${usage} kWh par mois. La consommation suit les saisons de cette ville. Le prix est le tarif national des ménages, ${price} USD/kWh, pas un tarif provincial. Ce n'est pas une facture.`,
  };
}

export function electricityBill(
  cityId: string,
  countryCode: string,
  currency: string,
  tier: RentTier,
): { monthly: number; area: number; note: Localized; source: SourceRef } | null {
  const temps = placeFacts(cityId).temperatureC;
  const usdPerKwh = loadPrices().usdPerKwh[countryCode];
  if (!temps || !usdPerKwh) return null;
  const localPerUsd = loadFallbackBook().rates[currency];
  if (!localPerUsd) return null;
  const area = FLOOR_M2[parseRentTier(tier).tier];
  const kwh = monthlyKilowattHours(area, temps);
  return {
    monthly: Math.max(1, Math.round(kwh * usdPerKwh * localPerUsd)),
    area,
    note: note(area, kwh, usdPerKwh),
    source: loadPrices().source,
  };
}

function scaledFromAnchor(snapshot: ColSnapshot, cityId: string, tier: RentTier): ColItem | null {
  const temps = placeFacts(cityId).temperatureC;
  const montreal = placeFacts("ca-qc-montreal").temperatureC;
  const existing = snapshot.items.find((row) => row.id === "utilities_electric_heat");
  if (!temps || !montreal || !existing) return null;
  const area = FLOOR_M2[parseRentTier(tier).tier];
  const here = monthlyKilowattHours(area, temps);
  const reference = monthlyKilowattHours(FLOOR_M2.rent_condo_1, montreal);
  if (reference <= 0) return null;
  return {
    ...existing,
    monthly: Math.max(1, Math.round((existing.monthly * here) / reference)),
    quality: "sample",
    note: {
      en: `Planning figure for a ${area} m² home. The country figure is adjusted with this city's seasonal temperatures, so a studio is lower than a three-bedroom and a colder city is higher. Not a utility bill.`,
      fr: `Chiffre de planification pour un logement de ${area} m². Le montant du pays est ajusté avec les températures de cette ville : un studio coûte moins qu'un trois chambres, et une ville plus froide coûte plus. Ce n'est pas une facture.`,
    },
  };
}

/** Replace the flat electricity line with one that follows the home and the city. */
export function withElectricity(snapshot: ColSnapshot, cityId: string, countryCode: string, tier: RentTier): ColSnapshot {
  const bill = electricityBill(cityId, countryCode, snapshot.currency, tier);
  const item: ColItem | null = bill
    ? {
        id: "utilities_electric_heat",
        label: { en: "Electricity and heating", fr: "Électricité et chauffage" },
        monthly: bill.monthly,
        quality: "sample",
        sourceId: POWER_SOURCE,
        basket: "baseline",
        note: bill.note,
      }
    : scaledFromAnchor(snapshot, cityId, tier);
  if (!item) return snapshot;
  const items = snapshot.items.some((row) => row.id === item.id)
    ? snapshot.items.map((row) => (row.id === item.id ? item : row))
    : [...snapshot.items, item];
  const extra = bill?.source;
  const sources =
    extra && !snapshot.sources.some((source) => source.id === extra.id) ? [...snapshot.sources, extra] : snapshot.sources;
  return { ...snapshot, items, sources };
}
