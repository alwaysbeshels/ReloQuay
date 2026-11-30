import { daysUntil, movePhase, type MovePhase } from "@/lib/format";

export type MovePrecision = "date" | "season" | "year";
export type Season = "spring" | "summer" | "autumn" | "winter";

export const SEASONS: Season[] = ["spring", "summer", "autumn", "winter"];

export type MovePlan = {
  precision: MovePrecision;
  year: number;
  season: Season | null;
  anchor: string;
  until: string;
};

const SEASON_START: Record<Season, [number, number]> = {
  spring: [3, 1],
  summer: [6, 1],
  autumn: [9, 1],
  winter: [12, 1],
};

function iso(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function lastFebruary(year: number): string {
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return iso(year, 2, leap ? 29 : 28);
}

function seasonUntil(year: number, season: Season): string {
  if (season === "spring") return iso(year, 5, 31);
  if (season === "summer") return iso(year, 8, 31);
  if (season === "autumn") return iso(year, 11, 30);
  return lastFebruary(year + 1);
}

export function parseMovePlan(value: string | null | undefined): MovePlan | null {
  if (!value) return null;
  const dated = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (dated) {
    return { precision: "date", year: Number(dated[1]), season: null, anchor: value, until: value };
  }
  const seasonal = /^(\d{4})-(spring|summer|autumn|winter)$/.exec(value);
  if (seasonal) {
    const year = Number(seasonal[1]);
    const season = seasonal[2] as Season;
    const [month, day] = SEASON_START[season];
    return { precision: "season", year, season, anchor: iso(year, month, day), until: seasonUntil(year, season) };
  }
  const yearly = /^(\d{4})$/.exec(value);
  if (yearly) {
    const year = Number(yearly[1]);
    return { precision: "year", year, season: null, anchor: iso(year, 1, 1), until: iso(year, 12, 31) };
  }
  return null;
}

export function encodeMovePlan(input: {
  precision: MovePrecision;
  year: number;
  season?: Season | null;
  date?: string | null;
}): string {
  if (input.precision === "year") return String(input.year);
  if (input.precision === "season") return `${input.year}-${input.season ?? "summer"}`;
  return input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : `${input.year}-06-01`;
}

export type MoveCountdown = {
  days: number;
  phase: MovePhase;
  mode: "until" | "during" | "past";
  plan: MovePlan;
};

/** A year or a season stays "during" while that window is open, instead of counting as a missed day. */
export function moveCountdown(value: string | null | undefined, today = new Date()): MoveCountdown | null {
  const plan = parseMovePlan(value);
  if (!plan) return null;
  const untilStart = daysUntil(plan.anchor, today);
  if (plan.precision === "date") {
    return { days: untilStart, phase: movePhase(untilStart), mode: untilStart < 0 ? "past" : "until", plan };
  }
  const untilEnd = daysUntil(plan.until, today);
  if (untilStart > 0) return { days: untilStart, phase: movePhase(untilStart), mode: "until", plan };
  if (untilEnd >= 0) return { days: untilEnd, phase: movePhase(untilEnd), mode: "during", plan };
  return { days: untilEnd, phase: "done", mode: "past", plan };
}
