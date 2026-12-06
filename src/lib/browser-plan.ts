const STORAGE_KEY = "reloquay.plan";

export type BrowserPlan = {
  originCityId: string | null;
  destinationCityId: string | null;
  moveDate: string | null;
  grossAnnual: number | null;
  grossCurrency: string | null;
  destinationGrossAnnual: number | null;
  useDestinationGross: boolean;
  rentTier: string;
  checklist: Record<string, boolean>;
};

function storage(): Storage | null {
  if (typeof localStorage === "undefined") return null;
  return localStorage;
}

function textOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function normalizeBrowserPlan(value: unknown): BrowserPlan | null {
  if (!value || typeof value !== "object") return null;
  const plan = value as Partial<BrowserPlan>;
  const checklist: Record<string, boolean> = {};
  if (plan.checklist && typeof plan.checklist === "object") {
    for (const [id, done] of Object.entries(plan.checklist)) {
      if (done === true) checklist[id] = true;
    }
  }
  return {
    originCityId: textOrNull(plan.originCityId),
    destinationCityId: textOrNull(plan.destinationCityId),
    moveDate: textOrNull(plan.moveDate),
    grossAnnual: numberOrNull(plan.grossAnnual),
    grossCurrency: textOrNull(plan.grossCurrency)?.toUpperCase() ?? null,
    destinationGrossAnnual: numberOrNull(plan.destinationGrossAnnual),
    useDestinationGross: plan.useDestinationGross === true,
    rentTier: textOrNull(plan.rentTier) ?? "rent_condo_1",
    checklist,
  };
}

export function readBrowserPlan(): BrowserPlan | null {
  const box = storage();
  if (!box) return null;
  try {
    const raw = box.getItem(STORAGE_KEY);
    if (!raw) return null;
    return normalizeBrowserPlan(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function writeBrowserPlan(plan: BrowserPlan): boolean {
  const box = storage();
  if (!box) return false;
  try {
    box.setItem(STORAGE_KEY, JSON.stringify(plan));
    return true;
  } catch {
    return false;
  }
}

export function clearBrowserPlan() {
  storage()?.removeItem(STORAGE_KEY);
}
