import { describe, expect, it } from 'vitest';
import { dayKey } from '../src/core/day-close';
import { UNDATED, dayOf, daySequences, sequenceDay } from '../src/core/day-sequence';

/**
 * "Sale n of the day."
 *
 * The point of an ordinal is that it is the same number every time anyone looks: the till on the
 * counter, the printout, the CSV, tomorrow's audit. So these tests poke at the two things that make
 * a number wobble — an array that is not in time order, and two sales stamped in the same
 * millisecond — and at the thing that resets it, the day boundary.
 */

const DAY = '2026-11-16';

function sale(id: string, at: string) {
  return { id, createdAt: at };
}

const early = sale('inv-c', `${DAY}T08:00:00.000Z`);
const midday = sale('inv-a', `${DAY}T12:30:00.000Z`);
const late = sale('inv-b', `${DAY}T17:05:00.000Z`);

describe('a day with no sales', () => {
  it('reports zero and no rows rather than inventing a sale', () => {
    const seq = sequenceDay([], DAY);
    expect(seq.total).toBe(0);
    expect(seq.numbered).toBe(0);
    expect(seq.rows).toEqual([]);
    expect(seq.day).toBe(DAY);
  });
});

describe('a day with one sale', () => {
  it('calls it sale 1 of 1', () => {
    const seq = sequenceDay([sale('inv-only', `${DAY}T09:15:00.000Z`)], DAY);
    expect(seq.total).toBe(1);
    expect(seq.numbered).toBe(1);
    expect(seq.rows[0]?.ordinal).toBe(1);
  });
});

describe('two sales on the same day', () => {
  it('numbers them 1 then 2 by when they were created, not by array order', () => {
    // Deliberately shuffled: the input order is whatever the ledger happened to hold.
    const seq = sequenceDay([late, early, midday], DAY);
    expect(seq.rows.map((row) => row.id)).toEqual(['inv-c', 'inv-a', 'inv-b']);
    expect(seq.rows.map((row) => row.ordinal)).toEqual([1, 2, 3]);
    expect(seq.total).toBe(3);
    expect(seq.numbered).toBe(3);
  });

  it('gives the same numbers when the array is reversed (re-render proof)', () => {
    const forwards = sequenceDay([early, midday, late], DAY);
    const backwards = sequenceDay([late, midday, early], DAY);
    expect(backwards).toEqual(forwards);
  });
});

describe('the same millisecond', () => {
  const instant = `${DAY}T10:00:00.000Z`;

  it('breaks the tie by id, so the order is reproducible', () => {
    const seq = sequenceDay([sale('inv-b', instant), sale('inv-a', instant)], DAY);
    expect(seq.rows.map((row) => row.id)).toEqual(['inv-a', 'inv-b']);
    expect(seq.rows.map((row) => row.ordinal)).toEqual([1, 2]);
  });

  it('does not depend on which of the tied records came first', () => {
    const one = sequenceDay([sale('inv-z', instant), sale('inv-m', instant)], DAY);
    const other = sequenceDay([sale('inv-m', instant), sale('inv-z', instant)], DAY);
    expect(other.rows).toEqual(one.rows);
  });
});

describe('the day boundary', () => {
  it('restarts at 1 on the next day', () => {
    const book = [early, midday, sale('inv-next', '2026-11-17T09:00:00.000Z')];
    expect(sequenceDay(book, DAY).rows.map((row) => row.ordinal)).toEqual([1, 2]);
    const next = sequenceDay(book, '2026-11-17');
    expect(next.rows.map((row) => row.id)).toEqual(['inv-next']);
    expect(next.rows.map((row) => row.ordinal)).toEqual([1]);
    expect(next.total).toBe(1);
  });

  it('puts the last millisecond of a day and the first of the next on opposite sides', () => {
    const beforeMidnight = sale('inv-late', '2026-11-16T23:59:59.999Z');
    const atMidnight = sale('inv-mid', '2026-11-17T00:00:00.000Z');
    expect(dayOf(beforeMidnight.createdAt)).toBe('2026-11-16');
    expect(dayOf(atMidnight.createdAt)).toBe('2026-11-17');
    // The boundary is the day close's own key, not a second convention computed here.
    expect(dayOf(beforeMidnight.createdAt)).toBe(dayKey(beforeMidnight.createdAt));
    expect(sequenceDay([beforeMidnight, atMidnight], '2026-11-17').total).toBe(1);
    expect(sequenceDay([beforeMidnight, atMidnight], '2026-11-16').total).toBe(1);
  });
});

describe('the number is derived, never read back', () => {
  it('does not move when the rows are re-sorted by amount', () => {
    const book = [
      { id: 'inv-a', createdAt: `${DAY}T08:00:00.000Z`, amountAtoms: 900n },
      { id: 'inv-b', createdAt: `${DAY}T09:00:00.000Z`, amountAtoms: 100n },
      { id: 'inv-c', createdAt: `${DAY}T10:00:00.000Z`, amountAtoms: 500n },
    ];
    const ordinals = (rows: readonly { id: string; ordinal: number | null }[]) =>
      Object.fromEntries(rows.map((row) => [row.id, row.ordinal]));

    const chronological = sequenceDay(book, DAY);
    const byAmount = [...book].sort((a, b) => Number(b.amountAtoms - a.amountAtoms));
    expect(ordinals(sequenceDay(byAmount, DAY).rows)).toEqual(ordinals(chronological.rows));
    expect(ordinals(chronological.rows)).toEqual({ 'inv-a': 1, 'inv-b': 2, 'inv-c': 3 });
  });

  it('numbers a legacy record with no stored sequence from its timestamp alone', () => {
    const legacy = [
      { id: 'old-1', createdAt: '2026-11-15T08:00:00.000Z' },
      { id: 'old-2', createdAt: '2026-11-15T09:00:00.000Z' },
    ];
    expect(sequenceDay(legacy, '2026-11-15').rows.map((row) => row.ordinal)).toEqual([1, 2]);
    // A stray sequence already on a record is not trusted over the day's own order.
    const withStray = [
      ...legacy,
      { id: 'old-3', createdAt: '2026-11-15T10:00:00.000Z', sequence: 99 },
    ];
    expect(sequenceDay(withStray, '2026-11-15').rows.map((row) => row.ordinal)).toEqual([1, 2, 3]);
  });
});

describe('sales that have not settled yet', () => {
  it('still numbers manual and awaiting sales — they happened at the counter', () => {
    const rows = [
      {
        id: 'awaiting',
        createdAt: `${DAY}T08:01:00.000Z`,
        status: 'awaiting' as const,
        manual: false,
      },
      {
        id: 'manual',
        createdAt: `${DAY}T08:02:00.000Z`,
        status: 'complete' as const,
        manual: true,
      },
      {
        id: 'cancelled',
        createdAt: `${DAY}T08:03:00.000Z`,
        status: 'cancelled' as const,
        manual: false,
      },
    ];
    const seq = sequenceDay(rows, DAY);
    expect(seq.total).toBe(3);
    expect(seq.rows.map((row) => row.id)).toEqual(['awaiting', 'manual', 'cancelled']);
    expect(seq.rows.map((row) => row.ordinal)).toEqual([1, 2, 3]);
    expect(seq.rows[1]?.manual).toBe(true);
  });
});

describe('records that cannot be told apart', () => {
  it('withholds the ordinal of two identical records instead of guessing which is first', () => {
    const instant = `${DAY}T11:00:00.000Z`;
    const seq = sequenceDay(
      [sale('dup', instant), sale('dup', instant), sale('inv-x', `${DAY}T12:00:00.000Z`)],
      DAY,
    );
    expect(seq.total).toBe(3);
    expect(seq.numbered).toBe(1);
    expect(seq.rows.map((row) => row.ordinal)).toEqual([null, null, 3]);
  });
});

describe('the whole book', () => {
  it('groups by day, oldest first, and leaves undated records unnumbered at the end', () => {
    const book = [
      sale('d2-a', '2026-11-17T09:00:00.000Z'),
      sale('d1-a', '2026-11-16T09:00:00.000Z'),
      sale('d1-b', '2026-11-16T10:00:00.000Z'),
      { id: 'broken', createdAt: 'not-a-timestamp' },
    ];
    const days = daySequences(book);
    expect(days.map((day) => day.day)).toEqual(['2026-11-16', '2026-11-17', UNDATED]);
    expect(days[0]?.rows.map((row) => row.ordinal)).toEqual([1, 2]);
    expect(days[1]?.rows.map((row) => row.ordinal)).toEqual([1]);
    expect(days[2]?.rows.map((row) => row.ordinal)).toEqual([null]);
    expect(days[2]?.numbered).toBe(0);
  });
});
