import { applyRate, rateOfCents, roundCents } from "@/lib/money";
import type {
  Bracket,
  Credit,
  Deduction,
  Gap,
  HealthStep,
  SocialContribution,
  SourceRef,
  TaxLine,
  TaxProfile,
  TaxRuleset,
  PlaceTaxResult,
  RulesetResult,
} from "@/lib/types";

/**
 * Employment-income estimator for a single filer.
 *
 * Pipeline (same order for every jurisdiction; the numbers live in data files):
 * 1. Employee social contributions, from gross, at every ruleset that defines them.
 * 2. Contributions flagged deductFromTaxableIncome reduce the shared income base.
 * 3. Each income-tax ruleset then applies its own deductions, brackets, non-refundable
 *    credits, décote, abatement, surtax (on tax after credits), tax reduction, health
 *    premium, and extra tax.
 * 4. Take-home = gross − income tax − social contributions.
 *
 * This is a planning model: basic credits only, one job, no dependants.
 */

export type EstimateEmploymentInput = {
  grossAnnual: number;
  divisionCode: string;
  rulesets: TaxRuleset[];
  gaps?: Gap[];
  /** Used when no ruleset is loaded, so the page can still format the untouched gross. */
  currency?: string;
};

type ComputedSocial = SocialContribution & {
  amount: number;
  rulesetId: string;
  level: "country" | "division";
};

export function bracketTax(taxable: number, brackets: Bracket[]): number {
  if (taxable <= 0 || brackets.length === 0) return 0;
  const incomeCents = Math.round(taxable * 100);
  let start = 0;
  let taxCents = 0;
  for (const bracket of brackets) {
    const top = bracket.upTo == null ? Number.POSITIVE_INFINITY : Math.round(bracket.upTo * 100);
    const slice = Math.max(0, Math.min(incomeCents, top) - start);
    taxCents += rateOfCents(slice, bracket.rate);
    start = top;
    if (incomeCents <= top) break;
  }
  return taxCents / 100;
}

export function phasedBase(
  income: number,
  maxBase: number,
  minBase: number,
  phaseOutStart: number,
  phaseOutEnd: number,
): number {
  if (income <= phaseOutStart) return maxBase;
  if (income >= phaseOutEnd) return minBase;
  const span = phaseOutEnd - phaseOutStart;
  const raw = maxBase - ((income - phaseOutStart) * (maxBase - minBase)) / span;
  return roundCents(raw);
}

export function decoteAmount(tax: number, maxTax: number, base: number, rate: number): number {
  if (tax <= 0 || tax > maxTax) return 0;
  const raw = roundCents(Math.max(0, base - applyRate(tax, rate)));
  return Math.min(raw, tax);
}

export function ontarioReduction(basicTax: number, personalAmount: number): number {
  const doubled = personalAmount * 2;
  if (basicTax <= 0 || basicTax >= doubled) return 0;
  return roundCents(Math.min(basicTax, doubled - basicTax));
}

export function surtaxAmount(basicTax: number, layers: { above: number; rate: number }[]): number {
  let total = 0;
  for (const layer of layers) {
    total += applyRate(Math.max(0, basicTax - layer.above), layer.rate);
  }
  return roundCents(total);
}

export function steppedAmount(income: number, steps: HealthStep[]): number {
  for (const step of steps) {
    const top = step.upTo ?? Number.POSITIVE_INFINITY;
    if (income <= top || step.upTo == null) {
      if (step.rate == null) return step.flat ?? 0;
      const base = step.base ?? 0;
      const threshold = step.threshold ?? 0;
      return roundCents(base + applyRate(Math.max(0, income - threshold), step.rate));
    }
  }
  return 0;
}

function applies(when: SocialContribution["when"], divisionCode: string): boolean {
  if (!when) return true;
  if (when.divisionIn && !when.divisionIn.includes(divisionCode)) return false;
  if (when.divisionNotIn && when.divisionNotIn.includes(divisionCode)) return false;
  return true;
}

function socialRate(item: SocialContribution, divisionCode: string): number {
  let rate = item.rate ?? 0;
  for (const override of item.overrides ?? []) {
    if (override.divisionIn.includes(divisionCode)) rate = override.rate;
  }
  return rate;
}

export function contributionAmount(item: SocialContribution, gross: number, divisionCode: string): number {
  if (item.annualTiers && item.annualTiers.length > 0) {
    const monthly = gross / 12;
    for (const tier of item.annualTiers) {
      if (tier.monthlyGrossAtMost == null || monthly <= tier.monthlyGrossAtMost) {
        return roundCents(tier.annualAmount);
      }
    }
    return 0;
  }
  const above = item.above ?? 0;
  const top = item.upTo ?? Number.POSITIVE_INFINITY;
  const base = Math.max(0, Math.min(gross, top) - above);
  return applyRate(base, socialRate(item, divisionCode));
}

function deductionAmount(deduction: Deduction, gross: number, afterShared: number): number {
  if (deduction.type === "fixed") {
    return roundCents(Math.min(deduction.amount ?? 0, Math.max(0, afterShared)));
  }
  const base = deduction.of === "gross" ? gross : afterShared;
  let value = applyRate(Math.max(0, base), deduction.rate ?? 0);
  if (deduction.min != null) value = Math.max(value, deduction.min);
  if (deduction.max != null) value = Math.min(value, deduction.max);
  value = Math.min(value, Math.max(0, base));
  return roundCents(value);
}

function creditValue(
  credit: Credit,
  gross: number,
  phaseOutIncome: number,
  socials: ComputedSocial[],
): number {
  switch (credit.type) {
    case "fixed_credit":
      return roundCents(credit.amount);
    case "fixed_base": {
      const base = credit.capBaseAtGross ? Math.min(credit.base, Math.max(0, gross)) : credit.base;
      return applyRate(base, credit.rate);
    }
    case "phased_base": {
      const base = phasedBase(
        phaseOutIncome,
        credit.maxBase,
        credit.minBase,
        credit.phaseOutStart,
        credit.phaseOutEnd,
      );
      return applyRate(base, credit.rate);
    }
    case "tagged_contributions": {
      const sum = socials
        .filter((item) => item.tag === credit.tag)
        .reduce((total, item) => total + item.amount, 0);
      return applyRate(sum, credit.rate);
    }
    default:
      return 0;
  }
}

function levelOf(ruleset: TaxRuleset): "country" | "division" {
  return ruleset.divisionCode ? "division" : "country";
}

function computeRuleset(
  ruleset: TaxRuleset,
  gross: number,
  divisionCode: string,
  sharedDeduction: number,
  socials: ComputedSocial[],
): RulesetResult {
  const profile: TaxProfile = ruleset.profiles.single;
  const level = levelOf(ruleset);
  const lines: TaxLine[] = [];

  if (profile.noIncomeTax) {
    lines.push({
      id: `${ruleset.id}:none`,
      rulesetId: ruleset.id,
      level,
      kind: "none",
      label: profile.noIncomeTax.label,
      amount: 0,
    });
    return {
      id: ruleset.id,
      level,
      name: ruleset.name,
      taxableIncome: 0,
      bracketTax: 0,
      creditsApplied: 0,
      abatement: 0,
      decote: 0,
      reduction: 0,
      surtax: 0,
      premium: 0,
      extra: 0,
      payable: 0,
      noIncomeTax: true,
      lines,
    };
  }

  let taxable = roundCents(Math.max(0, gross - sharedDeduction));
  for (const deduction of profile.deductions ?? []) {
    const amount = deductionAmount(deduction, gross, taxable);
    const applied = Math.min(amount, taxable);
    taxable = roundCents(taxable - applied);
    lines.push({
      id: `${ruleset.id}:${deduction.id}`,
      rulesetId: ruleset.id,
      level,
      kind: "deduction",
      label: deduction.label,
      amount: applied,
    });
  }

  const phaseOutIncome = roundCents(Math.max(0, gross - sharedDeduction));
  const bracket = bracketTax(taxable, profile.brackets ?? []);
  let creditSum = 0;
  for (const credit of profile.credits ?? []) {
    const amount = creditValue(credit, gross, phaseOutIncome, socials);
    creditSum = roundCents(creditSum + amount);
    lines.push({
      id: `${ruleset.id}:${credit.id}`,
      rulesetId: ruleset.id,
      level,
      kind: "credit",
      label: credit.label,
      amount,
    });
  }
  const creditsApplied = Math.min(creditSum, bracket);
  const afterCredits = roundCents(bracket - creditsApplied);

  let decote = 0;
  if (profile.decote) {
    decote = decoteAmount(afterCredits, profile.decote.maxTax, profile.decote.base, profile.decote.rate);
    if (decote > 0) {
      lines.push({
        id: `${ruleset.id}:decote`,
        rulesetId: ruleset.id,
        level,
        kind: "decote",
        label: profile.decote.label,
        amount: decote,
      });
    }
  }

  let abatement = 0;
  if (profile.abatement && profile.abatement.whenDivisionIn.includes(divisionCode)) {
    abatement = applyRate(Math.max(0, afterCredits - decote), profile.abatement.rate);
    lines.push({
      id: `${ruleset.id}:abatement`,
      rulesetId: ruleset.id,
      level,
      kind: "abatement",
      label: profile.abatement.label,
      amount: abatement,
    });
  }

  let reduction = 0;
  if (profile.reduction?.type === "ontario_basic") {
    reduction = ontarioReduction(afterCredits, profile.reduction.basicAmount);
    if (reduction > 0) {
      lines.push({
        id: `${ruleset.id}:reduction`,
        rulesetId: ruleset.id,
        level,
        kind: "reduction",
        label: profile.reduction.label,
        amount: reduction,
      });
    }
  }

  const surtax = profile.surtax ? surtaxAmount(afterCredits, profile.surtax.layers) : 0;
  if (surtax > 0 && profile.surtax) {
    lines.push({
      id: `${ruleset.id}:surtax`,
      rulesetId: ruleset.id,
      level,
      kind: "surtax",
      label: profile.surtax.label,
      amount: surtax,
    });
  }

  const premium = profile.healthPremium ? steppedAmount(taxable, profile.healthPremium.steps) : 0;
  if (premium > 0 && profile.healthPremium) {
    lines.push({
      id: `${ruleset.id}:premium`,
      rulesetId: ruleset.id,
      level,
      kind: "premium",
      label: profile.healthPremium.label,
      amount: premium,
    });
  }

  const extra = profile.extraTax
    ? applyRate(Math.max(0, taxable - profile.extraTax.taxableIncomeAbove), profile.extraTax.rate)
    : 0;
  if (extra > 0 && profile.extraTax) {
    lines.push({
      id: `${ruleset.id}:extra`,
      rulesetId: ruleset.id,
      level,
      kind: "extra",
      label: profile.extraTax.label,
      amount: extra,
    });
  }

  const payable = roundCents(
    Math.max(0, afterCredits - decote - abatement - reduction) + surtax + premium + extra,
  );
  lines.push({
    id: `${ruleset.id}:payable`,
    rulesetId: ruleset.id,
    level,
    kind: "income_tax",
    label: ruleset.name,
    amount: payable,
  });

  return {
    id: ruleset.id,
    level,
    name: ruleset.name,
    taxableIncome: taxable,
    bracketTax: bracket,
    creditsApplied,
    abatement,
    decote,
    reduction,
    surtax,
    premium,
    extra,
    payable,
    noIncomeTax: false,
    lines,
  };
}

export function estimateEmployment(input: EstimateEmploymentInput): PlaceTaxResult {
  const gross = roundCents(Math.max(0, input.grossAnnual));
  const ordered = [...input.rulesets].sort((a, b) =>
    levelOf(a) === levelOf(b) ? 0 : levelOf(a) === "country" ? -1 : 1,
  );

  const socials: ComputedSocial[] = [];
  for (const ruleset of ordered) {
    for (const item of ruleset.profiles.single.social ?? []) {
      if (!applies(item.when, input.divisionCode)) continue;
      socials.push({
        ...item,
        amount: contributionAmount(item, gross, input.divisionCode),
        rulesetId: ruleset.id,
        level: levelOf(ruleset),
      });
    }
  }

  const sharedDeductions = roundCents(
    socials.filter((item) => item.deductFromTaxableIncome).reduce((total, item) => total + item.amount, 0),
  );

  const rulesetResults = ordered.map((ruleset) =>
    computeRuleset(ruleset, gross, input.divisionCode, sharedDeductions, socials),
  );

  const socialLines: TaxLine[] = socials.map((item) => ({
    id: item.id,
    rulesetId: item.rulesetId,
    level: item.level,
    kind: "social" as const,
    label: item.label,
    amount: item.amount,
    quality: item.quality,
  }));

  const incomeTax = roundCents(rulesetResults.reduce((total, ruleset) => total + ruleset.payable, 0));
  const social = roundCents(socials.reduce((total, item) => total + item.amount, 0));
  const takeHome = roundCents(gross - incomeTax - social);
  const currency = ordered[0]?.currency || input.currency || "";
  const gaps = input.gaps ?? [];
  const sources: SourceRef[] = [];
  const seen = new Set<string>();
  for (const ruleset of ordered) {
    for (const source of ruleset.sources) {
      const key = source.url + source.title;
      if (seen.has(key)) continue;
      seen.add(key);
      sources.push(source);
    }
    for (const item of ruleset.profiles.single.social ?? []) {
      const key = item.source.url + item.source.title;
      if (seen.has(key)) continue;
      seen.add(key);
      sources.push(item.source);
    }
  }

  return {
    grossAnnual: gross,
    currency,
    incomeTax,
    social,
    takeHome,
    effectiveRate: gross > 0 ? (incomeTax + social) / gross : 0,
    monthlyTakeHome: roundCents(takeHome / 12),
    sharedDeductions,
    rulesets: rulesetResults,
    socialLines,
    complete: gaps.length === 0,
    netKnown: !gaps.some((gap) => gap.code === "no_country_rules"),
    gaps,
    sources,
    limitations: ordered.map((ruleset) => ruleset.limitations),
  };
}
