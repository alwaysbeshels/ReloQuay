import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

let database: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (database) return database;
  const dir = path.join(process.cwd(), "data", "runtime");
  fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(path.join(dir, "reloquay.db"));
  db.exec(`
    CREATE TABLE IF NOT EXISTS plans (
      id TEXT PRIMARY KEY,
      origin_city_id TEXT,
      destination_city_id TEXT,
      move_date TEXT,
      gross_annual REAL,
      destination_gross_annual REAL,
      use_destination_gross INTEGER NOT NULL DEFAULT 0,
      rent_tier TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS checklist (
      plan_id TEXT NOT NULL,
      item_id TEXT NOT NULL,
      done INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (plan_id, item_id)
    );
    CREATE TABLE IF NOT EXISTS fx_cache (
      as_of TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      fetched_at TEXT NOT NULL
    );
  `);
  const columns = db.prepare("PRAGMA table_info(plans)").all() as { name: string }[];
  if (!columns.some((column) => column.name === "gross_currency")) {
    db.exec("ALTER TABLE plans ADD COLUMN gross_currency TEXT");
  }
  database = db;
  return db;
}

export type PlanRow = {
  id: string;
  origin_city_id: string | null;
  destination_city_id: string | null;
  move_date: string | null;
  gross_annual: number | null;
  gross_currency: string | null;
  destination_gross_annual: number | null;
  use_destination_gross: number;
  rent_tier: string | null;
  created_at: string;
  updated_at: string;
};

export function rowToPlan(row: PlanRow, checks: { item_id: string; done: number }[]) {
  return {
    id: row.id,
    originCityId: row.origin_city_id,
    destinationCityId: row.destination_city_id,
    moveDate: row.move_date,
    grossAnnual: row.gross_annual,
    grossCurrency: row.gross_currency,
    destinationGrossAnnual: row.destination_gross_annual,
    useDestinationGross: row.use_destination_gross === 1,
    rentTier: row.rent_tier ?? "rent_condo_1",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    checklist: Object.fromEntries(checks.map((item) => [item.item_id, item.done === 1])),
  };
}
