import { describe, expect, it } from "vitest";
import { getColSnapshot } from "@/lib/col/load";
import { buildEstimate, loadExamples } from "@/lib/estimate";
import { crossRate, loadFallbackBook } from "@/lib/fx/fx";
import { findCity, loadCountries } from "@/lib/locations/load";
import { selectChecklist } from "@/lib/checklist/select";

process.env.RELOQUAY_FX = "fallback";

describe("location hierarchy", () => {
  it("resolves the two moves the product has to support", () => {
    const montreal = findCity("ca-qc-montreal");
    const dubai = findCity("ae-du-dubai");
    const sanJose = findCity("us-ca-sanjose");
    expect(montreal).toMatchObject({
      country: { code: "CA", currency: "CAD" },
      division: { code: "QC", type: "province" },
    });
    expect(dubai).toMatchObject({
      country: { code: "AE", currency: "AED" },
      division: { code: "DU", type: "emirate" },
    });
    expect(sanJose?.city.aliases).toContain("Silicon Valley");
    expect(sanJose).toMatchObject({
      country: { code: "US" },
      division: { code: "CA", type: "state" },
    });
  });

  it("does not hard-code a pair of countries: every city hangs off a division", () => {
    const countries = loadCountries();
    expect(countries.length).toBeGreaterThan(2);
    const types = new Set(countries.flatMap((country) => country.divisions.map((division) => division.type)));
    for (const type of ["province", "state", "emirate", "canton", "region", "prefecture"]) {
      expect(types.has(type)).toBe(true);
    }
    for (const country of countries) {
      expect(country.divisions.length).toBeGreaterThan(0);
      for (const division of country.divisions) {
        for (const city of division.cities) {
          expect(city.id.startsWith(country.code.toLowerCase())).toBe(true);
        }
      }
    }
  });
});

describe("cost snapshots stay honest", () => {
  it("keeps official Montreal rent and flags the sample groceries", () => {
    const snapshot = getColSnapshot("ca-qc-montreal").snapshot;
    expect(snapshot?.items.find((item) => item.id === "rent_1br_typical")).toMatchObject({
      monthly: 1131,
      quality: "official",
    });
    expect(snapshot?.items.find((item) => item.id === "groceries")?.quality).toBe("sample");
    const published = snapshot?.sources.filter((source) => source.id !== "reloquay-sample") ?? [];
    expect(published.every((source) => source.url.startsWith("http") && source.retrieved)).toBe(true);
    expect(snapshot?.sources.find((source) => source.id === "reloquay-sample")?.url.startsWith("data/")).toBe(true);
  });

  it("does not invent a Dubai grocery split", () => {
    const snapshot = getColSnapshot("ae-du-dubai").snapshot!;
    expect(snapshot.items.map((item) => item.id)).not.toContain("groceries");
    expect(snapshot.items.find((item) => item.id === "living_ex_rent")?.monthly).toBe(4127);
  });
});

describe("end-to-end estimates", () => {
  it("runs Montreal to Dubai", async () => {
    const estimate = await buildEstimate({
      originCityId: "ca-qc-montreal",
      destinationCityId: "ae-du-dubai",
      grossAnnual: 95000,
      rentTier: "rent_1br_typical",
    });
    expect(estimate.fx.source).toBe("fallback");
    expect(estimate.fx.from).toBe("CAD");
    expect(estimate.fx.to).toBe("AED");
    expect(estimate.tax?.origin.complete).toBe(true);
    expect(estimate.tax?.destination.complete).toBe(true);
    expect(estimate.tax?.destination.incomeTax).toBe(0);
    expect(estimate.tax?.destination.social).toBeGreaterThan(0);
    expect(estimate.tax?.origin.takeHome).toBeLessThan(95000);
    expect(estimate.col.origin.selectedRentMonthly).toBe(1131);
    expect(estimate.col.destination.selectedRentMonthly).toBe(5501);
    expect(estimate.col.containsSample).toBe(true);
    expect(estimate.checklist.map((item) => item.id)).toEqual(
      expect.arrayContaining(["ae-visa", "ae-eid", "ae-du-ejari", "ae-iloe", "tax-exit"]),
    );
    expect(estimate.checklist.map((item) => item.id)).not.toContain("us-ssn");
    expect(estimate.checklist.map((item) => item.id)).not.toContain("ae-az-tawtheeq");
  });

  it("runs Montreal to San Jose", async () => {
    const estimate = await buildEstimate({
      originCityId: "ca-qc-montreal",
      destinationCityId: "us-ca-sanjose",
      grossAnnual: 120000,
      rentTier: "rent_1br_asking",
    });
    expect(estimate.tax?.destination.complete).toBe(true);
    expect(estimate.tax?.destination.rulesets.map((ruleset) => ruleset.id)).toEqual([
      "us-federal-2026",
      "us-ca-2026",
    ]);
    expect(estimate.tax?.destination.takeHome).toBeGreaterThan(0);
    expect(estimate.col.destination.selectedRentMonthly).toBe(3163);
    expect(estimate.destination.label.en).toContain("San Jose");
    expect(estimate.checklist.map((item) => item.id)).toEqual(
      expect.arrayContaining(["us-ssn", "us-health", "us-ca-stub", "status"]),
    );
    expect(estimate.checklist.map((item) => item.id)).not.toContain("ae-du-ejari");
  });

  it("ships both examples as data, not as a hard-coded pair in the estimator", () => {
    const examples = loadExamples();
    expect(examples.map((example) => example.id)).toEqual(["montreal-dubai", "montreal-sanjose"]);
  });
});

describe("checklist adaptation", () => {
  const ids = (origin: { countryCode: string; divisionCode: string }, destination: typeof origin) =>
    selectChecklist(origin, destination).map((item) => item.id);

  it("drops the visa list for a move inside Canada and keeps the provincial health switch", () => {
    const items = ids(
      { countryCode: "CA", divisionCode: "QC" },
      { countryCode: "CA", divisionCode: "ON" },
    );
    expect(items).not.toContain("status");
    expect(items).not.toContain("passport");
    expect(items).toContain("licence-exchange");
    expect(items).toContain("ca-health-switch");
    expect(items).toContain("ca-on-ohip");
    expect(items).not.toContain("ca-qc-ramq");
  });

  it("uses Ejari in Dubai and not in Abu Dhabi", () => {
    const dubai = ids({ countryCode: "CA", divisionCode: "QC" }, { countryCode: "AE", divisionCode: "DU" });
    const abuDhabi = ids({ countryCode: "CA", divisionCode: "QC" }, { countryCode: "AE", divisionCode: "AZ" });
    expect(dubai).toContain("ae-du-ejari");
    expect(dubai).not.toContain("ae-az-tawtheeq");
    expect(abuDhabi).toContain("ae-az-tawtheeq");
    expect(abuDhabi).not.toContain("ae-du-ejari");
  });
});

describe("fallback exchange rates", () => {
  it("keeps the dirham peg and crosses CAD to AED", () => {
    const book = loadFallbackBook();
    expect(book.rates.AED).toBe(3.6725);
    expect(book.asOf).toBe("2026-11-29");
    expect(crossRate(book.rates, "CAD", "AED")).toBeCloseTo(3.6725 / 1.42629909, 8);
  });
});
