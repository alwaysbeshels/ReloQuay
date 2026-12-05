import fs from "node:fs";
import path from "node:path";
import { getColSnapshot, sourceById } from "@/lib/col/load";
import { withElectricity } from "@/lib/col/power";
import { selectChecklist } from "@/lib/checklist/select";
import { getFxQuote, loadFallbackBook } from "@/lib/fx/fx";
import { findCity } from "@/lib/locations/load";
import { placeFacts } from "@/lib/places/facts";
import { parseRentTier, rentLabel, type RentTier } from "@/lib/housing";
import { roundCents } from "@/lib/money";
import { estimateEmployment } from "@/lib/tax/engine";
import { defaultTaxYear, resolveRulesets } from "@/lib/tax/load";
import type {
  ColLineView,
  EstimateRequest,
  EstimateResponse,
  ExampleMove,
  Gap,
  Localized,
  PlaceCostView,
  SourceRef,
} from "@/lib/types";

const DISCLAIMER: Localized = {
  fr: "ReloQuay est un outil de planification pour une personne seule avec un seul revenu d'emploi et les crédits de base. Ce n'est pas une déclaration de revenus, ni un avis fiscal, juridique ou d'immigration.",
  en: "ReloQuay is a planning model for a single person with one employment income and basic credits only. It is not a tax return and not tax, legal, or immigration advice.",
};

const REQUIRED_BASELINE = ["utilities_electric_heat", "telecom_internet_mobile"] as const;

const REQUIRED_LABELS: Record<(typeof REQUIRED_BASELINE)[number], Localized> = {
  utilities_electric_heat: {
    en: "Electricity and heating",
    fr: "Électricité et chauffage",
  },
  telecom_internet_mobile: {
    en: "Internet and mobile phone",
    fr: "Internet et téléphonie cellulaire",
  },
};

const OPTIONAL_BASELINE = ["transport_pass", "groceries"] as const;

export function loadExamples(): ExampleMove[] {
  const file = path.join(process.cwd(), "data", "examples.json");
  return JSON.parse(fs.readFileSync(file, "utf8")) as ExampleMove[];
}

function placeLabel(cityName: Localized, divisionName: Localized, countryName: Localized): Localized {
  return {
    fr: `${cityName.fr}, ${divisionName.fr}, ${countryName.fr}`,
    en: `${cityName.en}, ${divisionName.en}, ${countryName.en}`,
  };
}

function costView(
  cityId: string,
  rentTier: RentTier,
  currency: string,
): { view: PlaceCostView; snapshotItems: ReturnType<typeof getColSnapshot> } {
  const loaded = getColSnapshot(cityId);
  const adjusted = loaded.snapshot ? withElectricity(loaded.snapshot, cityId, cityId.slice(0, 2).toUpperCase(), rentTier) : null;
  if (!adjusted) {
    return {
      view: {
        cityId,
        currency,
        asOf: null,
        summary: null,
        selectedRentMonthly: null,
        baselineMonthly: null,
        knownMonthly: null,
        gaps: [{ code: "no_col", params: { city: cityId } }],
        sampleCount: 0,
        sources: [],
      },
      snapshotItems: { ...loaded, snapshot: adjusted },
    };
  }
  const snapshot = adjusted;
  const rent = snapshot.items.find((item) => item.id === rentTier);
  const baseline = snapshot.items.filter((item) => item.basket === "baseline");
  const gaps: Gap[] = [];
  if (!rent) {
    gaps.push({ code: "no_col_item", params: { city: cityId, item: rentTier } });
  }
  for (const id of REQUIRED_BASELINE) {
    if (!snapshot.items.some((item) => item.id === id)) {
      gaps.push({ code: "no_col_item", params: { city: cityId, item: id } });
    }
  }
  // A published ex-rent bundle already includes utilities. Don't add the planning lines on top of it.
  const bundled = snapshot.items.some((item) => item.id === "living_ex_rent");
  const counted = baseline.filter(
    (item) => !(bundled && (item.sourceId === "wb-price-level" || item.sourceId === "global-petrol-prices-household")),
  );
  const baselineMonthly = roundCents(counted.reduce((total, item) => total + item.monthly, 0));
  const selected = rent?.monthly ?? null;
  return {
    view: {
      cityId,
      currency: snapshot.currency,
      asOf: snapshot.asOf,
      summary: snapshot.summary,
      selectedRentMonthly: selected,
      baselineMonthly,
      knownMonthly: selected == null ? null : roundCents(selected + baselineMonthly),
      gaps,
      sampleCount: snapshot.items.filter((item) => item.quality === "sample").length,
      sources: snapshot.sources,
    },
    snapshotItems: { ...loaded, snapshot },
  };
}

export async function buildEstimate(input: EstimateRequest): Promise<EstimateResponse> {
  const origin = findCity(input.originCityId);
  const destination = findCity(input.destinationCityId);
  if (!origin || !destination) {
    throw new Error("Unknown city");
  }
  const taxYear = input.taxYear ?? defaultTaxYear();
  const rentTier: RentTier = parseRentTier(input.rentTier).tier;
  const fx = await getFxQuote(origin.country.currency, destination.country.currency);

  const originRules = resolveRulesets(taxYear, origin.country.code, origin.division.code);
  const destinationRules = resolveRulesets(taxYear, destination.country.code, destination.division.code);

  const gross =
    input.grossAnnual == null || !Number.isFinite(input.grossAnnual)
      ? null
      : roundCents(Math.min(10_000_000, Math.max(0, input.grossAnnual)));
  const offer =
    input.destinationGrossAnnual == null || !Number.isFinite(input.destinationGrossAnnual)
      ? null
      : roundCents(Math.min(10_000_000, Math.max(0, input.destinationGrossAnnual)));
  const useOffer = Boolean(input.useDestinationGross && offer != null);
  const booked = loadFallbackBook().rates;
  const requested = (input.grossCurrency || origin.country.currency).trim().toUpperCase();
  const salaryCurrency = booked[requested] ? requested : origin.country.currency;
  const fxToOrigin = await getFxQuote(salaryCurrency, origin.country.currency);
  const fxToDestination = await getFxQuote(salaryCurrency, destination.country.currency);
  const originGross = gross == null ? null : roundCents(gross * fxToOrigin.rate);
  const destinationGross = gross == null ? null : useOffer ? offer : roundCents(gross * fxToDestination.rate);

  const tax =
    gross == null || originGross == null || destinationGross == null
      ? null
      : {
          origin: estimateEmployment({
            grossAnnual: originGross,
            divisionCode: origin.division.code,
            rulesets: originRules.rulesets,
            gaps: originRules.gaps,
            currency: origin.country.currency,
          }),
          destination: estimateEmployment({
            grossAnnual: destinationGross,
            divisionCode: destination.division.code,
            rulesets: destinationRules.rulesets,
            gaps: destinationRules.gaps,
            currency: destination.country.currency,
          }),
          salaryCurrency,
          salaryAmount: gross,
          originFx: fxToOrigin,
          destinationFx: fxToDestination,
          originGross,
          destinationGross,
          destinationGrossIsConverted: !useOffer,
          takeHomeOriginInDestinationCurrency: 0,
          monthlyTakeHomeOrigin: 0,
          monthlyTakeHomeDestination: 0,
        };

  if (tax) {
    tax.takeHomeOriginInDestinationCurrency = roundCents(tax.origin.takeHome * fx.rate);
    tax.monthlyTakeHomeOrigin = tax.origin.monthlyTakeHome;
    tax.monthlyTakeHomeDestination = tax.destination.monthlyTakeHome;
  }

  const originCost = costView(origin.city.id, rentTier, origin.country.currency);
  const destinationCost = costView(destination.city.id, rentTier, destination.country.currency);
  const originSnapshot = originCost.snapshotItems.snapshot;
  const destinationSnapshot = destinationCost.snapshotItems.snapshot;
  const toOrigin = (amount: number, currency: string) =>
    currency === origin.country.currency ? amount : roundCents(amount / fx.rate);

  const present = new Set<string>();
  for (const item of [...(originSnapshot?.items ?? []), ...(destinationSnapshot?.items ?? [])]) {
    if (item.basket === "rent" && item.id !== rentTier) continue;
    present.add(item.id);
  }
  const ids = [
    rentTier,
    ...REQUIRED_BASELINE,
    ...OPTIONAL_BASELINE.filter((id) => present.has(id)),
    ...[...present].filter(
      (id) => id !== rentTier && !REQUIRED_BASELINE.includes(id as (typeof REQUIRED_BASELINE)[number]) && !OPTIONAL_BASELINE.includes(id as (typeof OPTIONAL_BASELINE)[number]),
    ),
  ];

  const lines: ColLineView[] = ids.map((id) => {
    const left = originSnapshot?.items.find((item) => item.id === id) ?? null;
    const right = destinationSnapshot?.items.find((item) => item.id === id) ?? null;
    const source =
      (left && originSnapshot ? sourceById(originSnapshot, left.sourceId) : null) ??
      (right && destinationSnapshot ? sourceById(destinationSnapshot, right.sourceId) : null);
    const missing: ("origin" | "destination")[] = [];
    if (!left) missing.push("origin");
    if (!right) missing.push("destination");
    const fallback =
      id === rentTier
        ? rentLabel(parseRentTier(rentTier).form, parseRentTier(rentTier).bedrooms)
        : (REQUIRED_LABELS[id as (typeof REQUIRED_BASELINE)[number]] ?? null);
    return {
      id,
      label: left?.label ?? right?.label ?? fallback ?? { en: id, fr: id },
      basket: left?.basket ?? right?.basket ?? "baseline",
      quality: left?.quality ?? right?.quality ?? null,
      note: left?.note ?? right?.note ?? null,
      source,
      originMonthly: left?.monthly ?? null,
      destinationMonthly: right?.monthly ?? null,
      originInOriginCurrency: left ? toOrigin(left.monthly, originSnapshot!.currency) : null,
      destinationInOriginCurrency: right ? toOrigin(right.monthly, destinationSnapshot!.currency) : null,
      missing,
    };
  });

  const paired = lines.filter(
    (line) => line.originInOriginCurrency != null && line.destinationInOriginCurrency != null,
  );
  const overlap =
    paired.length === 0
      ? null
      : roundCents(
          paired.reduce((total, line) => total + (line.destinationInOriginCurrency! - line.originInOriginCurrency!), 0),
        );
  const containsSample = lines.some((line) => line.quality === "sample");
  const basketsMatch = lines.length > 0 && lines.every((line) => line.missing.length === 0);

  const checklist = selectChecklist(
    { countryCode: origin.country.code, divisionCode: origin.division.code },
    { countryCode: destination.country.code, divisionCode: destination.division.code },
  );

  return {
    taxYear,
    filing: "single",
    origin: {
      cityId: origin.city.id,
      label: placeLabel(origin.city.name, origin.division.name, origin.country.name),
      countryCode: origin.country.code,
      divisionCode: origin.division.code,
      currency: origin.country.currency,
    },
    destination: {
      cityId: destination.city.id,
      label: placeLabel(destination.city.name, destination.division.name, destination.country.name),
      countryCode: destination.country.code,
      divisionCode: destination.division.code,
      currency: destination.country.currency,
    },
    fx,
    places: {
      origin: placeFacts(origin.city.id),
      destination: placeFacts(destination.city.id),
    },
    tax,
    col: {
      origin: originCost.view,
      destination: destinationCost.view,
      lines,
      overlapMonthlyInOriginCurrency: overlap,
      basketsMatch,
      containsSample,
    },
    checklist,
    model: { filing: "single", income: "employment", disclaimer: DISCLAIMER },
  };
}

export function listSources(estimate: EstimateResponse): SourceRef[] {
  const sources: SourceRef[] = [];
  const seen = new Set<string>();
  const push = (source: SourceRef) => {
    const key = `${source.title}|${source.url}`;
    if (seen.has(key)) return;
    seen.add(key);
    sources.push(source);
  };
  estimate.tax?.origin.sources.forEach(push);
  estimate.tax?.destination.sources.forEach(push);
  estimate.col.origin.sources.forEach(push);
  estimate.col.destination.sources.forEach(push);
  return sources;
}
