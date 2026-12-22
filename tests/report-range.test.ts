import { describe, expect, it } from 'vitest';
import { dayClose, type RefundLike } from '../src/core/history';
import type { Invoice } from '../src/core/orders';
import { rangeClose, rangeCsv, rollUpMonths, summaryCsv } from '../src/core/report-range';

/**
 * A range close is only useful if it agrees with the day close, sale for sale.
 *
 * These tests pin the parts a merchant would notice at audit: the same day's figures must be
 * identical, a quiet day must be printed rather than skipped, midnight must fall on one side only,
 * two coins must never become one number, and the CSV must have the columns its header claims.
 */

const D1 = '2026-11-10';
const D2 = '2026-11-11';
const D3 = '2026-11-12';

const invoice = (over: Partial<Invoice> = {}): Invoice => ({
  id: 'inv_a',
  walletId: 'w-btc',
  walletLabel: 'Front counter',
  address: 'bc1qtest',
  index: 0,
  amountAtoms: 10_000n,
  amountMinor: 600n,
  currency: 'USD',
  rateMinorPerCoin: 6_000_000n,
  rateAt: `${D1}T09:00:00.000`,
  lines: [],
  createdAt: `${D1}T09:00:00.000`,
  expiresAt: `${D1}T09:15:00.000`,
  status: 'complete',
  seenAt: null,
  confirmedAt: `${D1}T09:01:00.000`,
  manual: false,
  note: '',
  ...over,
});

const coins = (walletId: string) => (walletId === 'w-ltc' ? ('ltc' as const) : ('btc' as const));

/** The smallest CSV reader the test needs: quoted cells, doubled quotes, commas inside quotes. */
function cells(line: string): string[] {
  const out: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]!;
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      out.push(cell);
      cell = '';
    } else cell += ch;
  }
  out.push(cell);
  return out;
}

describe('a one-day range is the day close, unchanged', () => {
  const refunds: RefundLike[] = [
    { invoiceId: 'inv_a', atoms: 2_000n, at: `${D1}T12:00:00.000`, reason: 'change' },
  ];
  const invoices = [
    invoice({ id: 'inv_a' }),
    invoice({
      id: 'inv_b',
      walletId: 'w-ltc',
      amountAtoms: 400_000n,
      createdAt: `${D1}T11:00:00.000`,
    }),
  ];

  const close = dayClose(invoices, refunds, D1, coins);
  const range = rangeClose(invoices, refunds, D1, D1, coins);

  it('carries exactly one day, named by the range', () => {
    expect(range.from).toBe(D1);
    expect(range.to).toBe(D1);
    expect(range.days).toHaveLength(1);
    expect(range.days[0]!.day).toBe(D1);
  });

  it('matches the single-day rows, count and per-coin totals', () => {
    expect(range.days[0]!.rows).toEqual(close.rows);
    expect(range.days[0]!.count).toBe(close.count);
    expect(range.days[0]!.byCoin).toEqual(close.byCoin);
    expect(range.byCoin.btc).toEqual(close.byCoin.btc);
    expect(range.byCoin.ltc).toEqual(close.byCoin.ltc);
    expect(range.coins).toEqual(close.coins);
  });

  it('has no silent days when the day sold something', () => {
    expect(range.silentDays).toEqual([]);
  });
});

describe('a range prints the days that took nothing', () => {
  const invoices = [
    invoice({ id: 'inv_1', amountAtoms: 1_000n, createdAt: `${D1}T10:00:00.000` }),
    invoice({ id: 'inv_2', amountAtoms: 2_000n, createdAt: `${D1}T11:00:00.000` }),
    invoice({ id: 'inv_3', amountAtoms: 500n, createdAt: `${D3}T10:00:00.000` }),
  ];
  const range = rangeClose(invoices, [], D1, D3);

  it('names every day in order, including the gap', () => {
    expect(range.days.map((day) => day.day)).toEqual([D1, D2, D3]);
    expect(range.silentDays).toEqual([D2]);
  });

  it('gives the gap day zero rows and zero totals, not a missing entry', () => {
    expect(range.days[1]!.count).toBe(0);
    expect(range.days[1]!.rows).toEqual([]);
    expect(range.days[1]!.byCoin.btc.netAtoms).toBe(0n);
    expect(range.days[1]!.silent).toBe(true);
  });

  it('puts each sale in exactly one day', () => {
    const ids = range.days.flatMap((day) => day.rows.map((row) => row.id));
    expect(range.count).toBe(3);
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(3);
  });

  it('the day totals add up to the grand total', () => {
    const perDay = range.days.reduce((sum, day) => sum + day.byCoin.btc.netAtoms, 0n);
    expect(perDay).toBe(3_500n);
    expect(range.byCoin.btc.netAtoms).toBe(3_500n);
  });
});

describe('both ends of the range are inclusive, and midnight belongs to one day', () => {
  const invoices = [
    invoice({ id: 'at_start', amountAtoms: 1_000n, createdAt: `${D1}T00:00:00.000` }),
    invoice({ id: 'at_end', amountAtoms: 2_000n, createdAt: `${D1}T23:59:59.999` }),
    invoice({ id: 'next_day', amountAtoms: 3_000n, createdAt: `${D2}T00:00:00.000` }),
  ];

  it('keeps the first and last millisecond of the day', () => {
    const range = rangeClose(invoices, [], D1, D1);
    expect(range.count).toBe(2);
    expect(range.days[0]!.rows.map((row) => row.id)).toEqual(['at_end', 'at_start']);
  });

  it('does not leak the next day into the previous one', () => {
    const range = rangeClose(invoices, [], D1, D2);
    expect(range.days[0]!.count).toBe(2);
    expect(range.days[1]!.count).toBe(1);
    expect(range.count).toBe(3);
  });

  it('refuses a range that runs backwards, and says which day is wrong', () => {
    expect(() => rangeClose(invoices, [], D2, D1)).toThrow(
      /fromDay 2026-11-11 is after toDay 2026-11-10/,
    );
  });

  it('refuses a day that is not on the calendar', () => {
    expect(() => rangeClose(invoices, [], '2026-02-31', D1)).toThrow(/real calendar day/);
  });
});

describe('coins stay apart across a range', () => {
  const invoices = [
    invoice({ id: 'inv_btc', amountAtoms: 25_000n, createdAt: `${D1}T10:00:00.000` }),
    invoice({
      id: 'inv_ltc',
      walletId: 'w-ltc',
      amountAtoms: 400_000n,
      createdAt: `${D1}T11:00:00.000`,
    }),
  ];
  const range = rangeClose(invoices, [], D1, D1, coins);

  it('keeps a per-day total for each chain', () => {
    expect(range.days[0]!.byCoin.btc.grossAtoms).toBe(25_000n);
    expect(range.days[0]!.byCoin.ltc.grossAtoms).toBe(400_000n);
    expect(range.days[0]!.byCoin.btc.count).toBe(1);
    expect(range.days[0]!.byCoin.ltc.count).toBe(1);
  });

  it('keeps a grand total for each chain and never blends them', () => {
    expect(range.byCoin.btc.netAtoms).toBe(25_000n);
    expect(range.byCoin.ltc.netAtoms).toBe(400_000n);
    expect(range.coins).toEqual(['btc', 'ltc']);
    expect(range.days[0]!.rows.map((row) => row.coin).sort()).toEqual(['btc', 'ltc']);
  });
});

describe('a refund reduces the day it belongs to, and no other', () => {
  const invoices = [
    invoice({ id: 'inv_mon', amountAtoms: 10_000n, createdAt: `${D1}T09:00:00.000` }),
    invoice({ id: 'inv_tue', amountAtoms: 5_000n, createdAt: `${D2}T09:00:00.000` }),
  ];
  // The refund is recorded on Tuesday, but it is a refund of Monday's sale.
  const refunds: RefundLike[] = [
    { invoiceId: 'inv_mon', atoms: 2_500n, at: `${D2}T10:00:00.000`, reason: 'returned' },
  ];
  const range = rangeClose(invoices, refunds, D1, D2);

  it('takes the refund off its own day only', () => {
    expect(range.days[0]!.byCoin.btc.netAtoms).toBe(7_500n);
    expect(range.days[1]!.byCoin.btc.netAtoms).toBe(5_000n);
  });

  it('reports refunded and net at range level without pretending the refund vanished', () => {
    expect(range.byCoin.btc.refundedAtoms).toBe(2_500n);
    expect(range.byCoin.btc.netAtoms).toBe(12_500n);
    expect(range.days[0]!.byCoin.btc.refundedAtoms).toBe(2_500n);
  });
});

describe('an empty range is a sheet of quiet days, not an error', () => {
  const range = rangeClose([], [], D1, D3);

  it('still lists every day and counts nothing', () => {
    expect(range.days).toHaveLength(3);
    expect(range.count).toBe(0);
    expect(range.silentDays).toEqual([D1, D2, D3]);
    expect(range.days.every((day) => day.silent)).toBe(true);
  });

  it('has zero per-coin totals and a named coin', () => {
    expect(range.byCoin.btc.netAtoms).toBe(0n);
    expect(range.byCoin.ltc.netAtoms).toBe(0n);
    expect(range.coins).toEqual(['btc']);
  });

  it('a single quiet day is still one day', () => {
    const one = rangeClose([], [], D2, D2);
    expect(one.days).toHaveLength(1);
    expect(one.days[0]!.silent).toBe(true);
  });
});

describe('a cancelled sale is visible in its day without becoming takings', () => {
  const invoices = [
    invoice({ id: 'inv_paid', amountAtoms: 10_000n, createdAt: `${D1}T10:00:00.000` }),
    invoice({
      id: 'inv_walk',
      amountAtoms: 4_000n,
      status: 'cancelled',
      createdAt: `${D2}T10:00:00.000`,
    }),
  ];
  const range = rangeClose(invoices, [], D1, D2);

  it('counts the cancellation in its own day and keeps it out of net', () => {
    expect(range.byCoin.btc.netAtoms).toBe(10_000n);
    expect(range.byCoin.btc.cancelledCount).toBe(1);
    expect(range.byCoin.btc.cancelledAtoms).toBe(4_000n);
    expect(range.days[1]!.byCoin.btc.cancelledCount).toBe(1);
    expect(range.days[0]!.byCoin.btc.cancelledCount).toBe(0);
  });

  it('a day with only a cancellation has no takings, so it is still silent', () => {
    expect(range.days[1]!.count).toBe(0);
    expect(range.days[1]!.silent).toBe(true);
  });
});

describe('the range CSV has one row per sale and a header that agrees', () => {
  const invoices = [
    invoice({
      id: 'inv_a',
      amountAtoms: 10_000n,
      note: 'two, "large" coffees',
      createdAt: `${D1}T10:00:00.000`,
    }),
    invoice({ id: 'inv_b', amountAtoms: 12_500n, createdAt: `${D1}T11:00:00.000` }),
    invoice({
      id: 'inv_c',
      walletId: 'w-ltc',
      amountAtoms: 400_000n,
      createdAt: `${D3}T10:00:00.000`,
    }),
  ];
  const report = rangeClose(invoices, [], D1, D3, coins);
  const [header, ...rows] = rangeCsv(report).split('\n');

  it('leads with the day and keeps the single-day column names', () => {
    expect(header).toBe(
      'day,invoice,date_time_utc,wallet,coin,rail,atoms,refunded_atoms,net_atoms,amount,overpaid_atoms,manual,note,receipt_number,status,day_ordinal',
    );
    expect(cells(header!)[0]).toBe('day');
  });

  it('every row has exactly as many cells as the header, even with a quoted comma', () => {
    expect(rows).toHaveLength(3);
    const width = cells(header!).length;
    expect(width).toBe(16);
    expect(rows.every((row) => cells(row).length === width)).toBe(true);
    // A 10,000 sat amount contains a comma, so the raw line has more commas than fields.
    expect(rows[1]).toContain('"10,000 sats"');
    expect(cells(rows[1]!)[12]).toBe('two, "large" coffees');
  });

  it('names the day on every row and skips the quiet day', () => {
    expect(rows.map((row) => cells(row)[0])).toEqual([D1, D1, D3]);
    expect(rows.some((row) => row.startsWith(`${D2},`))).toBe(false);
  });

  it('numbers each sale inside its own day', () => {
    const ordinals = (day: string) =>
      rows.filter((row) => row.startsWith(`${day},`)).map((row) => cells(row).at(-1));
    expect(ordinals(D1).sort()).toEqual(['1', '2']);
    expect(ordinals(D3)).toEqual(['1']);
  });

  it('an empty range emits the header alone', () => {
    const csv = rangeCsv(rangeClose([], [], D1, D3));
    expect(csv.split('\n')).toHaveLength(1);
  });
});

describe('monthly roll-up and summary CSV', () => {
  it('buckets days by month and totals exactly the same atoms as the days', () => {
    const inv11 = invoice({ id: 'nov', createdAt: '2026-11-10T10:00:00.000Z' });
    const inv12a = invoice({ id: 'dec-a', createdAt: '2026-12-01T10:00:00.000Z' });
    const inv12b = invoice({ id: 'dec-b', createdAt: '2026-12-02T10:00:00.000Z' });
    const report = rangeClose([inv11, inv12a, inv12b], [], '2026-11-10', '2026-12-02');
    const months = rollUpMonths(report);
    expect(months.map((m) => m.month)).toEqual(['2026-11', '2026-12']);
    expect(months[0]?.count).toBe(1);
    expect(months[0]?.byCoin.btc.netAtoms).toBe(novemberNet(report));
    const dec = months[1]!;
    expect(dec.count).toBe(2);
    expect(report.byCoin.btc.netAtoms).toBe(
      (months[0]?.byCoin.btc.netAtoms ?? 0n) + dec.byCoin.btc.netAtoms,
    );
  });

  it('writes one row per month per coin with the promised header', () => {
    const inv11 = invoice({ id: 'nov', createdAt: '2026-11-10T10:00:00.000Z' });
    const inv12 = invoice({ id: 'dec', createdAt: '2026-12-02T10:00:00.000Z' });
    const report = rangeClose([inv11, inv12], [], '2026-11-10', '2026-12-02');
    const lines = summaryCsv(report).split('\n');
    expect(lines[0]).toBe(
      'month,coin,sales,gross_atoms,refunded_atoms,net_atoms,human_confirmed_atoms,observed_atoms,onchain_atoms,lightning_atoms,rail_manual_atoms,other_atoms',
    );
    const rows = lines.slice(1).map((l) => l.split(','));
    expect(rows.map((r) => r[0])).toEqual(['2026-11', '2026-12']);
    expect(rows.every((r) => r[1] === 'btc')).toBe(true);
    // quiet month for ltc is omitted rather than printed as zero
    expect(rows.some((r) => r[1] === 'ltc')).toBe(false);
  });

  it('empty range summary emits the header alone', () => {
    expect(summaryCsv(rangeClose([], [], D1, D3)).split('\n')).toHaveLength(1);
  });
});

function novemberNet(report: ReturnType<typeof rangeClose>): bigint {
  return report.days.find((d) => d.day === '2026-11-10')?.byCoin.btc.netAtoms ?? 0n;
}
