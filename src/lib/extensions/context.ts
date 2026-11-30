import { buildEstimate } from "@/lib/estimate";
import { findCity } from "@/lib/locations/load";
import type { FlatCity } from "@/lib/types";
import { getPlan } from "@/lib/plans";
import { defaultTaxYear } from "@/lib/tax/load";
import { JOB_TRACKER_EXTENSION_VERSION, type JobTrackerRelocationContext } from "@/lib/extensions/job-tracker";

function labelOf(place: FlatCity) {
  return {
    en: `${place.city.name.en}, ${place.division.name.en}, ${place.country.name.en}`,
    fr: `${place.city.name.fr}, ${place.division.name.fr}, ${place.country.name.fr}`,
  };
}

function side(place: FlatCity | null) {
  if (!place) return null;
  return {
    cityId: place.city.id,
    countryCode: place.country.code,
    divisionCode: place.division.code,
    currency: place.country.currency,
    label: labelOf(place),
  };
}

/** Read-only context a job tracker can fetch. ReloQuay does not call the tracker. */
export async function buildRelocationContext(planId: string): Promise<JobTrackerRelocationContext | null> {
  const plan = getPlan(planId);
  if (!plan) return null;
  const origin = plan.originCityId ? findCity(plan.originCityId) : null;
  const destination = plan.destinationCityId ? findCity(plan.destinationCityId) : null;

  let takeHomeOrigin: number | null = null;
  let takeHomeDestination: number | null = null;
  let destinationGross: number | null = plan.destinationGrossAnnual;
  let originGross: number | null = plan.grossAnnual;
  let converted = !plan.useDestinationGross;

  if (origin && destination && plan.grossAnnual != null) {
    const estimate = await buildEstimate({
      originCityId: origin.city.id,
      destinationCityId: destination.city.id,
      grossAnnual: plan.grossAnnual,
      grossCurrency: plan.grossCurrency,
      destinationGrossAnnual: plan.destinationGrossAnnual,
      useDestinationGross: plan.useDestinationGross,
    });
    takeHomeOrigin = estimate.tax?.origin.netKnown ? estimate.tax.origin.takeHome : null;
    takeHomeDestination = estimate.tax?.destination.netKnown ? estimate.tax.destination.takeHome : null;
    destinationGross = estimate.tax?.destinationGross ?? destinationGross;
    originGross = estimate.tax?.originGross ?? originGross;
    converted = estimate.tax?.destinationGrossIsConverted ?? converted;
  }

  return {
    version: JOB_TRACKER_EXTENSION_VERSION,
    planId: plan.id,
    updatedAt: plan.updatedAt,
    origin: side(origin),
    destination: side(destination),
    moveDate: plan.moveDate,
    grossAnnualOrigin: originGross,
    salaryCurrency: plan.grossCurrency,
    salaryAnnual: plan.grossAnnual,
    grossAnnualDestination: destinationGross,
    destinationGrossIsConverted: converted,
    takeHomeAnnualOrigin: takeHomeOrigin,
    takeHomeAnnualDestination: takeHomeDestination,
    taxYear: defaultTaxYear(),
    filing: "single",
  };
}
