import type { Localized } from "@/lib/types";

export const HOUSING_FORMS = ["condo", "house"] as const;
export const BEDROOM_COUNTS = ["studio", "1", "2", "3"] as const;

export type HousingForm = (typeof HOUSING_FORMS)[number];
export type BedroomCount = (typeof BEDROOM_COUNTS)[number];
export type RentTier = `rent_${HousingForm}_${BedroomCount}`;

export const RENT_TIERS: RentTier[] = HOUSING_FORMS.flatMap((form) =>
  BEDROOM_COUNTS.map((count) => `rent_${form}_${count}` as RentTier),
);

const FORM_LABEL: Record<HousingForm, Localized> = {
  condo: { en: "Condo", fr: "Condo" },
  house: { en: "House", fr: "Maison" },
};

const BED_LABEL: Record<BedroomCount, Localized> = {
  studio: { en: "studio", fr: "studio" },
  "1": { en: "1 bedroom", fr: "1 chambre" },
  "2": { en: "2 bedrooms", fr: "2 chambres" },
  "3": { en: "3 bedrooms", fr: "3 chambres" },
};

export function rentLabel(form: HousingForm, bedrooms: BedroomCount): Localized {
  return {
    en: `${FORM_LABEL[form].en}, ${BED_LABEL[bedrooms].en}`,
    fr: `${FORM_LABEL[form].fr}, ${BED_LABEL[bedrooms].fr}`,
  };
}

/** Accepts the current ids and the previous 1-bedroom / 3-bedroom tiers. */
export function parseRentTier(value: string | null | undefined): {
  form: HousingForm;
  bedrooms: BedroomCount;
  tier: RentTier;
} {
  const direct = /^rent_(condo|house)_(studio|1|2|3)$/.exec(value ?? "");
  if (direct) {
    const form = direct[1] as HousingForm;
    const bedrooms = direct[2] as BedroomCount;
    return { form, bedrooms, tier: `rent_${form}_${bedrooms}` };
  }
  if (value === "rent_3br_typical") return { form: "condo", bedrooms: "3", tier: "rent_condo_3" };
  return { form: "condo", bedrooms: "1", tier: "rent_condo_1" };
}
