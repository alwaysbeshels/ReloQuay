import { randomUUID } from "node:crypto";
import { getDb, rowToPlan, type PlanRow } from "@/lib/db";
import type { RentTier } from "@/lib/types";

export type PlanInput = {
  originCityId?: string | null;
  destinationCityId?: string | null;
  moveDate?: string | null;
  grossAnnual?: number | null;
  grossCurrency?: string | null;
  destinationGrossAnnual?: number | null;
  useDestinationGross?: boolean;
  rentTier?: RentTier | string | null;
};

export function listPlans() {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM plans ORDER BY updated_at DESC").all() as PlanRow[];
  return rows.map((row) => {
    const checks = db.prepare("SELECT item_id, done FROM checklist WHERE plan_id = ?").all(row.id) as {
      item_id: string;
      done: number;
    }[];
    return rowToPlan(row, checks);
  });
}

export function getPlan(id: string) {
  const db = getDb();
  const row = db.prepare("SELECT * FROM plans WHERE id = ?").get(id) as PlanRow | undefined;
  if (!row) return null;
  const checks = db.prepare("SELECT item_id, done FROM checklist WHERE plan_id = ?").all(id) as {
    item_id: string;
    done: number;
  }[];
  return rowToPlan(row, checks);
}

export function createPlan(input: PlanInput = {}) {
  const db = getDb();
  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO plans (
      id, origin_city_id, destination_city_id, move_date, gross_annual, gross_currency,
      destination_gross_annual, use_destination_gross, rent_tier, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.originCityId ?? null,
    input.destinationCityId ?? null,
    input.moveDate ?? null,
    input.grossAnnual ?? null,
    input.grossCurrency?.trim().toUpperCase() || null,
    input.destinationGrossAnnual ?? null,
    input.useDestinationGross ? 1 : 0,
    input.rentTier ?? "rent_condo_1",
    now,
    now,
  );
  return getPlan(id);
}

export function updatePlan(id: string, input: PlanInput) {
  const existing = getPlan(id);
  if (!existing) return null;
  const db = getDb();
  db.prepare(
    `UPDATE plans SET
      origin_city_id = ?,
      destination_city_id = ?,
      move_date = ?,
      gross_annual = ?,
      gross_currency = ?,
      destination_gross_annual = ?,
      use_destination_gross = ?,
      rent_tier = ?,
      updated_at = ?
    WHERE id = ?`,
  ).run(
    input.originCityId ?? null,
    input.destinationCityId ?? null,
    input.moveDate ?? null,
    input.grossAnnual ?? null,
    input.grossCurrency?.trim().toUpperCase() || null,
    input.destinationGrossAnnual ?? null,
    input.useDestinationGross ? 1 : 0,
    input.rentTier ?? "rent_condo_1",
    new Date().toISOString(),
    id,
  );
  return getPlan(id);
}

export function setChecklistItem(planId: string, itemId: string, done: boolean) {
  if (!getPlan(planId)) return null;
  const db = getDb();
  db.prepare(
    `INSERT INTO checklist (plan_id, item_id, done) VALUES (?, ?, ?)
     ON CONFLICT(plan_id, item_id) DO UPDATE SET done = excluded.done`,
  ).run(planId, itemId, done ? 1 : 0);
  db.prepare("UPDATE plans SET updated_at = ? WHERE id = ?").run(new Date().toISOString(), planId);
  return getPlan(planId);
}

export function deletePlan(id: string) {
  const db = getDb();
  db.prepare("DELETE FROM checklist WHERE plan_id = ?").run(id);
  const result = db.prepare("DELETE FROM plans WHERE id = ?").run(id);
  return result.changes > 0;
}
