import { afterEach, describe, expect, it } from "vitest";
import { clearBrowserPlan, normalizeBrowserPlan, readBrowserPlan, writeBrowserPlan } from "@/lib/browser-plan";

function installStorage() {
  const values = new Map<string, string>();
  const box = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
  Object.defineProperty(globalThis, "localStorage", { value: box, configurable: true });
}

afterEach(() => {
  Reflect.deleteProperty(globalThis, "localStorage");
});

describe("browser plan", () => {
  it("keeps one visitor's move in localStorage", () => {
    installStorage();
    writeBrowserPlan({
      originCityId: "ca-qc-montreal",
      destinationCityId: "ae-du-dubai",
      moveDate: "2027-summer",
      grossAnnual: 125000,
      grossCurrency: "USD",
      destinationGrossAnnual: null,
      useDestinationGross: false,
      rentTier: "rent_condo_studio",
      checklist: { passport: true, unused: false },
    });
    expect(readBrowserPlan()).toEqual({
      originCityId: "ca-qc-montreal",
      destinationCityId: "ae-du-dubai",
      moveDate: "2027-summer",
      grossAnnual: 125000,
      grossCurrency: "USD",
      destinationGrossAnnual: null,
      useDestinationGross: false,
      rentTier: "rent_condo_studio",
      checklist: { passport: true },
    });
    clearBrowserPlan();
    expect(readBrowserPlan()).toBeNull();
  });

  it("ignores a broken payload", () => {
    expect(normalizeBrowserPlan(null)).toBeNull();
    expect(normalizeBrowserPlan("nope")).toBeNull();
    expect(normalizeBrowserPlan({})).toMatchObject({
      originCityId: null,
      rentTier: "rent_condo_1",
      checklist: {},
    });
  });
});