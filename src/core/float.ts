/**
 * Opening float and cash count for a day. Both are optional records the merchant writes
 * down; slip does not count coins and never suggests that a variance is a mistake.
 */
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

/** Parse a plain fiat amount like "12.50" to cents without floats leaking into arithmetic. */
export function parseMoneyToMinor(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  const [whole, frac = ''] = trimmed.split('.');
  return Number(whole) * 100 + Number((frac + '00').slice(0, 2));
}
