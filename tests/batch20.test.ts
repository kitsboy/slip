import { describe, expect, it } from 'vitest';
import type { Invoice } from '../src/core/orders';
import type { CatalogItem } from '../src/core/catalog';
import type { Refund } from '../src/core/refunds';
import { bestSellers, busyHours, itemsCsv, refundsByReason, xReportLines } from '../src/core/reports';
import { buildArchive, restoreArchive, trimLedger } from '../src/core/archive';
import { kitchenTicketHtml, kitchenTicketText } from '../src/core/kitchen';
import { closingNudge, dailyTargetProgress, localHhMm } from '../src/core/nudge';
import { cashChange, nextRoundAmount, quickTenderAmounts } from '../src/core/cash';
import { LANGUAGES, t } from '../src/core/i18n';
import { makeRefund, suggestedLineRefundAtoms } from '../src/core/refunds';
import { addFloatMovement, floatMovementNetMinor, readFloat, saveFloat } from '../src/core/float';
import { sanitizeSettings, type ShopSettings } from '../src/core/settings';
import { parseSettingsExport, settingsExportText } from '../src/core/settings-export';
import { createLedger, emptyLedger, fromWire, toWire } from '../src/core/ledger';

function invoice(over: Partial<Invoice> = {}): Invoice {
  return {
    id: 'inv-1',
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

const flatWhite = {
  id: 'it-coffee',
  name: 'Flat white',
  priceMinor: 500n,
  priceCurrency: 'FIAT',
  category: 'Drinks',
  active: true,
  sort: 1,
  stock: 5,
  options: [{ name: 'Oat milk', deltaMinor: 50n }],
} as CatalogItem;

describe('reports', () => {
  it('counts best sellers per line, with options in the name', () => {
    const inv = invoice({
      amountAtoms: 1050n,
      lines: [
        { name: 'Flat white', quantity: 2, unitAtoms: 0n, unitMinor: 500n, options: ['Oat milk'] },
        { name: 'Croissant', quantity: 1, unitAtoms: 0n, unitMinor: 300n },
      ],
    });
    const sellers = bestSellers([inv, invoice({ id: 'reh', note: 'rehearsal' })]);
    expect(sellers[0]?.name).toBe('Flat white (Oat milk)');
    expect(sellers[0]?.quantity).toBe(2);
    expect(sellers.map((s) => s.name)).toContain('Croissant');
  });

  it('buckets busy hours by the UTC hour of the sale', () => {
    const hours = busyHours([
      invoice({ id: 'a', createdAt: '2026-12-01T10:05:00.000Z' }),
      invoice({ id: 'b', createdAt: '2026-12-01T10:45:00.000Z' }),
      invoice({ id: 'c', createdAt: '2026-12-01T11:00:00.000Z' }),
    ]);
    expect(hours.find((h) => h.hour === 10)?.sales).toBe(2);
    expect(hours.find((h) => h.hour === 11)?.sales).toBe(1);
  });

  it('groups refunds by reason and writes an item CSV header', () => {
    const rows = refundsByReason([
      { ...makeRefund({ invoice: invoice(), atoms: 100n, method: 'cash', reason: 'Wrong order' }) },
      { ...makeRefund({ invoice: invoice(), atoms: 50n, method: 'cash', reason: 'Wrong order' }) },
      { ...makeRefund({ invoice: invoice(), atoms: 25n, method: 'cash', reason: 'Damaged' }) },
    ]);
    expect(rows[0]?.reason).toBe('Wrong order');
    expect(rows[0]?.atoms).toBe(150n);
    expect(itemsCsv([invoice({ lines: [{ name: 'Tea', quantity: 1, unitAtoms: 0n, unitMinor: 200n }] })])).toContain(
      'Tea',
    );
  });

  it('lists pay-ins and pay-outs on the mid-shift report', () => {
    const lines = xReportLines({
      date: '2026-12-01',
      sales: 3,
      grossAtoms: 3000n,
      refundedAtoms: 0n,
      netAtoms: 3000n,
      openPayments: 1,
      currency: 'CAD',
      float: {
        movements: [{ id: 'm1', kind: 'pay-out', amountMinor: 500, reason: 'change run', at: '' }],
      },
      fmtAtom: (a) => `${a} sats`,
      fmtMoney: (m) => `${m} cents`,
    });
    expect(lines.join('\n')).toContain('Pay-out 500 cents — change run');
  });
});

describe('kitchen ticket', () => {
  it('shows items, options, notes and table but no prices or addresses', () => {
    const inv = invoice({
      tableLabel: '7',
      orderNote: 'no onions',
      lines: [
        {
          name: 'Cheeseburger',
          quantity: 1,
          unitAtoms: 0n,
          unitMinor: 1200n,
          options: ['Extra cheese'],
          note: 'well done',
          ageChecked: true,
        },
      ],
    });
    const text = kitchenTicketText(inv, "Joe's");
    expect(text).toContain('Table: 7');
    expect(text).toContain('Extra cheese');
    expect(text).toContain('ID checked');
    expect(text).not.toContain('12.00');
    expect(text).not.toContain(inv.address);
    expect(kitchenTicketHtml(inv, "Joe's")).toContain('KITCHEN TICKET');
  });
});

describe('nudge and daily target', () => {
  it('nudges only past the closing time when the day is still open', () => {
    const at = new Date(2026, 11, 1, 21, 30);
    expect(closingNudge('21:00', at, false)).toBe(true);
    expect(closingNudge('22:00', at, false)).toBe(false);
    expect(closingNudge('21:00', at, true)).toBe(false);
    expect(localHhMm(at)).toBe('21:30');
  });

  it('reports progress toward the target and clamps the bar', () => {
    const p = dailyTargetProgress(40_000n, 100_000);
    expect(p?.percent).toBe(40);
    expect(p?.remainingAtoms).toBe(60_000n);
    expect(p?.met).toBe(false);
    expect(dailyTargetProgress(120_000n, 100_000)?.percent).toBe(100);
    expect(dailyTargetProgress(0n, 0)).toBeNull();
  });
});

describe('cash helper', () => {
  it('works out change and shortfall in integer minor units', () => {
    expect(cashChange(2000, 1250).changeMinor).toBe(750);
    expect(cashChange(1000, 1250).shortMinor).toBe(250);
    expect(nextRoundAmount(1250, 500)).toBe(1500);
    expect(quickTenderAmounts(1250, 'CAD')).toContain(2000);
  });
});

describe('languages', () => {
  it('has every language and a translated kitchen label', () => {
    for (const lang of LANGUAGES) {
      expect(t(lang.code, 'kitchen').length).toBeGreaterThan(0);
      expect(t(lang.code, 'total')).toBeTruthy();
    }
    expect(t('fr', 'kitchen')).not.toBe(t('en', 'kitchen'));
    expect(t('de', 'noSuchKey')).toBe('noSuchKey');
  });
});

describe('refund by item', () => {
  it('suggests a share of the sale by line weight', () => {
    const inv = invoice({
      amountAtoms: 1600n,
      lines: [
        { name: 'Coffee', quantity: 2, unitAtoms: 0n, unitMinor: 500n },
        { name: 'Cake', quantity: 1, unitAtoms: 0n, unitMinor: 600n },
      ],
    });
    // Coffee weight 1000 of 1600 total; atoms share = 1000
    expect(suggestedLineRefundAtoms(inv, [], [0])).toBe(1000n);
    expect(suggestedLineRefundAtoms(inv, [], [1])).toBe(600n);
    expect(suggestedLineRefundAtoms(inv, [], [])).toBe(0n);
  });

  it('records which lines came back on the refund', () => {
    const refund = makeRefund({
      invoice: invoice(),
      atoms: 500n,
      method: 'cash',
      reason: 'Damaged',
      lineIndexes: [1, 0, 1],
    });
    expect(refund.lineIndexes).toEqual([0, 1]);
  });
});

describe('float movements', () => {
  function memoryStore() {
    const data: Record<string, string> = {};
    return {
      getItem: (k: string) => (k in data ? data[k]! : null),
      setItem: (k: string, v: string) => {
        data[k] = v;
      },
    };
  }

  it('keeps pay-ins and pay-outs and their net', () => {
    const store = memoryStore();
    addFloatMovement(store, '2026-12-01', { kind: 'pay-in', amountMinor: 2000, reason: 'change' });
    addFloatMovement(store, '2026-12-01', { kind: 'pay-out', amountMinor: 500, reason: 'milk' });
    const entry = readFloat(store, '2026-12-01');
    expect(entry.movements?.length).toBe(2);
    expect(floatMovementNetMinor(entry)).toBe(1500);
  });

  it('saving the float note keeps earlier movements', () => {
    const store = memoryStore();
    const withMove = addFloatMovement(store, '2026-12-01', {
      kind: 'pay-in',
      amountMinor: 1000,
      reason: 'float top up',
    });
    saveFloat(store, '2026-12-01', { ...withMove, openingMinor: 5000 });
    const after = readFloat(store, '2026-12-01');
    expect(after.openingMinor).toBe(5000);
    expect(after.movements?.length).toBe(1);
  });
});

describe('settings survive a round trip', () => {
  it('keeps the new fields through sanitize and export/import', () => {
    const raw = {
      currency: 'CAD',
      language: 'fr',
      paymentSound: 'voice',
      tableService: true,
      closingTime: '21:30',
      dailyTargetSats: 150_000,
      discountPresets: [{ label: 'Staff', bps: 1000 }],
      receiptMessages: ['Thanks — see you soon'],
    } as unknown as ShopSettings;
    const { settings } = sanitizeSettings(raw);
    expect(settings.language).toBe('fr');
    expect(settings.paymentSound).toBe('voice');
    expect(settings.tableService).toBe(true);
    expect(settings.closingTime).toBe('21:30');
    expect(settings.dailyTargetSats).toBe(150_000);
    expect(settings.discountPresets).toEqual([{ label: 'Staff', bps: 1000 }]);
    expect(settings.receiptMessages).toEqual(['Thanks — see you soon']);

    const parsed = parseSettingsExport(settingsExportText(settings));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.settings.closingTime).toBe('21:30');
      expect(parsed.settings.discountPresets[0]?.bps).toBe(1000);
      expect(parsed.settings.receiptMessages[0]).toBe('Thanks — see you soon');
    }
  });

  it('rejects a bad closing time and a bad language', () => {
    const { settings } = sanitizeSettings({ closingTime: '25:99', language: 'xx' } as unknown as ShopSettings);
    expect(settings.closingTime).toBe('');
    expect(settings.language).toBe('en');
  });
});

describe('archive and stock', () => {
  it('packs old days, trims them, and restores without duplicates', () => {
    const old = invoice({ id: 'old-1', createdAt: '2026-10-01T10:00:00.000Z', amountAtoms: 2000n });
    const fresh = invoice({ id: 'new-1', createdAt: '2026-12-01T10:00:00.000Z', amountAtoms: 3000n });
    const ledger = { ...emptyLedger(), invoices: [old, fresh] };

    const built = buildArchive(ledger, '2026-12-01');
    expect(built.summary.invoices).toBe(1);
    expect(built.summary.atoms).toBe(2000n);

    const trimmed = trimLedger(ledger, '2026-12-01');
    expect(trimmed.invoices.map((i) => i.id)).toEqual(['new-1']);

    const restored = restoreArchive(trimmed, built.state);
    expect(restored.addedInvoices).toBe(1);
    expect(restored.ledger.invoices.map((i) => i.id).sort()).toEqual(['new-1', 'old-1']);

    const again = restoreArchive(restored.ledger, built.state);
    expect(again.addedInvoices).toBe(0);
    expect(again.ledger.invoices.length).toBe(2);
  });

  it('rejects a file that is not an archive', () => {
    expect(() => restoreArchive(emptyLedger(), { kind: 'other' })).toThrow();
  });

  it('round-trips the new item and line fields through the wire format', () => {
    const inv = invoice({
      lines: [
        {
          name: 'Flat white',
          quantity: 1,
          unitAtoms: 0n,
          unitMinor: 550n,
          itemId: 'it-coffee',
          options: ['Oat milk'],
          note: 'hot',
          discountMinor: 50n,
          ageChecked: true,
        },
      ],
    });
    const ledger = { ...emptyLedger(), items: [flatWhite], invoices: [inv] };
    const back = fromWire(toWire(ledger));
    expect(back.items[0]?.options?.[0]?.deltaMinor).toBe(50n);
    expect(back.invoices[0]?.lines[0]?.discountMinor).toBe(50n);
    expect(back.invoices[0]?.lines[0]?.ageChecked).toBe(true);
    expect(back.stockApplied).toEqual([]);
  });

  it('takes stock off once per completed sale and puts it back on an item refund', () => {
    const data: Record<string, string> = {};
    const store = {
      getItem: (k: string) => (k in data ? data[k]! : null),
      setItem: (k: string, v: string) => {
        data[k] = v;
      },
    };
    const repo = createLedger(store);
    repo.replaceItems([flatWhite]);
    const sale = invoice({
      id: 'sale-1',
      lines: [
        { name: 'Flat white', quantity: 2, unitAtoms: 0n, unitMinor: 500n, itemId: 'it-coffee' },
      ],
    });
    repo.putInvoice(sale);
    expect(repo.load().items[0]?.stock).toBe(3);
    // Saving the same completed invoice again must not take stock twice.
    repo.putInvoice({ ...sale, status: 'complete' });
    expect(repo.load().items[0]?.stock).toBe(3);

    const refund: Refund = makeRefund({
      invoice: sale,
      atoms: 500n,
      method: 'cash',
      reason: 'Wrong order',
      lineIndexes: [0],
    });
    repo.addRefund(refund);
    expect(repo.load().items[0]?.stock).toBe(5);
  });
});
