/**
 * Opening float and cash count for a day. Both are optional records the merchant writes
 * down; slip does not count coins and never suggests that a variance is a mistake.
 */
const KEY = 'slip.float.v1';

export interface DayFloat {
  readonly openingMinor?: number;
  readonly countedMinor?: number;
  /** The expected cash takings the merchant compared against, in fiat minor units. */
  readonly expectedMinor?: number;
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

/** Parse a plain fiat amount like "12.50" to cents without floats leaking into arithmetic. */
export function parseMoneyToMinor(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  const [whole, frac = ''] = trimmed.split('.');
  return Number(whole) * 100 + Number((frac + '00').slice(0, 2));
}
