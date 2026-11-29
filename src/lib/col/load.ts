import fs from "node:fs";
import path from "node:path";
import type { ColSnapshot, SourceRef } from "@/lib/types";

const dir = path.join(process.cwd(), "data", "col");

export type CostOfLivingProvider = {
  id: string;
  getSnapshot(cityId: string): ColSnapshot | null;
};

export const seedFileProvider: CostOfLivingProvider = {
  id: "seed-files",
  getSnapshot(cityId: string): ColSnapshot | null {
    const file = path.join(dir, `${cityId}.json`);
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, "utf8")) as ColSnapshot;
  },
};

/**
 * Providers are tried in order. Add another implementation and append it here;
 * snapshots stay out of component code.
 */
const providers: CostOfLivingProvider[] = [seedFileProvider];

export function getColSnapshot(cityId: string): { snapshot: ColSnapshot | null; providerId: string | null } {
  for (const provider of providers) {
    const snapshot = provider.getSnapshot(cityId);
    if (snapshot) return { snapshot, providerId: provider.id };
  }
  return { snapshot: null, providerId: null };
}

export function sourceById(snapshot: ColSnapshot, sourceId: string): SourceRef | null {
  return snapshot.sources.find((source) => source.id === sourceId) ?? null;
}
