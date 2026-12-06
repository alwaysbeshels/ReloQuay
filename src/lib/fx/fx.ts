import { catalog } from "@/lib/data/catalog";
import type { FxQuote } from "@/lib/types";

type RateBook = { asOf: string; rates: Record<string, number>; provider: string };

const liveUrl = "https://latest.currency-api.pages.dev/v1/currencies/usd.min.json";
const CACHE_KEY = "reloquay.fx";

let memory: RateBook | null = null;

export function listCurrencyCodes(): string[] {
  return Object.keys(loadFallbackBook().rates).sort();
}

export function loadFallbackBook(): RateBook {
  return { asOf: catalog.fx.asOf, rates: catalog.fx.rates, provider: catalog.fx.source };
}

export function crossRate(rates: Record<string, number>, from: string, to: string): number {
  const base = rates[from];
  const quote = rates[to];
  if (!base || !quote) {
    throw new Error(`Missing FX rate for ${from} or ${to}`);
  }
  return quote / base;
}

function readCache(day: string): RateBook | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const stored = JSON.parse(raw) as { day: string; book: RateBook };
    if (stored.day !== day) return null;
    return stored.book;
  } catch {
    return null;
  }
}

function writeCache(day: string, book: RateBook): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ day, book }));
  } catch {
    // The estimate still works from memory or the bundled fallback.
  }
}

async function fetchLive(): Promise<RateBook | null> {
  if (process.env.RELOQUAY_FX === "fallback") return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const response = await fetch(liveUrl, { signal: controller.signal, cache: "no-store" });
    clearTimeout(timer);
    if (!response.ok) return null;
    const body = (await response.json()) as { date: string; usd: Record<string, number> };
    const rates: Record<string, number> = { USD: 1 };
    for (const [code, value] of Object.entries(body.usd)) {
      if (typeof value === "number" && Number.isFinite(value) && value > 0) {
        rates[code.toUpperCase()] = value;
      }
    }
    const book: RateBook = {
      asOf: body.date,
      rates,
      provider: "fawazahmed0/currency-api",
    };
    memory = book;
    writeCache(new Date().toISOString().slice(0, 10), book);
    return book;
  } catch {
    return null;
  }
}

export async function getFxQuote(from: string, to: string): Promise<FxQuote> {
  if (from === to) {
    return {
      from,
      to,
      rate: 1,
      asOf: new Date().toISOString().slice(0, 10),
      source: "identity",
      provider: "identity",
    };
  }

  if (process.env.RELOQUAY_FX === "fallback") {
    const fallback = loadFallbackBook();
    return {
      from,
      to,
      rate: crossRate(fallback.rates, from, to),
      asOf: fallback.asOf,
      source: "fallback",
      provider: fallback.provider,
    };
  }

  const today = new Date().toISOString().slice(0, 10);
  if (memory?.asOf === today && memory.rates[from] && memory.rates[to]) {
    return {
      from,
      to,
      rate: crossRate(memory.rates, from, to),
      asOf: memory.asOf,
      source: "cache",
      provider: memory.provider,
    };
  }

  const cached = readCache(today);
  if (cached?.rates[from] && cached.rates[to]) {
    memory = cached;
    return {
      from,
      to,
      rate: crossRate(cached.rates, from, to),
      asOf: cached.asOf,
      source: "cache",
      provider: cached.provider,
    };
  }

  const live = await fetchLive();
  if (live?.rates[from] && live.rates[to]) {
    return {
      from,
      to,
      rate: crossRate(live.rates, from, to),
      asOf: live.asOf,
      source: "live",
      provider: live.provider,
    };
  }

  const fallback = loadFallbackBook();
  return {
    from,
    to,
    rate: crossRate(fallback.rates, from, to),
    asOf: fallback.asOf,
    source: "fallback",
    provider: fallback.provider,
  };
}
