import { describe, expect, it } from 'vitest';
import type { Invoice } from '../src/core/orders';
import type { CatalogItem } from '../src/core/catalog';
import type { Refund } from '../src/core/refunds';
import { diffMenu } from '../src/core/catalog-csv';
import { journalCsv, journalRows } from '../src/core/reports';
import {
  countCashMinor,
  denominationsFor,
  nextDate,
  readFloat,
  saveFloat,
} from '../src/core/float';
import { createLedger } from '../src/core/ledger';

function invoice(over: Partial<Invoice> = {}): Invoice {
  return {
    id: 'inv-1',
    receiptNumber: '2026-12-01-1',
    walletId: 'w1',
    walletLabel: 'Counter',
    address: 'bc1qexample',
    index: 0,
    amountAtoms: 1000n,
    amountMinor: 0n,
    currency: 'CAD',
    rateMinorPerCoin: null,
    rateAt: null,
    lines: [],
    createdAt: '2026-12-01T10:15:00.000Z',
    expiresAt: '2026-12-01T10:30:00.000Z',
    status: 'complete',
    seenAt: null,
    confirmedAt: null,
    manual: false,
    note: '',
    ...over,
  };
}

const item = (over: Partial<CatalogItem> = {}): CatalogItem =>
  ({
    id: 'it-1',
    name: 'Flat white',
    priceMinor: 500n,
    priceCurrency: 'FIAT',
    category: 'Drinks',
    active: true,
    sort: 1,
    ...over,
  }) as CatalogItem;

describe('csv menu preview', () => {
  it('names added, changed and removed items', () => {
    const existing = [
      item({ id: 'a', name: 'Flat white' }),
      item({ id: 'b', name: 'Croissant', priceMinor: 300n }),
      item({ id: 'c', name: 'Muffin' }),
    ];
    const incoming = [
      { name: 'Flat white', priceMinor: 500n, priceCurrency: 'FIAT' as const, category: 'Drinks' },
      { name: 'Croissant', priceMinor: 350n, priceCurrency: 'FIAT' as const, category: 'Drinks' },
      { name: 'Bagel', priceMinor: 400n, priceCurrency: 'FIAT' as const, category: 'Drinks' },
    ];
    const diff = diffMenu(existing, incoming);
    expect(diff.added).toEqual(['Bagel']);
    expect(diff.changed).toEqual(['Croissant']);
    expect(diff.removed).toEqual(['Muffin']);
    expect(diff.unchanged).toBe(1);
  });
});

describe('double-entry journal', () => {
  it('balances every entry to zero and reverses refunds', () => {
    const sale = invoice({ id: 'sale-1', amountAtoms: 2500n });
    const rehearsal = invoice({ id: 'reh', amountAtoms: 999n, note: 'rehearsal' });
    const refund: Refund = {
      id: 'rf-1',
      invoiceId: 'sale-1',
      atoms: 500n,
      method: 'cash',
      reason: '',
      at: '2026-12-01T11:00:00.000Z',
      reference: '',
    };
    const rows = journalRows([sale, rehearsal], [refund], () => 'btc');
    const byEntry = new Map<string, { debit: bigint; credit: bigint }>();
    for (const r of rows) {
      const e = byEntry.get(r.entry) ?? { debit: 0n, credit: 0n };
      e.debit += r.debitAtoms;
      e.credit += r.creditAtoms;
      byEntry.set(r.entry, e);
    }
    expect(byEntry.size).toBe(2);
    for (const e of byEntry.values()) expect(e.debit).toBe(e.credit);
    // Rehearsal sales never reach the journal.
    expect(rows.some((r) => r.note.includes('rehearsal'))).toBe(false);
    // An empty reason is labelled honestly, not left blank.
    expect(rows.some((r) => r.note.includes('no reason given'))).toBe(true);
    const csv = journalCsv([sale], [refund], () => 'btc');
    expect(csv.split('\n')[0]).toBe('date_utc,entry,account,debit_atoms,credit_atoms,coin,note');
  });
});

describe('cash count helper', () => {
  it('adds up notes and coins in minor units', () => {
    expect(denominationsFor('CAD')).toContain(500);
    expect(countCashMinor({ '2000': '2', '500': '1', '25': '4' }, 'CAD')).toBe(4600);
    expect(countCashMinor({ '10000': 3, '1': '7' }, 'USD')).toBe(30007);
    expect(countCashMinor({}, 'EUR')).toBe(0);
  });

  it('does not mutate an existing day when carrying a float forward', () => {
    const data: Record<string, string> = {};
    const store = {
      getItem: (k: string) => (k in data ? data[k]! : null),
      setItem: (k: string, v: string) => {
        data[k] = v;
      },
    };
    saveFloat(store, '2026-12-01', { openingMinor: 1000, countedMinor: 4200 });
    saveFloat(store, nextDate('2026-12-01'), { openingMinor: 4200 });
    expect(readFloat(store, '2026-12-01').countedMinor).toBe(4200);
    expect(readFloat(store, '2026-12-02').openingMinor).toBe(4200);
    expect(nextDate('2026-12-31')).toBe('2027-01-01');
  });
});

describe('negative stock flag', () => {
  it('completes the sale and records which item went below zero', () => {
    const data: Record<string, string> = {};
    const store = {
      getItem: (k: string) => (k in data ? data[k]! : null),
      setItem: (k: string, v: string) => {
        data[k] = v;
      },
    };
    const repo = createLedger(store);
    repo.replaceItems([item({ id: 'it-1', stock: 2 })]);
    repo.putInvoice(
      invoice({
        id: 'sale-short',
        lines: [
          { name: 'Flat white', quantity: 3, unitAtoms: 0n, unitMinor: 500n, itemId: 'it-1' },
        ],
      }),
    );
    const loaded = repo.load();
    expect(loaded.items[0]?.stock).toBe(0);
    expect(loaded.invoices[0]?.stockShort).toEqual(['Flat white']);
  });
});
