/**
 * Opening float and cash count for a day. Both are optional records the merchant writes
 * down; slip does not count coins and never suggests that a variance is a mistake.
 */
import { minorUnitsOf, type CurrencyCode } from './money';

const KEY = 'slip.float.v1';

export interface FloatMovement {
  readonly id: string;
  readonly kind: 'pay-in' | 'pay-out';
  readonly amountMinor: number;
  readonly reason: string;
  readonly at: string;
}

export interface DayFloat {
  readonly openingMinor?: number;
  readonly countedMinor?: number;
  /** The expected cash takings the merchant compared against, in fiat minor units. */
  readonly expectedMinor?: number;
  /** Cash put into or taken out of the drawer during the day. */
  readonly movements?: readonly FloatMovement[];
}

type Store = { getItem(key: string): string | null; setItem(key: string, value: string): void };

function all(store: Store): Record<string, DayFloat> {
  try {
    const raw = store.getItem(KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, DayFloat>) : {};
  } catch {
    return {};
  }
}

export function readFloat(store: Store, date: string): DayFloat {
  const entry = all(store)[date];
  return entry && typeof entry === 'object' ? entry : {};
}

export function saveFloat(store: Store, date: string, entry: DayFloat): void {
  const next = { ...all(store), [date]: entry };
  store.setItem(KEY, JSON.stringify(next));
}

export function floatVarianceMinor(entry: DayFloat): number | null {
  if (typeof entry.countedMinor !== 'number' || typeof entry.expectedMinor !== 'number') return null;
  return entry.countedMinor - entry.expectedMinor;
}

/** Pay-ins minus pay-outs for the day, in fiat minor units. */
export function floatMovementNetMinor(entry: DayFloat): number {
  return (entry.movements ?? []).reduce(
    (sum, m) => sum + (m.kind === 'pay-in' ? m.amountMinor : -m.amountMinor),
    0,
  );
}

export function addFloatMovement(
  store: Store,
  date: string,
  movement: Omit<FloatMovement, 'id' | 'at'> & { at?: string },
): DayFloat {
  const current = readFloat(store, date);
  const full: FloatMovement = {
    id: `fm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 4)}`,
    kind: movement.kind,
    amountMinor: Math.round(Math.abs(movement.amountMinor)),
    reason: movement.reason.trim().slice(0, 80),
    at: movement.at ?? new Date().toISOString(),
  };
  const next: DayFloat = {
    ...current,
    movements: [...(current.movements ?? []), full],
  };
  saveFloat(store, date, next);
  return next;
}

/**
 * Note and coin values in minor units for the currencies shops most often count by hand.
 * An unknown currency returns an empty list: slip does not know its notes and coins, and
 * guessing a dollar-style table would print wrong denominations for a zero- or three-decimal
 * currency. The merchant can still type the counted total above.
 */
export function denominationsFor(currency: string): number[] {
  switch (currency.toUpperCase()) {
    case 'EUR':
      return [10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1];
    case 'GBP':
      return [5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1];
    case 'CAD':
      return [10000, 5000, 2000, 1000, 500, 200, 100, 25, 10, 5];
    case 'USD':
      return [10000, 5000, 2000, 1000, 500, 200, 100, 50, 25, 10, 5, 1];
    default:
      return [];
  }
}

/** Add up a hand count: per-denomination counts (in minor units) times their value. */
export function countCashMinor(
  counts: Readonly<Record<string, string | number>>,
  currency: string,
): number {
  let total = 0;
  for (const value of denominationsFor(currency)) {
    const raw = counts[String(value)];
    const n = typeof raw === 'number' ? raw : Number(String(raw ?? '').trim() || '0');
    if (!Number.isFinite(n) || n <= 0) continue;
    total += value * Math.floor(n);
  }
  return total;
}

/** The UTC calendar day after an ISO date (YYYY-MM-DD). */
export function nextDate(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return date;
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** Decimal places for a shop currency; 2 when the code is unknown. */
export function fiatDecimals(currency: string): number {
  try {
    return minorUnitsOf(currency as CurrencyCode);
  } catch {
    return 2;
  }
}

/** Parse a plain fiat amount like "12.50" to minor units without floats in the arithmetic. */
export function parseMoneyToMinor(text: string, currency = 'USD'): number | null {
  const decimals = fiatDecimals(currency);
  const trimmed = text.trim();
  const pattern = decimals === 0 ? /^\d+$/ : new RegExp(`^\\d+(\\.\\d{1,${decimals}})?$`);
  if (!pattern.test(trimmed)) return null;
  const [whole, frac = ''] = trimmed.split('.');
  const scale = 10 ** decimals;
  return Number(whole) * scale + Number((frac + '0'.repeat(decimals)).slice(0, decimals) || '0');
}

/** Format minor units for display in the shop's own currency (respects zero/three-decimal currencies). */
export function formatMinorMoney(minor: number, currency = 'USD'): string {
  const decimals = fiatDecimals(currency);
  const negative = minor < 0;
  const abs = Math.abs(minor);
  const scale = 10 ** decimals;
  const whole = Math.floor(abs / scale);
  const frac = abs % scale;
  const body = decimals === 0 ? String(whole) : `${whole}.${String(frac).padStart(decimals, '0')}`;
  return `${negative ? '-' : ''}${body}`;
}
