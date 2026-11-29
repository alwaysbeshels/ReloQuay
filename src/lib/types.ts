export type Locale = "fr" | "en";

export type Localized = { en: string; fr: string };

export type ColQuality = "official" | "official_rounded" | "published_secondary" | "sample";

export type DivisionIncomeTax = "required" | "none";

export type City = {
  id: string;
  name: Localized;
  aliases: string[];
  metro: Localized | null;
  lat: number;
  lon: number;
};

export type Division = {
  code: string;
  iso: string;
  name: Localized;
  type: string;
  cities: City[];
};

export type Country = {
  code: string;
  iso3: string;
  name: Localized;
  currency: string;
  divisionLabel: Localized;
  divisionCoverage: "complete" | "partial";
  coverageNote: Localized | null;
  divisions: Division[];
};

export type FlatCity = {
  city: City;
  division: Division;
  country: Country;
};

export type SourceRef = {
  id?: string;
  title: string;
  url: string;
  retrieved: string;
  publisher?: string;
};

export type ColItem = {
  id: string;
  label: Localized;
  monthly: number;
  quality: ColQuality;
  sourceId: string;
  basket: "rent" | "baseline";
  note: Localized | null;
};

export type ColSnapshot = {
  cityId: string;
  asOf: string;
  currency: string;
  household: "one_adult";
  summary: Localized;
  sources: SourceRef[];
  items: ColItem[];
};

export type Bracket = { upTo: number | null; rate: number };

export type Deduction = {
  id: string;
  type: "fixed" | "percent";
  label: Localized;
  amount?: number;
  rate?: number;
  min?: number;
  max?: number;
  of?: "gross" | "after_shared";
};

export type Credit =
  | {
      id: string;
      type: "fixed_credit";
      label: Localized;
      amount: number;
    }
  | {
      id: string;
      type: "fixed_base";
      label: Localized;
      base: number;
      rate: number;
      capBaseAtGross?: boolean;
    }
  | {
      id: string;
      type: "phased_base";
      label: Localized;
      maxBase: number;
      minBase: number;
      phaseOutStart: number;
      phaseOutEnd: number;
      rate: number;
    }
  | {
      id: string;
      type: "tagged_contributions";
      label: Localized;
      tag: string;
      rate: number;
    };

export type SocialContribution = {
  id: string;
  label: Localized;
  tag?: string;
  quality: "official" | "simplified";
  notes?: Localized;
  when?: { divisionIn?: string[]; divisionNotIn?: string[] };
  deductFromTaxableIncome?: boolean;
  above?: number;
  upTo?: number | null;
  rate?: number;
  overrides?: { divisionIn: string[]; rate: number }[];
  annualTiers?: { monthlyGrossAtMost: number | null; annualAmount: number }[];
  source: SourceRef;
};

export type HealthStep = {
  upTo: number | null;
  flat?: number;
  base?: number;
  threshold?: number;
  rate?: number;
};

export type TaxProfile = {
  noIncomeTax?: { label: Localized };
  deductions?: Deduction[];
  brackets?: Bracket[];
  credits?: Credit[];
  social?: SocialContribution[];
  abatement?: { whenDivisionIn: string[]; rate: number; label: Localized };
  decote?: { maxTax: number; base: number; rate: number; label: Localized };
  surtax?: { layers: { above: number; rate: number }[]; label: Localized };
  reduction?: { type: "ontario_basic"; basicAmount: number; label: Localized };
  healthPremium?: { label: Localized; steps: HealthStep[] };
  extraTax?: { label: Localized; rate: number; taxableIncomeAbove: number };
};

export type TaxRuleset = {
  id: string;
  taxYear: number;
  countryCode: string;
  divisionCode: string | null;
  currency: string;
  name: Localized;
  divisionIncomeTax?: DivisionIncomeTax;
  sources: SourceRef[];
  notes: Localized;
  limitations: Localized;
  profiles: { single: TaxProfile };
};

export type Gap = {
  code:
    | "no_country_rules"
    | "no_division_rules"
    | "no_col"
    | "no_col_item"
    | "fx_fallback";
  params: Record<string, string>;
};

export type TaxLineKind =
  | "income_tax"
  | "social"
  | "credit"
  | "abatement"
  | "deduction"
  | "surtax"
  | "reduction"
  | "premium"
  | "decote"
  | "extra"
  | "none";

export type TaxLine = {
  id: string;
  rulesetId: string;
  level: "country" | "division";
  kind: TaxLineKind;
  label: Localized;
  amount: number;
  quality?: "official" | "simplified";
};

export type RulesetResult = {
  id: string;
  level: "country" | "division";
  name: Localized;
  taxableIncome: number;
  bracketTax: number;
  creditsApplied: number;
  abatement: number;
  decote: number;
  reduction: number;
  surtax: number;
  premium: number;
  extra: number;
  payable: number;
  noIncomeTax: boolean;
  lines: TaxLine[];
};

export type PlaceTaxResult = {
  grossAnnual: number;
  currency: string;
  incomeTax: number;
  social: number;
  takeHome: number;
  effectiveRate: number;
  monthlyTakeHome: number;
  sharedDeductions: number;
  rulesets: RulesetResult[];
  socialLines: TaxLine[];
  complete: boolean;
  gaps: Gap[];
  sources: SourceRef[];
  limitations: Localized[];
};

export type FxQuote = {
  from: string;
  to: string;
  rate: number;
  asOf: string;
  source: "live" | "cache" | "fallback" | "identity";
  provider: string;
};

export type ColLineView = {
  id: string;
  label: Localized;
  basket: "rent" | "baseline";
  quality: ColQuality | null;
  note: Localized | null;
  source: SourceRef | null;
  originMonthly: number | null;
  destinationMonthly: number | null;
  originInOriginCurrency: number | null;
  destinationInOriginCurrency: number | null;
  missing: ("origin" | "destination")[];
};

export type ChecklistItem = {
  id: string;
  category: string;
  title: Localized;
  detail: Localized;
  when: ChecklistWhen;
};

export type ChecklistWhen = {
  always?: boolean;
  international?: boolean;
  sameCountry?: boolean;
  divisionChange?: boolean;
  destination?: { country?: string; division?: string };
  origin?: { country?: string; division?: string };
};

export type ChecklistView = {
  id: string;
  category: string;
  title: Localized;
  detail: Localized;
};

export type ExampleMove = {
  id: string;
  originCityId: string;
  destinationCityId: string;
  grossAnnual: number;
  moveDate: string;
  title: Localized;
  blurb: Localized;
};

export type RentTier = "rent_1br_typical" | "rent_1br_asking" | "rent_3br_typical";

export type EstimateRequest = {
  originCityId: string;
  destinationCityId: string;
  grossAnnual?: number | null;
  destinationGrossAnnual?: number | null;
  useDestinationGross?: boolean;
  taxYear?: number;
  rentTier?: RentTier;
};

export type PlaceCostView = {
  cityId: string;
  currency: string;
  asOf: string | null;
  summary: Localized | null;
  selectedRentMonthly: number | null;
  baselineMonthly: number | null;
  knownMonthly: number | null;
  gaps: Gap[];
  sampleCount: number;
  sources: SourceRef[];
};

export type EstimateResponse = {
  taxYear: number;
  filing: "single";
  origin: {
    cityId: string;
    label: Localized;
    countryCode: string;
    divisionCode: string;
    currency: string;
  };
  destination: {
    cityId: string;
    label: Localized;
    countryCode: string;
    divisionCode: string;
    currency: string;
  };
  fx: FxQuote;
  tax: null | {
    origin: PlaceTaxResult;
    destination: PlaceTaxResult;
    originGross: number;
    destinationGross: number;
    destinationGrossIsConverted: boolean;
    takeHomeOriginInDestinationCurrency: number;
    monthlyTakeHomeOrigin: number;
    monthlyTakeHomeDestination: number;
  };
  col: {
    origin: PlaceCostView;
    destination: PlaceCostView;
    lines: ColLineView[];
    overlapMonthlyInOriginCurrency: number | null;
    basketsMatch: boolean;
    containsSample: boolean;
  };
  checklist: ChecklistView[];
  model: {
    filing: "single";
    income: "employment";
    disclaimer: Localized;
  };
};
