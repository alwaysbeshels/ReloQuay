import { describe, expect, it } from "vitest";
import { getColSnapshot } from "@/lib/col/load";
import { electricityBill } from "@/lib/col/power";
import { buildEstimate, loadExamples } from "@/lib/estimate";
import { crossRate, loadFallbackBook } from "@/lib/fx/fx";
import { formatMoney } from "@/lib/format";
import { placeFacts } from "@/lib/places/facts";
import { moveCountdown } from "@/lib/move";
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
    expect(snapshot?.items.find((item) => item.id === "rent_condo_1")).toMatchObject({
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
      rentTier: "rent_condo_1",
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
    expect(estimate.tax?.origin.currency).toBe("CAD");
    expect(estimate.tax?.origin.grossAnnual).toBe(95000);
    expect(estimate.tax?.originFx.rate).toBe(1);
    expect(estimate.places.origin.timezone).toBe("America/Toronto");
    expect(estimate.places.destination.timezone).toBe("Asia/Dubai");
    expect(estimate.places.destination.temperatureC?.summer).toBeGreaterThan(
      estimate.places.origin.temperatureC?.summer ?? 100,
    );
    expect(estimate.col.containsSample).toBe(true);
    expect(estimate.checklist.map((item) => item.id)).toEqual(
      expect.arrayContaining(["ae-visa", "ae-eid", "ae-du-ejari", "ae-iloe", "tax-exit"]),
    );
    expect(estimate.checklist.map((item) => item.id)).not.toContain("us-ssn");
    expect(estimate.checklist.map((item) => item.id)).not.toContain("ae-az-tawtheeq");
  });

  it("converts a USD salary into CAD at origin and AED at the destination", async () => {
    const estimate = await buildEstimate({
      originCityId: "ca-qc-montreal",
      destinationCityId: "ae-du-dubai",
      grossAnnual: 100000,
      grossCurrency: "USD",
      rentTier: "rent_condo_1",
    });
    const book = loadFallbackBook();
    expect(estimate.tax?.salaryCurrency).toBe("USD");
    expect(estimate.tax?.origin.currency).toBe("CAD");
    expect(estimate.tax?.origin.grossAnnual).toBeCloseTo(100000 * crossRate(book.rates, "USD", "CAD"), 1);
    expect(estimate.tax?.destination.currency).toBe("AED");
    expect(estimate.tax?.destination.grossAnnual).toBeCloseTo(100000 * crossRate(book.rates, "USD", "AED"), 1);
    expect(estimate.tax?.originFx).toMatchObject({ from: "USD", to: "CAD" });
    expect(estimate.tax?.destinationFx).toMatchObject({ from: "USD", to: "AED" });
    expect(formatMoney(estimate.tax!.origin.grossAnnual, "CAD", "en")).toMatch(/CAD$/);
    expect(formatMoney(1131, "CAD", "en")).not.toMatch(/\$/);
  });

  it("runs Montreal to San Jose", async () => {
    const estimate = await buildEstimate({
      originCityId: "ca-qc-montreal",
      destinationCityId: "us-ca-sanjose",
      grossAnnual: 120000,
      rentTier: "rent_condo_1",
    });
    expect(estimate.tax?.destination.complete).toBe(true);
    expect(estimate.tax?.destination.rulesets.map((ruleset) => ruleset.id)).toEqual([
      "us-federal-2026",
      "us-ca-2026",
    ]);
    expect(estimate.tax?.destination.takeHome).toBeGreaterThan(0);
    expect(estimate.col.destination.selectedRentMonthly).toBe(2746);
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
    expect(book.rates.BRL).toBeGreaterThan(0);
  });
});

describe("world country list", () => {
  it("includes sovereign countries beyond the seeded dozen, with a capital when GeoNames has one", () => {
    const countries = loadCountries();
    const codes = new Set(countries.map((country) => country.code));
    for (const code of ["BR", "DE", "IN", "JP", "MX", "NG", "KR", "ZA"]) {
      expect(codes.has(code)).toBe(true);
    }
    expect(countries.length).toBeGreaterThanOrEqual(190);
    const brazil = countries.find((country) => country.code === "BR");
    expect(brazil).toMatchObject({
      currency: "BRL",
      name: { en: "Brazil", fr: "Brésil" },
      divisionCoverage: "partial",
    });
    expect(brazil?.divisions[0]?.cities[0]?.name.en).toBe("Brasília");
    expect(formatMoney(1000, "", "fr")).not.toMatch(/NaN/);
    expect(formatMoney(1000, "CAD", "en")).toBe("1,000 CAD");
    const empty = [];
    for (const country of countries) {
      for (const division of country.divisions) {
        if (division.cities.length === 0) empty.push(`${country.code}:${division.code}`);
      }
    }
    expect(empty).toEqual([]);
    expect(placeFacts("ca-qc-montreal").temperatureC?.winter).toBeLessThan(0);
  });

  it("estimates a move to a capital that has no tax file without dropping the currency", async () => {
    const estimate = await buildEstimate({
      originCityId: "ca-qc-montreal",
      destinationCityId: "br-nat-brasilia",
      grossAnnual: 95000,
      rentTier: "rent_condo_1",
    });
    expect(estimate.fx.to).toBe("BRL");
    expect(estimate.tax?.destination.currency).toBe("BRL");
    expect(estimate.tax?.destination.gaps.map((gap) => gap.code)).toContain("no_country_rules");
    expect(estimate.tax?.destination.takeHome).toBeGreaterThan(0);
    expect(formatMoney(estimate.tax!.destination.takeHome, estimate.tax!.destination.currency, "fr")).toBeTruthy();
    expect(estimate.tax?.destination.netKnown).toBe(false);
    expect(estimate.tax?.origin.netKnown).toBe(true);
    expect(estimate.col.lines.map((line) => line.id)).toEqual(
      expect.arrayContaining(["rent_condo_1", "utilities_electric_heat", "telecom_internet_mobile"]),
    );
    const brasiliaPower = estimate.col.lines.find((line) => line.id === "utilities_electric_heat");
    expect(brasiliaPower?.destinationMonthly).toBeGreaterThan(0);
    expect(brasiliaPower?.quality).toBe("sample");
    expect(brasiliaPower?.originMonthly).not.toBe(brasiliaPower?.destinationMonthly);
  });
});

describe("electricity follows the home and the city", () => {
  const bill = (cityId: string, country: string, currency: string, tier: "rent_condo_studio" | "rent_condo_1" | "rent_condo_3" | "rent_house_3") =>
    electricityBill(cityId, country, currency, tier)?.monthly ?? 0;

  it("charges a studio less than a three-bedroom, and a cold city more than a mild one", () => {
    const studio = bill("ca-qc-montreal", "CA", "CAD", "rent_condo_studio");
    const oneBed = bill("ca-qc-montreal", "CA", "CAD", "rent_condo_1");
    const threeBed = bill("ca-qc-montreal", "CA", "CAD", "rent_condo_3");
    const house = bill("ca-qc-montreal", "CA", "CAD", "rent_house_3");
    expect(studio).toBeGreaterThan(0);
    expect(studio).toBeLessThan(oneBed);
    expect(oneBed).toBeLessThan(threeBed);
    expect(threeBed).toBeLessThan(house);
    expect(bill("ca-mb-winnipeg", "CA", "CAD", "rent_condo_1")).toBeGreaterThan(
      bill("ca-bc-vancouver", "CA", "CAD", "rent_condo_1"),
    );
    expect(bill("ae-du-dubai", "AE", "AED", "rent_condo_1")).not.toBe(oneBed);
  });
});

describe("departure window", () => {
  it("keeps a season open after it has started", () => {
    const during = moveCountdown("2026-autumn", new Date(2026, 10, 1));
    expect(during?.mode).toBe("during");
    expect(during?.plan.anchor).toBe("2026-09-01");
    const ahead = moveCountdown("2027", new Date(2026, 10, 29));
    expect(ahead?.mode).toBe("until");
    expect(ahead?.plan.precision).toBe("year");
  });
});

describe("paperwork links", () => {
  it("attaches an official page for a known country and a division, and still lists the task without one", () => {
    const france = selectChecklist({ countryCode: "CA", divisionCode: "QC" }, { countryCode: "FR", divisionCode: "IDF" });
    expect(france.find((item) => item.id === "status")?.links.map((link) => link.url)).toEqual([
      "https://www.service-public.fr/particuliers/vosdroits/N19804",
    ]);
    expect(france.find((item) => item.id === "local-registration")).toBeTruthy();
    const quebec = selectChecklist({ countryCode: "CA", divisionCode: "ON" }, { countryCode: "CA", divisionCode: "QC" });
    expect(quebec.find((item) => item.id === "local-registration")?.links[0]?.url).toBe("https://www.ramq.gouv.qc.ca/en");
    expect(quebec.find((item) => item.id === "ca-qc-ramq")?.links[0]?.url).toBe("https://www.ramq.gouv.qc.ca/en");
    const brazil = selectChecklist({ countryCode: "CA", divisionCode: "QC" }, { countryCode: "BR", divisionCode: "NAT" });
    expect(brazil.find((item) => item.id === "status")?.links).toEqual([]);
    expect(brazil.find((item) => item.id === "local-registration")).toBeTruthy();
  });
});
