import { describe, expect, it } from "vitest";
import { applyRate, roundCents } from "@/lib/money";
import {
  bracketTax,
  decoteAmount,
  estimateEmployment,
  ontarioReduction,
  phasedBase,
  steppedAmount,
} from "@/lib/tax/engine";
import { loadTaxYear, resolveRulesets } from "@/lib/tax/load";

function social(result: ReturnType<typeof estimateEmployment>, id: string) {
  const line = result.socialLines.find((item) => item.id === id);
  if (!line) throw new Error(`missing social ${id}`);
  return line.amount;
}

describe("bracket, phase-out, décote, Ontario reduction", () => {
  it("reproduces the official 2026 French scale example of €30,000", () => {
    const tax = bracketTax(30000, [
      { upTo: 11600, rate: 0 },
      { upTo: 29579, rate: 0.11 },
      { upTo: 84577, rate: 0.3 },
      { upTo: 181917, rate: 0.41 },
      { upTo: null, rate: 0.45 },
    ]);
    expect(tax).toBe(2103.99);
  });

  it("applies the single-filer décote from the service-public example", () => {
    expect(decoteAmount(1400, 1982, 897, 0.4525)).toBe(263.5);
    expect(decoteAmount(2103.99, 1982, 897, 0.4525)).toBe(0);
  });

  it("phases the federal basic personal amount down the published slope", () => {
    expect(phasedBase(100000, 16452, 14829, 181440, 258482)).toBe(16452);
    expect(phasedBase(258482, 16452, 14829, 181440, 258482)).toBe(14829);
    expect(phasedBase(300000, 16452, 14829, 181440, 258482)).toBe(14829);
    // Midpoint of the phase-out band.
    expect(phasedBase(219961, 16452, 14829, 181440, 258482)).toBe(15640.5);
  });

  it("zeros a small Ontario tax and stops at the $600 cliff", () => {
    expect(ontarioReduction(250, 300)).toBe(250);
    expect(ontarioReduction(400, 300)).toBe(200);
    expect(ontarioReduction(600, 300)).toBe(0);
    expect(ontarioReduction(5818, 300)).toBe(0);
  });

  it("uses the statutory Ontario Health Premium steps", () => {
    const steps = loadTaxYear(2026).find((ruleset) => ruleset.id === "ca-on-2026")!.profiles.single.healthPremium!
      .steps;
    expect(steppedAmount(20000, steps)).toBe(0);
    expect(steppedAmount(22000, steps)).toBe(120);
    expect(steppedAmount(30000, steps)).toBe(300);
    expect(steppedAmount(72600, steps)).toBe(750);
    expect(steppedAmount(250000, steps)).toBe(900);
  });
});

describe("2026 payroll caps", () => {
  it("hits the published CPP and EI maximums outside Quebec", () => {
    const resolved = resolveRulesets(2026, "CA", "ON");
    const result = estimateEmployment({ grossAnnual: 200000, divisionCode: "ON", rulesets: resolved.rulesets });
    expect(roundCents(social(result, "cpp-base") + social(result, "cpp-additional"))).toBe(4230.45);
    expect(social(result, "cpp2")).toBe(416);
    expect(social(result, "ei")).toBe(1123.07);
    expect(result.socialLines.some((line) => line.id.startsWith("qpp"))).toBe(false);
  });

  it("hits the published QPP, Quebec EI, and QPIP maximums", () => {
    const resolved = resolveRulesets(2026, "CA", "QC");
    const result = estimateEmployment({ grossAnnual: 200000, divisionCode: "QC", rulesets: resolved.rulesets });
    expect(roundCents(social(result, "qpp-base") + social(result, "qpp-additional"))).toBe(4479.3);
    expect(social(result, "qpp2")).toBe(416);
    expect(social(result, "ei")).toBe(895.7);
    expect(social(result, "qpip")).toBe(442.9);
    expect(result.socialLines.some((line) => line.id.startsWith("cpp"))).toBe(false);
  });

  it("caps US Social Security and starts Additional Medicare over $200,000", () => {
    const resolved = resolveRulesets(2026, "US", "CA");
    const result = estimateEmployment({ grossAnnual: 250000, divisionCode: "CA", rulesets: resolved.rulesets });
    expect(social(result, "us-ss")).toBe(applyRate(184500, 0.062));
    expect(social(result, "us-ss")).toBe(11439);
    expect(social(result, "us-medicare")).toBe(3625);
    expect(social(result, "us-medicare-additional")).toBe(450);
    expect(social(result, "ca-sdi")).toBe(3250);
  });
});

describe("worked examples", () => {
  it("computes a single filer on $120,000 in California", () => {
    const resolved = resolveRulesets(2026, "US", "CA");
    expect(resolved.gaps).toEqual([]);
    const result = estimateEmployment({
      grossAnnual: 120000,
      divisionCode: "CA",
      rulesets: resolved.rulesets,
    });
    const federal = result.rulesets.find((ruleset) => ruleset.id === "us-federal-2026")!;
    const state = result.rulesets.find((ruleset) => ruleset.id === "us-ca-2026")!;
    expect(federal.taxableIncome).toBe(103900);
    expect(federal.payable).toBe(17570);
    expect(state.taxableIncome).toBe(114100);
    expect(state.payable).toBe(6770.86);
    expect(result.social).toBe(10740);
    expect(result.incomeTax).toBe(24340.86);
    expect(result.takeHome).toBe(84919.14);
    expect(result.complete).toBe(true);
  });

  it("gives Quebec the federal abatement and withholds QPP instead of CPP", () => {
    const quebec = estimateEmployment({
      grossAnnual: 95000,
      divisionCode: "QC",
      rulesets: resolveRulesets(2026, "CA", "QC").rulesets,
    });
    const ontario = estimateEmployment({
      grossAnnual: 95000,
      divisionCode: "ON",
      rulesets: resolveRulesets(2026, "CA", "ON").rulesets,
    });
    const federalQc = quebec.rulesets.find((ruleset) => ruleset.id === "ca-federal-2026")!;
    const federalOn = ontario.rulesets.find((ruleset) => ruleset.id === "ca-federal-2026")!;
    expect(federalQc.abatement).toBeGreaterThan(0);
    expect(federalQc.abatement).toBe(applyRate(federalQc.bracketTax - federalQc.creditsApplied, 0.165));
    expect(federalOn.abatement).toBe(0);
    expect(quebec.socialLines.map((line) => line.id).sort()).toEqual(["ei", "qpip", "qpp-additional", "qpp-base", "qpp2"]);
    expect(ontario.socialLines.map((line) => line.id).sort()).toEqual([
      "cpp-additional",
      "cpp-base",
      "cpp2",
      "ei",
    ]);
    expect(quebec.takeHome).toBeLessThan(95000);
    expect(quebec.takeHome).toBeGreaterThan(50000);
  });

  it("charges no income tax in the UAE and only the ILOE premium", () => {
    const resolved = resolveRulesets(2026, "AE", "DU");
    expect(resolved.gaps).toEqual([]);
    expect(resolved.divisionPolicy).toBe("none");
    const high = estimateEmployment({ grossAnnual: 240000, divisionCode: "DU", rulesets: resolved.rulesets });
    const low = estimateEmployment({ grossAnnual: 120000, divisionCode: "DU", rulesets: resolved.rulesets });
    expect(high.incomeTax).toBe(0);
    expect(high.social).toBe(120);
    expect(high.takeHome).toBe(239880);
    expect(low.social).toBe(60);
    expect(low.takeHome).toBe(119940);
  });

  it("keeps Texas at zero state tax without inventing a rate", () => {
    const texas = resolveRulesets(2026, "US", "TX");
    expect(texas.gaps).toEqual([]);
    const result = estimateEmployment({ grossAnnual: 100000, divisionCode: "TX", rulesets: texas.rulesets });
    const state = result.rulesets.find((ruleset) => ruleset.id === "us-tx-2026")!;
    expect(state.noIncomeTax).toBe(true);
    expect(state.payable).toBe(0);
    expect(result.rulesets.find((ruleset) => ruleset.id === "us-federal-2026")!.payable).toBeGreaterThan(0);
  });

  it("reports a gap for a state that has no ruleset instead of assuming zero", () => {
    const ny = resolveRulesets(2026, "US", "NY");
    expect(ny.gaps.map((gap) => gap.code)).toEqual(["no_division_rules"]);
    expect(ny.rulesets.map((ruleset) => ruleset.id)).toEqual(["us-federal-2026"]);
    const result = estimateEmployment({
      grossAnnual: 100000,
      divisionCode: "NY",
      rulesets: ny.rulesets,
      gaps: ny.gaps,
    });
    expect(result.complete).toBe(false);
    expect(result.incomeTax).toBeGreaterThan(0);
  });

  it("reports a gap when the country has no rules at all", () => {
    const germany = resolveRulesets(2026, "DE", "BE");
    expect(germany.gaps.map((gap) => gap.code)).toEqual(["no_country_rules"]);
    expect(germany.rulesets).toEqual([]);
    const result = estimateEmployment({
      grossAnnual: 80000,
      divisionCode: "BE",
      rulesets: germany.rulesets,
      gaps: germany.gaps,
      currency: "EUR",
    });
    expect(result.currency).toBe("EUR");
    expect(result.takeHome).toBe(80000);
    expect(result.netKnown).toBe(false);
    expect(result.complete).toBe(false);
  });

  it("runs the simplified French employee model on top of the official scale", () => {
    const resolved = resolveRulesets(2026, "FR", "IDF");
    expect(resolved.divisionPolicy).toBe("none");
    const result = estimateEmployment({ grossAnnual: 60000, divisionCode: "IDF", rulesets: resolved.rulesets });
    expect(social(result, "fr-employee-social")).toBe(13200);
    expect(result.socialLines[0]?.quality).toBe("simplified");
    const tax = result.rulesets[0]!;
    expect(tax.taxableIncome).toBe(42120);
    expect(tax.payable).toBe(5739.99);
    expect(result.takeHome).toBe(41060.01);
  });

  it("lowers the federal personal amount once income enters the phase-out", () => {
    const low = estimateEmployment({
      grossAnnual: 100000,
      divisionCode: "ON",
      rulesets: resolveRulesets(2026, "CA", "ON").rulesets,
    });
    const high = estimateEmployment({
      grossAnnual: 300000,
      divisionCode: "ON",
      rulesets: resolveRulesets(2026, "CA", "ON").rulesets,
    });
    const credit = (result: ReturnType<typeof estimateEmployment>) =>
      result.rulesets
        .find((ruleset) => ruleset.id === "ca-federal-2026")!
        .lines.find((line) => line.id.endsWith(":bpa"))!.amount;
    expect(credit(low)).toBe(applyRate(16452, 0.14));
    expect(credit(high)).toBe(applyRate(14829, 0.14));
  });
});
