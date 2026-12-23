import { describe, expect, it } from 'vitest';
import { computeTotals } from '../src/core/money';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../src/core/settings';
import { parseSettingsExport, settingsExportText } from '../src/core/settings-export';
import { floatVarianceMinor, parseMoneyToMinor, readFloat, saveFloat } from '../src/core/float';
import { priceListHtml, shelfLabelsHtml, escapePrintHtml } from '../src/core/price-list';
import { searchItems, type CatalogItem } from '../src/core/catalog';
import { itemsToCsv, parseItemsCsv } from '../src/core/catalog-csv';
import { logoRasterFromRgba, escposRaster } from '../src/core/logo';
import { escposAlignment, escposReceipt, escposQr } from '../src/core/escpos';
import { handoffSummaryLines, type ShiftLog } from '../src/core/shifts';

function mem(): { getItem(k: string): string | null; setItem(k: string, v: string): void } {
  const data: Record<string, string> = {};
  return {
    getItem: (k) => (k in data ? data[k]! : null),
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

const item = (over: Partial<CatalogItem> = {}): CatalogItem => ({
  id: 'i1',
  name: 'Coffee',
  priceMinor: 500n,
  priceCurrency: 'FIAT',
  category: 'Drinks',
  active: true,
  sort: 1,
  ...over,
});

describe('per-item tax', () => {
  it('applies different tax rates to lines in one order', () => {
    const t = computeTotals({
      currency: 'USD',
      lines: [
        { unitMinor: 1000n, priceCurrency: 'FIAT', quantity: 1n, taxBps: 1000 },
        { unitMinor: 1000n, priceCurrency: 'FIAT', quantity: 1n, taxBps: 0 },
      ],
    });
    expect(t.subtotalMinor).toBe(2000n);
    expect(t.taxMinor).toBe(100n);
    expect(t.totalMinor).toBe(2100n);
  });

  it('supports an inclusive line and an exclusive line together', () => {
    const t = computeTotals({
      currency: 'USD',
      lines: [
        { unitMinor: 1100n, priceCurrency: 'FIAT', quantity: 1n, taxBps: 1000, taxInclusive: true },
        { unitMinor: 1000n, priceCurrency: 'FIAT', quantity: 1n, taxBps: 1000, taxInclusive: false },
      ],
    });
    expect(t.taxMinor).toBe(200n); // 100 inside 1100 + 100 on 1000
    expect(t.totalMinor).toBe(2200n);
  });

  it('shares a discount across lines without losing a cent', () => {
    const t = computeTotals({
      currency: 'USD',
      discount: { kind: 'fixed', minor: 1n },
      lines: [
        { unitMinor: 500n, priceCurrency: 'FIAT', quantity: 1n, taxBps: 1000 },
        { unitMinor: 500n, priceCurrency: 'FIAT', quantity: 1n, taxBps: 1000 },
      ],
    });
    expect(t.subtotalMinor).toBe(1000n);
    expect(t.discountMinor).toBe(1n);
    expect(t.totalMinor).toBe(1099n);
  });
});

describe('shop logo raster', () => {
  it('packs dark pixels into 1-bit rows', () => {
    const rgba = new Uint8ClampedArray(8 * 2 * 4);
    for (let i = 0; i < rgba.length; i += 4) {
      rgba[i] = 0;
      rgba[i + 1] = 0;
      rgba[i + 2] = 0;
      rgba[i + 3] = 255;
    }
    const raster = logoRasterFromRgba(rgba, 8, 2, 256);
    expect(raster).not.toBeNull();
    expect(raster!.widthDots).toBe(8);
    expect(raster!.heightDots).toBe(2);
    expect(Array.from(raster!.data)).toEqual([0xff, 0xff]);
    const bytes = escposRaster([], raster!);
    expect(Array.from(bytes.slice(0, 7))).toEqual([0x1d, 0x76, 0x30, 0x00, 8, 0, 2]);
  });

  it('rejects empty pixel data and keeps light pixels white', () => {
    expect(logoRasterFromRgba(new Uint8ClampedArray(0), 0, 0)).toBeNull();
    const white = new Uint8ClampedArray(8 * 4).fill(255);
    expect(Array.from(logoRasterFromRgba(white, 8, 1, 256)!.data)).toEqual([0]);
  });

  it('sanitizes logo and backup reminder settings', () => {
    const good = 'data:image/png;base64,iVBORw0KGgo=';
    expect(sanitizeSettings({ ...DEFAULT_SETTINGS, logoDataUrl: good }).settings.logoDataUrl).toBe(good);
    expect(sanitizeSettings({ ...DEFAULT_SETTINGS, logoDataUrl: 'javascript:alert(1)' }).settings.logoDataUrl).toBe('');
    expect(sanitizeSettings({ ...DEFAULT_SETTINGS, logoDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' }).settings.logoDataUrl).toBe('');
    expect(sanitizeSettings({ ...DEFAULT_SETTINGS, backupReminder: false }).settings.backupReminder).toBe(false);
  });
});

describe('settings file', () => {
  it('round-trips settings only', () => {
    const text = settingsExportText({ ...DEFAULT_SETTINGS, businessName: 'Corner Shop' });
    const parsed = parseSettingsExport(text);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.settings.businessName).toBe('Corner Shop');
    expect(text).not.toContain('xprv');
  });

  it('rejects wrong files and malformed JSON', () => {
    expect(parseSettingsExport('{"kind":"other","settings":{}}').ok).toBe(false);
    expect(parseSettingsExport('not json').ok).toBe(false);
  });
});

describe('cash float', () => {
  it('parses plain amounts to cents and computes variance', () => {
    expect(parseMoneyToMinor('12.50')).toBe(1250);
    expect(parseMoneyToMinor('7')).toBe(700);
    expect(parseMoneyToMinor('12.345')).toBeNull();
    expect(parseMoneyToMinor('-2')).toBeNull();
    expect(floatVarianceMinor({ expectedMinor: 1000, countedMinor: 950 })).toBe(-50);
    expect(floatVarianceMinor({ expectedMinor: 1000 })).toBeNull();
  });

  it('stores a note per day', () => {
    const s = mem();
    saveFloat(s, '2026-12-23', { openingMinor: 5000, countedMinor: 12000, expectedMinor: 12000 });
    expect(readFloat(s, '2026-12-23').openingMinor).toBe(5000);
    expect(readFloat(s, '2026-12-24')).toEqual({});
  });
});

describe('price list and labels', () => {
  it('escapes names and formats fiat and sats', () => {
    const html = priceListHtml([item({ name: '<Tea & cake>' }), item({ id: 'i2', name: 'Water', priceCurrency: 'SATS', priceMinor: 250n })], {
      ...DEFAULT_SETTINGS,
      businessName: 'A&B',
    });
    expect(html).toContain('&lt;Tea &amp; cake&gt;');
    expect(html).toContain('USD 5.00');
    expect(html).toContain('250 sats');
    expect(html).toContain('A&amp;B');
    expect(escapePrintHtml('"x"')).toBe('&quot;x&quot;');
    expect(shelfLabelsHtml([item()], DEFAULT_SETTINGS)).toContain('Coffee');
  });
});

describe('barcode and CSV', () => {
  it('search matches a barcode and CSV keeps it', () => {
    const items = [item({ barcode: '012345678905' })];
    expect(searchItems(items, '1234567890')).toHaveLength(1);
    const csv = itemsToCsv(items);
    expect(csv.split('\n')[0]).toContain('barcode');
    const parsed = parseItemsCsv(csv);
    expect(parsed.errors).toEqual([]);
    expect(parsed.items[0]!.barcode).toBe('012345678905');
  });
});

describe('alignment and handoff', () => {
  it('alignment sheet has edge marks and a cut', () => {
    const bytes = escposAlignment(32);
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text).toContain('ALIGNMENT TEST');
    expect(text).toContain('LEFT EDGE IS HERE');
    expect(Array.from(bytes.slice(-4)).length).toBeGreaterThan(0);
  });

  it('handoff lines name open shifts', () => {
    const log: ShiftLog = {
      version: 1,
      events: [
        {
          seq: 1,
          at: '2026-12-23T08:00:00.000Z',
          kind: 'open',
          accountId: 'a',
          accountLabel: 'Shop',
          staff: 'Ana',
          prevHash: '',
          hash: '',
        },
        {
          seq: 2,
          at: '2026-12-23T09:00:00.000Z',
          kind: 'handoff',
          accountId: 'a',
          accountLabel: 'Shop',
          staff: 'Ana',
          prevHash: '',
          hash: '',
        },
      ],
    };
    const lines = handoffSummaryLines(log);
    expect(lines.join(' ')).toContain('Ana');
    expect(lines.join(' ')).toContain('still open');
  });
});

describe('receipt logo, QR and tip line', () => {
  it('includes logo raster, QR and blank tip lines', () => {
    const row = {
      id: 'sale_1',
      receiptNumber: 'R-0001',
      coin: 'BTC' as const,
      atoms: 100000000n,
      status: 'confirmed' as const,
      receivedAtoms: 100000000n,
      overpaidAtoms: 0n,
      netAtoms: 100000000n,
      refundedAtoms: 0n,
      at: '2026-12-23T10:00:00.000Z',
      walletLabel: 'Shop',
      rail: 'lightning' as const,
      manual: false,
      note: '',
    };
    const rgba = new Uint8ClampedArray(8 * 4).fill(0);
    const logo = logoRasterFromRgba(rgba, 8, 1)!;
    const bytes = escposReceipt(row as never, { ...DEFAULT_SETTINGS, businessName: 'Shop' }, {
      logo,
      tipLine: true,
      qrText: 'https://example.test/receipt/1',
    });
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text).toContain('Tip: ______________');
    expect(text).toContain('Total with tip');
    const qr = escposQr([], 'hello');
    expect(qr).toEqual(expect.arrayContaining([0x1d, 0x28, 0x6b]));
  });
});
