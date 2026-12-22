/**
 * Two phones, one day.
 *
 * slip cannot share books between devices: there is no server, and the books live in this browser's
 * storage. What two counters *can* do without a server is hand the day over — the second phone adopts
 * the first phone's sales for that day, so the numbering, the totals and the close agree. This is a
 * handoff, not a sync: one direction, carried by a human, and a sale the two phones describe
 * differently is reported rather than merged. The alternative — a quiet "merge folders" — would break
 * the one promise a day close makes: that the number on the sheet is the number in the books.
 *
 * The bundle is the ledger's own wire format, one day of it, so a handoff goes through exactly the
 * same parsing as a backup. There is no second format to drift.
 */
import { fromWire, toWire } from './ledger';
import type { Ledger, WireLedger } from './ledger';
import { dayKey } from './day-close';
import type { Invoice } from './orders';

export const HANDOFF_VERSION = 1;

export interface DayBundle {
  v: typeof HANDOFF_VERSION;
  /** Which device wrote it, so the second phone can say where the day came from. */
  device: string;
  /** The shop day, in the convention the day close uses. */
  day: string;
  exportedAt: string;
  /** One day of the ledger, in the ledger's own wire format. */
  wire: WireLedger;
}

export interface AdoptResult {
  /** Local books plus the sales only the bundle had. Local wins on an id both sides know. */
  ledger: Ledger;
  /** How many sales this phone had never seen. */
  added: number;
  /** Ids both phones know and agree on. */
  agreed: number;
  /** Ids both phones know but describe differently — listed, never merged, never guessed. */
  conflicts: string[];
  /** Sales in the bundle stamped on another day: refused, because a day close is a day. */
  foreignDays: number;
}

const dayInvoices = (ledger: Ledger, day: string): Invoice[] =>
  ledger.invoices.filter((i) => dayKey(i.createdAt) === day);

export function exportDay(ledger: Ledger, day: string, device: string, now = new Date()): DayBundle {
  return {
    v: HANDOFF_VERSION,
    device: device.trim() || 'a device',
    day,
    exportedAt: now.toISOString(),
    // Only this day travels. A bundle carrying the whole ledger would invite the second phone to
    // adopt months of history it never watched.
    wire: toWire({ ...ledger, invoices: dayInvoices(ledger, day) }),
  };
}

export function readDayBundle(text: string): DayBundle {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('that file is not a slip day handoff');
  }
  const b = parsed as Partial<DayBundle>;
  if (!b || b.v !== HANDOFF_VERSION) throw new Error('that handoff was written by a different version of slip');
  if (typeof b.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.day)) throw new Error('that handoff does not name a day');
  if (!b.wire || typeof b.wire !== 'object') throw new Error('that handoff carries no sales');
  // Parsing is the validation: a bundle whose amounts do not parse is corrupt, and the merchant must
  // hear that before one row reaches the books.
  fromWire(b.wire);
  return {
    v: HANDOFF_VERSION,
    device: typeof b.device === 'string' && b.device.trim() ? b.device.trim() : 'another device',
    day: b.day,
    exportedAt: typeof b.exportedAt === 'string' ? b.exportedAt : '',
    wire: b.wire,
  };
}

/** A sale as one stable string, for comparing two copies without caring which field differs. */
function head(i: Invoice): string {
  return [
    i.id,
    i.amountAtoms.toString(),
    i.receivedAtoms === null || i.receivedAtoms === undefined ? '' : i.receivedAtoms.toString(),
    i.status,
    i.manual ? 'manual' : 'observed',
    i.confirmedAt ?? '',
    i.receiptNumber ?? '',
  ].join('\u0000');
}

export function adoptDay(local: Ledger, bundle: DayBundle): AdoptResult {
  const incoming = fromWire(bundle.wire);
  const byId = new Map(local.invoices.map((i) => [i.id, i] as const));

  const invoices = [...local.invoices];
  const conflicts: string[] = [];
  let added = 0;
  let agreed = 0;
  let foreignDays = 0;

  for (const sale of incoming.invoices) {
    if (dayKey(sale.createdAt) !== bundle.day) {
      foreignDays += 1;
      continue;
    }
    const mine = byId.get(sale.id);
    if (!mine) {
      invoices.push(sale);
      byId.set(sale.id, sale);
      added += 1;
      continue;
    }
    if (head(mine) === head(sale)) agreed += 1;
    else conflicts.push(sale.id);
  }

  // The day's other furniture (a closure, a refusal) is not merged: a closure on one phone says that
  // phone closed the day, and adopting it would let one device sign for another.
  return { ledger: { ...local, invoices }, added, agreed, conflicts, foreignDays };
}

/**
 * Merge the day files of several tills at close: every file is the same day-bundle a handoff
 * already uses, and adopting them in order is the merge. Tills that took sales independently
 * have different ids, so they add up; a sale two tills both wrote is compared and either
 * agrees or is listed as a conflict. Nothing is guessed and no closure is adopted.
 */
export interface MergeResult extends AdoptResult {
  /** Which devices the files said they came from, in order. */
  readonly devices: string[];
}

export function mergeDayBundles(local: Ledger, bundles: readonly DayBundle[]): MergeResult {
  let ledger = local;
  let added = 0;
  let agreed = 0;
  let foreignDays = 0;
  const conflicts = new Set<string>();
  const devices: string[] = [];
  for (const bundle of bundles) {
    const result = adoptDay(ledger, bundle);
    ledger = result.ledger;
    added += result.added;
    agreed += result.agreed;
    foreignDays += result.foreignDays;
    for (const id of result.conflicts) conflicts.add(id);
    if (!devices.includes(bundle.device)) devices.push(bundle.device);
  }
  return { ledger, added, agreed, conflicts: [...conflicts], foreignDays, devices };
}

/** One line for a merge of several files, naming each till once. */
export function describeMerge(result: MergeResult): string {
  const parts: string[] = [];
  if (result.added > 0) parts.push(`${result.added} sale${result.added === 1 ? '' : 's'} added from ${result.devices.join(', ')}`);
  if (result.agreed > 0) parts.push(`${result.agreed} already here and identical`);
  if (result.conflicts.length > 0) parts.push(`${result.conflicts.length} differ between tills and were left alone — check them by hand`);
  if (result.foreignDays > 0) parts.push(`${result.foreignDays} belong to another day and were skipped`);
  if (parts.length === 0) return 'nothing to merge from those files';
  return `${parts.join(' · ')}.`;
}

/** One line a merchant can read, before or after adopting. */
export function describeAdopt(result: AdoptResult, device: string): string {
  const parts: string[] = [];
  if (result.added > 0) parts.push(`${result.added} sale${result.added === 1 ? '' : 's'} added from ${device}`);
  if (result.agreed > 0) parts.push(`${result.agreed} already here and identical`);
  if (result.conflicts.length > 0) parts.push(`${result.conflicts.length} differ between the two phones and were left alone`);
  if (result.foreignDays > 0) parts.push(`${result.foreignDays} belong to another day and were skipped`);
  if (parts.length === 0) return `nothing to adopt from ${device}`;
  return `${parts.join(' · ')}.`;
}
