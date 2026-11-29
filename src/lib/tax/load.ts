import fs from "node:fs";
import path from "node:path";
import type { DivisionIncomeTax, Gap, TaxRuleset } from "@/lib/types";

const dataRoot = path.join(process.cwd(), "data", "tax");

let cache: Map<number, TaxRuleset[]> | null = null;

export function loadTaxYear(year: number): TaxRuleset[] {
  if (!cache) cache = new Map();
  const hit = cache.get(year);
  if (hit) return hit;
  const dir = path.join(dataRoot, String(year));
  if (!fs.existsSync(dir)) {
    cache.set(year, []);
    return [];
  }
  const rulesets: TaxRuleset[] = [];
  for (const file of fs.readdirSync(dir).filter((name) => name.endsWith(".json") && !name.startsWith("_"))) {
    const raw = fs.readFileSync(path.join(dir, file), "utf8");
    const parsed = JSON.parse(raw) as TaxRuleset;
    if (!parsed.profiles?.single) {
      throw new Error(`Tax ruleset ${file} is missing profiles.single`);
    }
    rulesets.push(parsed);
  }
  cache.set(year, rulesets);
  return rulesets;
}

export function defaultTaxYear(): number {
  const indexPath = path.join(dataRoot, "index.json");
  const parsed = JSON.parse(fs.readFileSync(indexPath, "utf8")) as { defaultTaxYear: number };
  return parsed.defaultTaxYear;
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
