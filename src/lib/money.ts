/** Round half away from zero to the nearest cent. */
export function roundCents(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  const sign = amount < 0 ? -1 : 1;
  return (sign * Math.round(Math.abs(amount) * 100 + Number.EPSILON)) / 100;
}

/** Apply a decimal rate to a dollar amount and round to the nearest cent. */
export function applyRate(amount: number, rate: number): number {
  if (amount <= 0 || rate === 0) return 0;
  const cents = Math.round(amount * 100);
  const micros = Math.round(rate * 1_000_000);
  return Math.round((cents * micros) / 1_000_000) / 100;
}

/** Apply a decimal rate to an amount that is already in cents. */
export function rateOfCents(cents: number, rate: number): number {
  if (cents <= 0 || rate === 0) return 0;
  const micros = Math.round(rate * 1_000_000);
  return Math.round((cents * micros) / 1_000_000);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
