/**
 * A close for more than one day: a week, a month, a market weekend.
 *
 * The single-day close answers "what did this shop take today?". A merchant asking for last week
 * needs the same figures per day plus one honest total per coin — and needs the days that took
 * nothing to be *on the sheet*, because a gap in a ledger is indistinguishable from a day the
 * report forgot. So every day in the range is present, in order, whether or not it sold anything.
 *
 * Which day a sale belongs to is not decided here. Each day is delegated to `dayClose`, which uses
 * the same `dayKey` as the day close and the sale numbering. A second rule for "which day is this?"
 * would let one sale sit in two rows of the same report.
 */

import { dayKey } from './day-close';
import { sequenceDay } from './day-sequence';
import {
  csvCell,
  dayClose,
  type CoinTotals,
  type DayClose,
  type Rail,
  type RefundLike,
  type SaleRow,
} from './history';
import { formatCoinAmount } from './money';
import type { Coin } from './network';
import type { Invoice } from './orders';

/** One day of the range, shaped like the day close a merchant already knows. */
export interface RangeDay {
  /** The shop day (`YYYY-MM-DD`). */
  readonly day: string;
  /** Completed sales, newest first, exactly as `dayClose` orders them. */
  readonly rows: readonly SaleRow[];
  readonly count: number;
  /** Totals kept apart by chain. There is deliberately no blended figure. */
  readonly byCoin: Readonly<Record<Coin, CoinTotals>>;
  /** Which chains appear in this day, Bitcoin before Litecoin. */
  readonly coins: readonly Coin[];
  /** In the range, but no completed sale was written that day. Shown, never omitted. */
  readonly silent: boolean;
}

export interface RangeClose {
  readonly from: string;
  readonly to: string;
  /** Every day in the closed range, oldest first — quiet days included. */
  readonly days: readonly RangeDay[];
  /** Completed sales across the whole range. */
  readonly count: number;
  /** Grand totals per chain. Two coins are two moneys; the caller must not add these together. */
  readonly byCoin: Readonly<Record<Coin, CoinTotals>>;
  /** Chains that appear anywhere in the range, Bitcoin before Litecoin; `['btc']` when none. */
  readonly coins: readonly Coin[];
  /** Days in the range with no completed sale, oldest first. */
  readonly silentDays: readonly string[];
}

/**
 * A range is closed in one pass, so a typo like a decade-long range cannot lock the till up while
 * it builds millions of quiet days. Ten years is far past any shop's reporting window.
 */
export const MAX_RANGE_DAYS = 3660;

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 86_400_000;

function checkDay(value: string, name: string): void {
  const at = DAY_KEY.test(value) ? Date.parse(`${value}T00:00:00.000Z`) : Number.NaN;
  // The round trip rejects 2026-02-31, which Date.parse would otherwise roll into March.
  if (Number.isNaN(at) || new Date(at).toISOString().slice(0, 10) !== value) {
    throw new Error(
      `Range close: ${name} must be a real calendar day (YYYY-MM-DD), got "${value}".`,
    );
  }
}

/** Inclusive calendar days, oldest first. UTC arithmetic only: a DST change cannot skip or repeat. */
function daysInRange(fromDay: string, toDay: string): string[] {
  checkDay(fromDay, 'fromDay');
  checkDay(toDay, 'toDay');
  const start = Date.parse(`${fromDay}T00:00:00.000Z`);
  const end = Date.parse(`${toDay}T00:00:00.000Z`);
  if (start > end) {
    throw new Error(
      `Range close: fromDay ${fromDay} is after toDay ${toDay} — give the range oldest day first.`,
    );
  }
  const span = (end - start) / MS_PER_DAY + 1;
  if (span > MAX_RANGE_DAYS) {
    throw new Error(
      `Range close: ${span} days is more than the ${MAX_RANGE_DAYS}-day limit; close a shorter range.`,
    );
  }
  return Array.from({ length: span }, (_unused, offset) =>
    new Date(start + offset * MS_PER_DAY).toISOString().slice(0, 10),
  );
}

function zeroRail(): Record<Rail, bigint> {
  return { onchain: 0n, lightning: 0n, manual: 0n, other: 0n };
}

function zeroTotals(): CoinTotals {
  return {
    count: 0,
    grossAtoms: 0n,
    refundedAtoms: 0n,
    netAtoms: 0n,
    manualAtoms: 0n,
    observedAtoms: 0n,
    cancelledAtoms: 0n,
    cancelledCount: 0,
    byRail: zeroRail(),
  };
}

function addTotals(a: CoinTotals, b: CoinTotals): CoinTotals {
  return {
    count: a.count + b.count,
    grossAtoms: a.grossAtoms + b.grossAtoms,
    refundedAtoms: a.refundedAtoms + b.refundedAtoms,
    netAtoms: a.netAtoms + b.netAtoms,
    manualAtoms: a.manualAtoms + b.manualAtoms,
    observedAtoms: a.observedAtoms + b.observedAtoms,
    cancelledAtoms: a.cancelledAtoms + b.cancelledAtoms,
    cancelledCount: a.cancelledCount + b.cancelledCount,
    byRail: {
      onchain: a.byRail.onchain + b.byRail.onchain,
      lightning: a.byRail.lightning + b.byRail.lightning,
      manual: a.byRail.manual + b.byRail.manual,
      other: a.byRail.other + b.byRail.other,
    },
  };
}

/**
 * Close every day from `fromDay` to `toDay`, inclusive.
 *
 * An empty range is not an error: a weekend away still produces a sheet that says three quiet days
 * took nothing, which is a fact worth having. A reversed range *is* an error, because the caller
 * has said something no ledger can answer.
 */
export function rangeClose(
  invoices: readonly Invoice[],
  refunds: readonly RefundLike[],
  fromDay: string,
  toDay: string,
  /** Which chain each wallet takes, passed straight to `dayClose`. */
  coinOf: (walletId: string) => Coin = () => 'btc',
): RangeClose {
  const days = daysInRange(fromDay, toDay);
  const byCoin: Record<Coin, CoinTotals> = { btc: zeroTotals(), ltc: zeroTotals() };
  const rowsByDay: RangeDay[] = [];
  let count = 0;

  for (const day of days) {
    const close: DayClose = dayClose(invoices, refunds, day, coinOf);
    byCoin.btc = addTotals(byCoin.btc, close.byCoin.btc);
    byCoin.ltc = addTotals(byCoin.ltc, close.byCoin.ltc);
    count += close.count;
    rowsByDay.push({
      day,
      rows: close.rows,
      count: close.count,
      byCoin: close.byCoin,
      coins: close.coins,
      silent: close.count === 0,
    });
  }

  const coins = (['btc', 'ltc'] as const).filter(
    (coin) =>
      byCoin[coin].count > 0 || byCoin[coin].cancelledCount > 0 || byCoin[coin].refundedAtoms > 0n,
  );

  return {
    from: fromDay,
    to: toDay,
    days: rowsByDay,
    count,
    byCoin: { btc: byCoin.btc, ltc: byCoin.ltc },
    coins: coins.length ? coins : ['btc'],
    silentDays: rowsByDay.filter((day) => day.silent).map((day) => day.day),
  };
}

/**
 * One row per sale, with `day` first so a spreadsheet can pivot a range without guessing.
 *
 * `salesCsv` is not called here: it has no day-first layout, and it carries a `day` column of its
 * own further along. Wrapping it would either repeat the day or require parsing its CSV back into
 * fields. Its *columns* are kept — the same names, the same cell escaping and the same formatted
 * coin amount — and `day_ordinal` is derived with `sequenceDay`, the same numbering the single-day
 * export uses.
 */
export interface MonthSummary {
  /** `YYYY-MM` */
  readonly month: string;
  readonly count: number;
  readonly byCoin: Readonly<Record<Coin, CoinTotals>>;
  readonly coins: readonly Coin[];
}

/**
 * Rolls a range close up by calendar month. Same totals as the days they came from — this is
 * another view of the same arithmetic, not a second calculation — so a month row and the sum of
 * its day rows cannot disagree. Months are present in order and quiet ones stay in (as they do
 * in `days`), because a gap on an accountant's sheet reads as a missing month.
 */
export function rollUpMonths(report: RangeClose): MonthSummary[] {
  const order: string[] = [];
  const months = new Map<string, { count: number; byCoin: Record<Coin, CoinTotals> }>();
  for (const day of report.days) {
    const month = day.day.slice(0, 7);
    let bucket = months.get(month);
    if (!bucket) {
      bucket = { count: 0, byCoin: { btc: zeroTotals(), ltc: zeroTotals() } };
      months.set(month, bucket);
      order.push(month);
    }
    bucket.count += day.count;
    bucket.byCoin.btc = addTotals(bucket.byCoin.btc, day.byCoin.btc);
    bucket.byCoin.ltc = addTotals(bucket.byCoin.ltc, day.byCoin.ltc);
  }
  return order.map((month) => {
    const bucket = months.get(month)!;
    const coins = (['btc', 'ltc'] as const).filter(
      (coin) =>
        bucket.byCoin[coin].count > 0 ||
        bucket.byCoin[coin].cancelledCount > 0 ||
        bucket.byCoin[coin].refundedAtoms > 0n,
    );
    return {
      month,
      count: bucket.count,
      byCoin: bucket.byCoin,
      coins: coins.length ? coins : (['btc'] as const),
    };
  });
}

const SUMMARY_COLUMNS = [
  'month',
  'coin',
  'sales',
  'gross_atoms',
  'refunded_atoms',
  'net_atoms',
  'human_confirmed_atoms',
  'observed_atoms',
  'onchain_atoms',
  'lightning_atoms',
  'rail_manual_atoms',
  'other_atoms',
] as const;

/**
 * The one-row-per-month-per-coin summary an accountant or bookkeeper reads first. Every figure
 * is atoms (exact) and the two coins are always separate rows — nothing here adds BTC to LTC.
 */
export function summaryCsv(report: RangeClose): string {
  const lines = [SUMMARY_COLUMNS.join(',')];
  for (const month of rollUpMonths(report)) {
    for (const coin of ['btc', 'ltc'] as const) {
      const t = month.byCoin[coin];
      if (t.count === 0 && t.cancelledCount === 0 && t.refundedAtoms === 0n) continue;
      lines.push(
        [
          month.month,
          coin,
          String(t.count),
          t.grossAtoms.toString(),
          t.refundedAtoms.toString(),
          t.netAtoms.toString(),
          t.manualAtoms.toString(),
          t.observedAtoms.toString(),
          t.byRail.onchain.toString(),
          t.byRail.lightning.toString(),
          t.byRail.manual.toString(),
          t.byRail.other.toString(),
        ]
          .map(csvCell)
          .join(','),
      );
    }
  }
  return lines.join('\n');
}

const RANGE_COLUMNS = [
  'day',
  'invoice',
  'date_time_utc',
  'wallet',
  'coin',
  'rail',
  'atoms',
  'refunded_atoms',
  'net_atoms',
  'amount',
  'overpaid_atoms',
  'manual',
  'note',
  'receipt_number',
  'status',
  'day_ordinal',
] as const;

export function rangeCsv(report: RangeClose): string {
  const lines = [RANGE_COLUMNS.join(',')];
  for (const day of report.days) {
    const ordinals = new Map<string, number | null>();
    for (const row of sequenceDay(
      day.rows.map((r) => ({ id: r.id, createdAt: r.at })),
      day.day,
    ).rows) {
      ordinals.set(row.id, row.ordinal);
    }
    for (const row of day.rows) {
      const ordinal = ordinals.get(row.id) ?? null;
      lines.push(
        [
          dayKey(row.at),
          row.id,
          row.at,
          row.walletLabel,
          row.coin,
          row.rail,
          row.atoms.toString(),
          row.refundedAtoms.toString(),
          row.netAtoms.toString(),
          formatCoinAmount(row.netAtoms, row.coin),
          row.overpaidAtoms.toString(),
          row.manual ? 'yes' : 'no',
          row.note,
          row.receiptNumber ?? row.id,
          row.status ?? 'complete',
          ordinal === null ? '' : String(ordinal),
        ]
          .map(csvCell)
          .join(','),
      );
    }
  }
  return lines.join('\n');
}
