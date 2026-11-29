import fs from "node:fs";
import path from "node:path";
import type { ChecklistItem, ChecklistView, ChecklistWhen } from "@/lib/types";

export type PlaceRef = { countryCode: string; divisionCode: string };

let itemsCache: ChecklistItem[] | null = null;

export function loadChecklistItems(): ChecklistItem[] {
  if (itemsCache) return itemsCache;
  const file = path.join(process.cwd(), "data", "checklists", "items.json");
  const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as { items: ChecklistItem[] };
  itemsCache = parsed.items;
  return itemsCache;
}

function matchesSide(
  expected: { country?: string; division?: string } | undefined,
  place: PlaceRef,
): boolean {
  if (!expected) return true;
  if (expected.country && expected.country !== place.countryCode) return false;
  if (expected.division && expected.division !== place.divisionCode) return false;
  return true;
}

export function whenMatches(when: ChecklistWhen, origin: PlaceRef, destination: PlaceRef): boolean {
  const international = origin.countryCode !== destination.countryCode;
  const divisionChange = origin.divisionCode !== destination.divisionCode || international;
  if (when.international && !international) return false;
  if (when.sameCountry && international) return false;
  if (when.divisionChange && !divisionChange) return false;
  if (!matchesSide(when.origin, origin)) return false;
  if (!matchesSide(when.destination, destination)) return false;
  return true;
}

export function selectChecklist(origin: PlaceRef, destination: PlaceRef): ChecklistView[] {
  return loadChecklistItems()
    .filter((item) => whenMatches(item.when, origin, destination))
    .map((item) => ({
      id: item.id,
      category: item.category,
      title: item.title,
      detail: item.detail,
    }));
}

export function clearChecklistCache(): void {
  itemsCache = null;
}
