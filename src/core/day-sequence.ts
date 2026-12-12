/**
 * "Sale 14 of the day" — where a sale sits inside the shop's day, and how many the day held.
 *
 * The number is derived, never stored. A sale is placed by the instant it was created and, when two
 * fall in the same millisecond, by its id. Both are facts about a record that is already immutable,
 * so re-rendering the screen, re-sorting the rows by amount, or reloading the page cannot move a
 * sale's number. That is also why old records need no renumbering pass: the same rule gives a legacy
 * sale the number it would always have had, and nothing is written back.
 *
 * The day boundary is not defined here. It is the `dayKey` the day close already uses, imported
 * rather than re-implemented, so a sale can never sit in one day's totals and another day's
 * numbering.
 */

import { dayKey } from './day-close';

/** What a record must carry to be numbered: an identity and the instant it was created. */
export interface DaySale {
  readonly id: string;
  readonly createdAt: string;
}

/** A sale with its position in its day, or `null` when the records cannot tell it apart. */
export type SequencedSale<T extends DaySale = DaySale> = T & {
  /** 1-based position within the day; `null` when two records are indistinguishable. */
  readonly ordinal: number | null;
};

export interface DaySequence<T extends DaySale = DaySale> {
  /** The shop's day key (`YYYY-MM-DD`), or `'undated'` for records with no usable timestamp. */
  readonly day: string;
  /** The day's sales, oldest first, each carrying its ordinal. */
  readonly rows: readonly SequencedSale<T>[];
  /** How many sales the day holds — manual and still-awaiting sales included. */
  readonly total: number;
  /** How many rows carry an ordinal. Equal to `total` unless two records collide. */
  readonly numbered: number;
}

/** The bucket for records whose timestamp cannot name a day. */
export const UNDATED = 'undated';

const ISO_DAY = /^\d{4}-\d{2}-\d{2}(?:T|$)/;

/**
 * The day key for a stored timestamp, or `null` when there is no usable one. The key itself is
 * `dayKey` from the day close; this only refuses values that slice cannot honestly describe.
 */
export function dayOf(at: string | null | undefined): string | null {
  if (typeof at !== 'string' || !ISO_DAY.test(at) || Number.isNaN(Date.parse(at))) return null;
  return dayKey(at);
}

/**
 * Oldest first, a shared millisecond broken by id. Plain code-unit comparison, not `localeCompare`:
 * a locale-dependent order would number the same records differently on two machines, which is the
 * one thing an ordinal must never do.
 */
function compareSales(a: DaySale, b: DaySale): number {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
}

function sequenceRows<T extends DaySale>(sales: readonly T[], day: string): DaySequence<T> {
  const sorted = [...sales].sort(compareSales);
  const rows = sorted.map((sale, index) => ({ ...sale, ordinal: index + 1 }) as SequencedSale<T>);

  // Two records with the same id at the same instant are one claim made twice: which is "first" is
  // arbitrary, so neither takes a number. Every other row keeps the position its own timestamp
  // earns, because the indistinguishable pair occupies a fixed stretch of the day either way.
  for (let start = 0; start < sorted.length; ) {
    const head = sorted[start]!;
    let end = start + 1;
    while (
      end < sorted.length &&
      sorted[end]!.createdAt === head.createdAt &&
      sorted[end]!.id === head.id
    )
      end += 1;
    if (end - start > 1) {
      for (let index = start; index < end; index += 1) {
        rows[index] = { ...rows[index]!, ordinal: null };
      }
    }
    start = end;
  }

  return {
    day,
    rows,
    total: rows.length,
    numbered: rows.reduce((count, row) => (row.ordinal === null ? count : count + 1), 0),
  };
}

function unnumbered<T extends DaySale>(sales: readonly T[], day: string): DaySequence<T> {
  const rows = sales.map((sale) => ({ ...sale, ordinal: null }) as SequencedSale<T>);
  return { day, rows, total: rows.length, numbered: 0 };
}

/**
 * Number one day's sales from 1. Records stamped on another day are ignored, so a caller that hands
 * over the whole ledger still gets a sequence that restarts at 1 at the day boundary.
 */
export function sequenceDay<T extends DaySale>(sales: readonly T[], day: string): DaySequence<T> {
  const onDay = sales.filter((sale) => dayOf(sale.createdAt) === day);
  return sequenceRows(onDay, day);
}

/** Every day in the books, oldest first, each numbered from 1. Undated records come last. */
export function daySequences<T extends DaySale>(sales: readonly T[]): DaySequence<T>[] {
  const byDay = new Map<string, T[]>();
  for (const sale of sales) {
    const day = dayOf(sale.createdAt) ?? UNDATED;
    const bucket = byDay.get(day);
    if (bucket) bucket.push(sale);
    else byDay.set(day, [sale]);
  }
  return [...byDay.entries()]
    .map(([day, rows]) => (day === UNDATED ? unnumbered(rows, day) : sequenceRows(rows, day)))
    .sort((a, b) => {
      if (a.day === UNDATED || b.day === UNDATED) {
        return a.day === UNDATED ? (b.day === UNDATED ? 0 : 1) : -1;
      }
      return a.day < b.day ? -1 : a.day > b.day ? 1 : 0;
    });
}
