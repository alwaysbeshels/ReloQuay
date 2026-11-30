import fs from "node:fs";
import path from "node:path";
import type { FxQuote } from "@/lib/types";

type RateBook = { asOf: string; rates: Record<string, number>; provider: string };

const fallbackPath = path.join(process.cwd(), "data", "fx", "fallback.json");
const liveUrl = "https://latest.currency-api.pages.dev/v1/currencies/usd.min.json";

let memory: RateBook | null = null;

export function listCurrencyCodes(): string[] {
  return Object.keys(loadFallbackBook().rates).sort();
}

export function loadFallbackBook(): RateBook {
  const parsed = JSON.parse(fs.readFileSync(fallbackPath, "utf8")) as {
    asOf: string;
    source: string;
    rates: Record<string, number>;
  };
  return { asOf: parsed.asOf, rates: parsed.rates, provider: parsed.source };
}

export function crossRate(rates: Record<string, number>, from: string, to: string): number {
  const base = rates[from];
  const quote = rates[to];
  if (!base || !quote) {
    throw new Error(`Missing FX rate for ${from} or ${to}`);
  }
  return quote / base;
}

async function readCache(asOf: string): Promise<RateBook | null> {
  try {
    const { getDb } = await import("@/lib/db");
    const row = getDb()
      .prepare("SELECT payload FROM fx_cache WHERE as_of = ?")
      .get(asOf) as { payload: string } | undefined;
    if (!row) return null;
    return JSON.parse(row.payload) as RateBook;
  } catch {
    return null;
  }
}

async function writeCache(book: RateBook): Promise<void> {
  try {
    const { getDb } = await import("@/lib/db");
    getDb()
      .prepare(
        "INSERT INTO fx_cache (as_of, payload, fetched_at) VALUES (?, ?, ?) ON CONFLICT(as_of) DO UPDATE SET payload = excluded.payload, fetched_at = excluded.fetched_at",
      )
      .run(book.asOf, JSON.stringify(book), new Date().toISOString());
  } catch {
    // The estimate still works from memory or the fallback file.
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
    await writeCache(book);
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

  const cached = await readCache(today);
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
