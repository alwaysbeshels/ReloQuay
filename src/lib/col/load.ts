import fs from "node:fs";
import path from "node:path";
import { RENT_TIERS, parseRentTier, rentLabel } from "@/lib/housing";
import type { ColItem, ColSnapshot, Localized, SourceRef } from "@/lib/types";

const dir = path.join(process.cwd(), "data", "col");
const BENCHMARK_SOURCE = "wb-price-level";

const BASELINE_LABELS: Record<string, Localized> = {
  utilities_electric_heat: { en: "Electricity and heating", fr: "Électricité et chauffage" },
  telecom_internet_mobile: { en: "Internet and mobile phone", fr: "Internet et téléphonie cellulaire" },
  transport_pass: { en: "Monthly transit pass", fr: "Titre de transport mensuel" },
  groceries: { en: "Groceries", fr: "Épicerie" },
};

type BenchmarkFile = {
  asOf: string;
  source: SourceRef;
  summary: Localized;
  rentNote: Localized;
  baselineNote: Localized;
  countries: Record<string, { currency: string; items: Record<string, number> }>;
};

let benchmarkCache: BenchmarkFile | null = null;

function loadBenchmarks(): BenchmarkFile | null {
  if (benchmarkCache && process.env.NODE_ENV !== "development") return benchmarkCache;
  const file = path.join(dir, "benchmarks.json");
  if (!fs.existsSync(file)) {
    benchmarkCache = null;
    return null;
  }
  benchmarkCache = JSON.parse(fs.readFileSync(file, "utf8")) as BenchmarkFile;
  return benchmarkCache;
}

function labelFor(id: string): Localized {
  if (id.startsWith("rent_")) {
    const parsed = parseRentTier(id);
    return rentLabel(parsed.form, parsed.bedrooms);
  }
  return BASELINE_LABELS[id] ?? { en: id, fr: id };
}

function benchmarkSnapshot(cityId: string): ColSnapshot | null {
  const book = loadBenchmarks();
  const country = book?.countries[cityId.slice(0, 2).toUpperCase()];
  if (!book || !country) return null;
  const items: ColItem[] = Object.entries(country.items).map(([id, monthly]) => ({
    id,
    label: labelFor(id),
    monthly,
    quality: "sample",
    sourceId: book.source.id ?? BENCHMARK_SOURCE,
    basket: id.startsWith("rent_") ? "rent" : "baseline",
    note: id.startsWith("rent_") ? book.rentNote : book.baselineNote,
  }));
  return {
    cityId,
    asOf: book.asOf,
    currency: country.currency,
    household: "one_adult",
    summary: book.summary,
    sources: [book.source],
    items,
  };
}

const FILLABLE = new Set<string>(["utilities_electric_heat", "telecom_internet_mobile", ...RENT_TIERS]);

function withBenchmark(cityId: string, file: ColSnapshot | null): { snapshot: ColSnapshot | null; providerId: string | null } {
  const benchmark = benchmarkSnapshot(cityId);
  if (!file && !benchmark) return { snapshot: null, providerId: null };
  if (!file && benchmark) return { snapshot: benchmark, providerId: "price-level-benchmark" };
  if (!benchmark || file!.currency !== benchmark.currency) return { snapshot: file, providerId: "seed-files" };
  const have = new Set(file!.items.map((item) => item.id));
  const extra = benchmark.items.filter((item) => FILLABLE.has(item.id) && !have.has(item.id));
  if (extra.length === 0) return { snapshot: file, providerId: "seed-files" };
  const sourceIds = new Set(file!.sources.map((source) => source.id));
  return {
    snapshot: {
      ...file!,
      items: [...file!.items, ...extra],
      sources: [...file!.sources, ...benchmark.sources.filter((source) => !sourceIds.has(source.id))],
    },
    providerId: "seed-files",
  };
}

export type CostOfLivingProvider = {
  id: string;
  getSnapshot(cityId: string): ColSnapshot | null;
};

export const seedFileProvider: CostOfLivingProvider = {
  id: "seed-files",
  getSnapshot(cityId: string): ColSnapshot | null {
    if (cityId === "benchmarks" || cityId.startsWith("_")) return null;
    const file = path.join(dir, `${cityId}.json`);
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, "utf8")) as ColSnapshot;
  },
};

/**
 * Providers are tried in order. Add another implementation and append it here;
 * snapshots stay out of component code.
 */
const providers: CostOfLivingProvider[] = [seedFileProvider];

export function getColSnapshot(cityId: string): { snapshot: ColSnapshot | null; providerId: string | null } {
  for (const provider of providers) {
    const snapshot = provider.getSnapshot(cityId);
    if (snapshot) return withBenchmark(cityId, snapshot);
  }
  return withBenchmark(cityId, null);
}

export function sourceById(snapshot: ColSnapshot, sourceId: string): SourceRef | null {
  return snapshot.sources.find((source) => source.id === sourceId) ?? null;
}
