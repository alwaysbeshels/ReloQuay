import raw from "@/generated/catalog.json";
import type { ChecklistItem, ChecklistLink, ColSnapshot, Country, ExampleMove, SeasonTemperatures, SourceRef, TaxRuleset } from "@/lib/types";

export type Catalog = {
  examples: ExampleMove[];
  fx: { asOf: string; source: string; rates: Record<string, number> };
  electricity: { source: SourceRef; usdPerKwh: Record<string, number> };
  benchmarks: {
    asOf: string;
    source: SourceRef;
    summary: { en: string; fr: string };
    rentNote: { en: string; fr: string };
    baselineNote: { en: string; fr: string };
    countries: Record<string, { currency: string; items: Record<string, number> }>;
  };
  facts: { cities: Record<string, { timezone?: string; temperatureC?: SeasonTemperatures }> };
  checklist: ChecklistItem[];
  portals: { countries: Record<string, ChecklistLink[]>; divisions: Record<string, ChecklistLink[]> };
  taxIndex: { defaultTaxYear: number };
  taxYears: Record<string, Record<string, TaxRuleset>>;
  locations: Country[];
  col: Record<string, ColSnapshot>;
};

export const catalog = raw as Catalog;
