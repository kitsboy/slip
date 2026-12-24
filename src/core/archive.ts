/**
 * Older-day archive and trim.
 *
 * A busy shop's browser storage should not have to hold every sale since opening day. Old days can
 * be packed into one encrypted `.sliparchive` file (the UI encrypts this state with createBackup),
 * previewed, and then trimmed from the live books. Restoring merges them back without touching
 * today's data. No server, no keys, no deletion without a saved copy first.
 */

import type { Ledger } from './ledger';
import { emptyLedger, fromWire, toWire, type WireLedger } from './ledger';

export interface SlipArchiveState {
  readonly kind: 'slip-archive-v1';
  readonly cutoff: string;
  readonly exportedAt: string;
  readonly ledger: WireLedger;
}

export interface ArchiveSummary {
  readonly invoices: number;
  readonly refunds: number;
  readonly closures: number;
  readonly atoms: bigint;
}

export interface ArchiveResult {
  readonly state: SlipArchiveState;
  readonly summary: ArchiveSummary;
}

export function buildArchive(ledger: Ledger, cutoff: string): ArchiveResult {
  const old = ledger.invoices.filter((i) => i.createdAt.slice(0, 10) < cutoff);
  const ids = new Set(old.map((i) => i.id));
  const refunds = ledger.refunds.filter((r) => ids.has(r.invoiceId));
  const closures = (ledger.closures ?? []).filter((c) => c.date < cutoff);
  const slice: Ledger = {
    ...emptyLedger(),
    invoices: old,
    refunds,
    closures,
    stockApplied: ledger.stockApplied ?? [],
  };
  return {
    state: {
      kind: 'slip-archive-v1',
      cutoff,
      exportedAt: new Date().toISOString(),
      ledger: toWire(slice),
    },
    summary: {
      invoices: old.length,
      refunds: refunds.length,
      closures: closures.length,
      atoms: old
        .filter((i) => i.status === 'complete' && i.note !== 'rehearsal')
        .reduce((sum, i) => sum + i.amountAtoms, 0n),
    },
  };
}

/** Remove records older than cutoff. Items, wallets and today's records stay untouched. */
export function trimLedger(ledger: Ledger, cutoff: string): Ledger {
  const removed = new Set(
    ledger.invoices.filter((i) => i.createdAt.slice(0, 10) < cutoff).map((i) => i.id),
  );
  return {
    ...ledger,
    invoices: ledger.invoices.filter((i) => !removed.has(i.id)),
    refunds: ledger.refunds.filter((r) => !removed.has(r.invoiceId)),
    closures: (ledger.closures ?? []).filter((c) => c.date >= cutoff),
  };
}

export interface RestoreArchiveResult {
  readonly ledger: Ledger;
  readonly addedInvoices: number;
  readonly addedRefunds: number;
}

export function restoreArchive(ledger: Ledger, raw: unknown): RestoreArchiveResult {
  if (!raw || typeof raw !== 'object') throw new Error('that is not a slip archive');
  const state = raw as Partial<SlipArchiveState>;
  if (state.kind !== 'slip-archive-v1' || !state.ledger || typeof state.ledger !== 'object') {
    throw new Error('that is not a slip archive');
  }
  const wire = state.ledger as WireLedger;
  if (wire.version !== 1) throw new Error('this archive was made by a newer version of slip');
  const archive = fromWire(wire);
  const invoiceIds = new Set(ledger.invoices.map((i) => i.id));
  const refundIds = new Set(ledger.refunds.map((r) => r.id));
  const closureKey = new Set((ledger.closures ?? []).map((c) => `${c.date}|${c.at}`));
  const invoices = archive.invoices.filter((i) => !invoiceIds.has(i.id));
  const refunds = archive.refunds.filter((r) => !refundIds.has(r.id));
  const closures = (archive.closures ?? []).filter((c) => !closureKey.has(`${c.date}|${c.at}`));
  return {
    ledger: {
      ...ledger,
      invoices: [...ledger.invoices, ...invoices],
      refunds: [...ledger.refunds, ...refunds],
      closures: [...(ledger.closures ?? []), ...closures],
    },
    addedInvoices: invoices.length,
    addedRefunds: refunds.length,
  };
}
