/**
 * Small local reports: what sold, when the counter was busy, and an item-level CSV.
 * Everything here reads the ledger already on this device; nothing is sent anywhere.
 */

import type { Invoice } from './orders';
import type { Refund } from './refunds';
import type { DayFloat } from './float';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export interface ItemTally {
  readonly name: string;
  readonly quantity: number;
  readonly sales: number;
  readonly atoms: bigint;
}

export interface HourTally {
  readonly hour: number;
  readonly sales: number;
  readonly atoms: bigint;
}

export interface DayTally {
  readonly day: number;
  readonly label: string;
  readonly sales: number;
  readonly atoms: bigint;
}

function completed(invoices: readonly Invoice[]): Invoice[] {
  return invoices.filter((i) => i.status === 'complete' && i.note !== 'rehearsal');
}

function lineWeight(invoice: Invoice, lineIndex: number): bigint {
  const line = invoice.lines[lineIndex];
  if (!line) return 0n;
  const qty = BigInt(line.quantity);
  const rate = invoice.rateMinorPerCoin ?? 0n;
  const base =
    line.unitMinor > 0n
      ? line.unitMinor
      : rate > 0n && line.unitAtoms > 0n
        ? (line.unitAtoms * rate) / 100_000_000n
        : line.unitAtoms;
  return base * qty;
}

export function bestSellers(invoices: readonly Invoice[]): ItemTally[] {
  const map = new Map<string, { name: string; quantity: number; sales: number; weight: bigint }>();
  for (const invoice of completed(invoices)) {
    if (invoice.lines.length === 0) continue;
    const weights = invoice.lines.map((_, index) => lineWeight(invoice, index));
    const total = weights.reduce((a, b) => a + b, 0n);
    for (let i = 0; i < invoice.lines.length; i += 1) {
      const line = invoice.lines[i]!;
      const name =
        line.name + (line.options && line.options.length > 0 ? ` (${line.options.join(', ')})` : '');
      const entry = map.get(name) ?? { name, quantity: 0, sales: 0, weight: 0n };
      entry.quantity += line.quantity;
      entry.sales += 1;
      entry.weight +=
        total > 0n ? (invoice.amountAtoms * weights[i]!) / total : 0n;
      map.set(name, entry);
    }
  }
  return [...map.values()]
    .map((e) => ({ name: e.name, quantity: e.quantity, sales: e.sales, atoms: e.weight }))
    .sort((a, b) => b.quantity - a.quantity || (b.atoms > a.atoms ? 1 : -1))
    .slice(0, 12);
}

export function busyHours(invoices: readonly Invoice[]): HourTally[] {
  const buckets = new Map<number, { sales: number; atoms: bigint }>();
  for (const invoice of completed(invoices)) {
    const hour = new Date(invoice.createdAt).getUTCHours();
    const cur = buckets.get(hour) ?? { sales: 0, atoms: 0n };
    cur.sales += 1;
    cur.atoms += invoice.amountAtoms;
    buckets.set(hour, cur);
  }
  return [...buckets.entries()]
    .map(([hour, v]) => ({ hour, sales: v.sales, atoms: v.atoms }))
    .sort((a, b) => b.sales - a.sales || a.hour - b.hour);
}

export function busyDays(invoices: readonly Invoice[]): DayTally[] {
  const buckets = new Map<number, { sales: number; atoms: bigint }>();
  for (const invoice of completed(invoices)) {
    const day = new Date(invoice.createdAt).getUTCDay();
    const cur = buckets.get(day) ?? { sales: 0, atoms: 0n };
    cur.sales += 1;
    cur.atoms += invoice.amountAtoms;
    buckets.set(day, cur);
  }
  return [...buckets.entries()]
    .map(([day, v]) => ({ day, label: DAY_NAMES[day]!, sales: v.sales, atoms: v.atoms }))
    .sort((a, b) => b.sales - a.sales || a.day - b.day);
}

function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** One row per sold line, with the chosen options and note, for a spreadsheet. */
export function itemsCsv(invoices: readonly Invoice[]): string {
  const rows = ['receipt,date,item,options,note,quantity,unit_minor,unit_atoms,currency'];
  for (const invoice of completed(invoices)) {
    for (const line of invoice.lines) {
      rows.push(
        [
          invoice.receiptNumber ?? invoice.id,
          invoice.createdAt,
          line.name,
          (line.options ?? []).join('; '),
          line.note ?? '',
          String(line.quantity),
          line.unitMinor.toString(),
          line.unitAtoms.toString(),
          line.unitMinor > 0n ? invoice.currency : 'SATS',
        ]
          .map(cell)
          .join(','),
      );
    }
  }
  return rows.join('\n');
}

export interface XReportInput {
  readonly date: string;
  readonly grossAtoms: bigint;
  readonly refundedAtoms: bigint;
  readonly netAtoms: bigint;
  readonly sales: number;
  readonly openPayments: number;
  readonly float: DayFloat;
  readonly currency: string;
  readonly fmtAtom: (atoms: bigint) => string;
  readonly fmtMoney: (minor: number) => string;
}

/** Plain lines for a mid-shift X report. Reading it never closes the day. */
export function xReportLines(input: XReportInput): string[] {
  const f = input.float;
  const lines: string[] = [];
  lines.push(`Mid-shift report — ${input.date} UTC`);
  lines.push(`${input.sales} sale${input.sales === 1 ? '' : 's'}`);
  lines.push(`Takings: ${input.fmtAtom(input.grossAtoms)}`);
  lines.push(`Refunds: ${input.fmtAtom(input.refundedAtoms)}`);
  lines.push(`Net: ${input.fmtAtom(input.netAtoms)}`);
  lines.push(`Open payments: ${input.openPayments}`);
  if (f.openingMinor !== undefined) lines.push(`Opening float: ${input.fmtMoney(f.openingMinor)}`);
  if (f.expectedMinor !== undefined)
    lines.push(`Expected cash: ${input.fmtMoney(f.expectedMinor)}`);
  if (f.countedMinor !== undefined) lines.push(`Counted cash: ${input.fmtMoney(f.countedMinor)}`);
  for (const m of f.movements ?? []) {
    lines.push(
      `${m.kind === 'pay-in' ? 'Pay-in' : 'Pay-out'} ${input.fmtMoney(m.amountMinor)}${
        m.reason ? ` — ${m.reason}` : ''
      }`,
    );
  }
  lines.push('The day is still open. Nothing has been closed or changed.');
  return lines;
}

/** Refund totals per reason for a date range (amount in atoms). */
export function refundsByReason(refunds: readonly Refund[]): { reason: string; atoms: bigint }[] {
  const map = new Map<string, bigint>();
  for (const r of refunds) {
    const key = r.reason.trim() || 'no reason given';
    map.set(key, (map.get(key) ?? 0n) + r.atoms);
  }
  return [...map.entries()]
    .map(([reason, atoms]) => ({ reason, atoms }))
    .sort((a, b) => (b.atoms > a.atoms ? 1 : b.atoms < a.atoms ? -1 : 0));
}
