import { catalog } from "@/lib/data/catalog";
import type { DivisionIncomeTax, Gap, TaxRuleset } from "@/lib/types";

let cache: Map<number, TaxRuleset[]> | null = null;

export function loadTaxYear(year: number): TaxRuleset[] {
  if (!cache) cache = new Map();
  const hit = cache.get(year);
  if (hit) return hit;
  const files = catalog.taxYears[String(year)];
  const rulesets = files ? Object.values(files) : [];
  for (const ruleset of rulesets) {
    if (!ruleset.profiles?.single) {
      throw new Error(`Tax ruleset ${ruleset.id ?? ruleset.countryCode} is missing profiles.single`);
    }
  }
  cache.set(year, rulesets);
  return rulesets;
}

export function defaultTaxYear(): number {
  return catalog.taxIndex.defaultTaxYear;
}

export function resolveRulesets(
  year: number,
  countryCode: string,
  divisionCode: string,
): { rulesets: TaxRuleset[]; gaps: Gap[]; divisionPolicy: DivisionIncomeTax | null } {
  const all = loadTaxYear(year);
  const country = all.find((ruleset) => ruleset.countryCode === countryCode && ruleset.divisionCode == null);
  const division = all.find(
    (ruleset) => ruleset.countryCode === countryCode && ruleset.divisionCode === divisionCode,
  );
  const gaps: Gap[] = [];
  if (!country) {
    gaps.push({
      code: "no_country_rules",
      params: { country: countryCode, year: String(year) },
    });
    return { rulesets: [], gaps, divisionPolicy: null };
  }
  const policy = country.divisionIncomeTax ?? "none";
  if (policy === "required" && !division) {
    gaps.push({
      code: "no_division_rules",
      params: { country: countryCode, division: divisionCode, year: String(year) },
    });
  }
  return {
    rulesets: [country, division].filter((ruleset): ruleset is TaxRuleset => Boolean(ruleset)),
    gaps,
    divisionPolicy: policy,
  };
}

export function clearTaxCache(): void {
  cache = null;
}
