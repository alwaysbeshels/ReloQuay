import fs from "node:fs";
import path from "node:path";
import type { ChecklistItem, ChecklistLink, ChecklistView, ChecklistWhen } from "@/lib/types";

export type PlaceRef = { countryCode: string; divisionCode: string };

type PortalBook = {
  countries: Record<string, ChecklistLink[]>;
  divisions: Record<string, ChecklistLink[]>;
};

let itemsCache: ChecklistItem[] | null = null;
let portalCache: PortalBook | null = null;

export function loadChecklistItems(): ChecklistItem[] {
  if (itemsCache && process.env.NODE_ENV !== "development") return itemsCache;
  const file = path.join(process.cwd(), "data", "checklists", "items.json");
  const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as { items: ChecklistItem[] };
  itemsCache = parsed.items;
  return itemsCache;
}

function loadPortals(): PortalBook {
  if (portalCache && process.env.NODE_ENV !== "development") return portalCache;
  const file = path.join(process.cwd(), "data", "checklists", "portals.json");
  portalCache = JSON.parse(fs.readFileSync(file, "utf8")) as PortalBook;
  return portalCache;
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
  if (when.placeChange && !divisionChange) return false;
  if (when.international && !international) return false;
  if (when.sameCountry && international) return false;
  if (when.divisionChange && !divisionChange) return false;
  if (!matchesSide(when.origin, origin)) return false;
  if (!matchesSide(when.destination, destination)) return false;
  return true;
}

function dedupeLinks(links: ChecklistLink[]): ChecklistLink[] {
  const seen = new Set<string>();
  return links.filter((link) => {
    if (seen.has(link.url)) return false;
    seen.add(link.url);
    return true;
  });
}

function linksFor(item: ChecklistItem, destination: PlaceRef): ChecklistLink[] {
  const book = loadPortals();
  const own = item.links ?? [];
  if (item.id === "status") {
    return dedupeLinks([...own, ...(book.countries[destination.countryCode] ?? [])]);
  }
  if (item.id === "local-registration") {
    const division = book.divisions[`${destination.countryCode}:${destination.divisionCode}`] ?? [];
    return dedupeLinks([...own, ...division]);
  }
  return own;
}

export function selectChecklist(origin: PlaceRef, destination: PlaceRef): ChecklistView[] {
  return loadChecklistItems()
    .filter((item) => whenMatches(item.when, origin, destination))
    .map((item) => ({
      id: item.id,
      category: item.category,
      title: item.title,
      detail: item.detail,
      links: linksFor(item, destination),
    }));
}

export function clearChecklistCache(): void {
  itemsCache = null;
  portalCache = null;
}
