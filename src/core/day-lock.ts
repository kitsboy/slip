/**
 * A counted day can be closed and locked. Like the till lock this is a curtain, not a vault:
 * it stops a rushed tap from changing a day that was already counted, and it is honest that
 * anyone with the browser's tools could lift it.
 */

export interface DayLock {
  readonly lockedAt: string;
}

const KEY = 'slip.day-locks.v1';

type Store = { getItem(key: string): string | null; setItem(key: string, value: string): void };

function all(store: Store): Record<string, DayLock> {
  try {
    const raw = store.getItem(KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, DayLock> = {};
    for (const [date, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(date) && value && typeof (value as DayLock).lockedAt === 'string') {
        out[date] = { lockedAt: (value as DayLock).lockedAt };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function isDayLocked(store: Store, date: string): boolean {
  return Boolean(all(store)[date]);
}

export function lockDay(store: Store, date: string): void {
  const next = all(store);
  next[date] = { lockedAt: new Date().toISOString() };
  store.setItem(KEY, JSON.stringify(next));
}

export function unlockDay(store: Store, date: string): void {
  const next = all(store);
  delete next[date];
  store.setItem(KEY, JSON.stringify(next));
}

/** Lock every listed day earlier than `date`. Returns how many were newly locked. */
export function lockDaysBefore(store: Store, date: string, dates: readonly string[]): number {
  const next = all(store);
  let count = 0;
  for (const day of dates) {
    if (day < date && !next[day]) {
      next[day] = { lockedAt: new Date().toISOString() };
      count += 1;
    }
  }
  if (count > 0) store.setItem(KEY, JSON.stringify(next));
  return count;
}

export function lockedDayCount(store: Store): number {
  return Object.keys(all(store)).length;
}
