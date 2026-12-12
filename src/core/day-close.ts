import type { Ledger } from './ledger';
export interface DayClosure {
  date: string;
  at: string;
  fingerprint: string;
}

/**
 * The shop's day key for a stored timestamp: the calendar date the sale was written with.
 *
 * Everything day-scoped — the close, the fingerprint, the sale sequence — goes through this one
 * function. Two readings of "which day is this?" would let a sale sit in one day's totals and
 * another day's numbering, which is the kind of quiet disagreement a merchant only finds at audit.
 */
export function dayKey(at: string): string {
  return at.slice(0, 10);
}

export function dayFingerprint(l: Ledger, date: string): string {
  const invoices = l.invoices
    .filter((i) => dayKey(i.createdAt) === date)
    .sort((a, b) => a.id.localeCompare(b.id));
  const ids = new Set(invoices.map((i) => i.id));
  return JSON.stringify(
    [
      invoices,
      l.refunds.filter((r) => ids.has(r.invoiceId)).sort((a, b) => a.id.localeCompare(b.id)),
    ],
    (_k, v) => (typeof v === 'bigint' ? v.toString() : v),
  );
}
export function unresolved(l: Ledger, date: string) {
  return l.invoices.filter(
    (i) => dayKey(i.createdAt) === date && i.status !== 'complete' && i.status !== 'cancelled',
  );
}
export function unclosedDays(l: Ledger, today: string): string[] {
  return [...new Set(l.invoices.map((i) => dayKey(i.createdAt)))]
    .filter(
      (d) =>
        d < today &&
        !l.closures?.some((c) => c.date === d && c.fingerprint === dayFingerprint(l, d)),
    )
    .sort()
    .reverse();
}
export function closeDay(
  l: Ledger,
  date: string,
  e: { fingerprint: string; report: boolean; backup: boolean; reviewed: boolean },
): void {
  if (
    unresolved(l, date).length ||
    !e.report ||
    !e.backup ||
    !e.reviewed ||
    e.fingerprint !== dayFingerprint(l, date)
  )
    throw new Error(
      'Day not closed: resolve payments, review totals, export the current report and confirm a current backup first.',
    );
  l.closures = [
    ...(l.closures ?? []).filter((c) => c.date !== date),
    { date, at: new Date().toISOString(), fingerprint: e.fingerprint },
  ];
}
