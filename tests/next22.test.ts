import { describe, expect, it } from 'vitest';
import { lockDaysBefore, isDayLocked } from '../src/core/day-lock';
import { escposReceipt, escposTestSlip, escposQr } from '../src/core/escpos';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../src/core/settings';
import { isCashierMode, setCashierMode } from '../src/core/roles';
import { parseItemsCsv } from '../src/core/catalog-csv';

function mem(): { getItem(k: string): string | null; setItem(k: string, v: string): void } {
  const data: Record<string, string> = {};
  return {
    getItem: (k) => (k in data ? data[k]! : null),
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

describe('lockDaysBefore', () => {
  it('locks only listed days earlier than the cut-off and counts them', () => {
    const s = mem();
    expect(lockDaysBefore(s, '2026-12-20', ['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21'])).toBe(2);
    expect(isDayLocked(s, '2026-12-18')).toBe(true);
    expect(isDayLocked(s, '2026-12-20')).toBe(false);
    expect(lockDaysBefore(s, '2026-12-20', ['2026-12-18', '2026-12-19'])).toBe(0);
  });
});

describe('escpos code pages and QR', () => {
  it('selects the chosen code page and labels it on the test slip', () => {
    const bytes = escposTestSlip({ ...DEFAULT_SETTINGS, businessName: 'Shop' }, { codePage: 0, cut: false });
    expect(Array.from(bytes.slice(2, 5))).toEqual([0x1b, 0x74, 0x00]);
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text).toContain('CP437 (0)');
  });
  it('sanitizes code page and favourites', () => {
    const { settings } = sanitizeSettings({
      ...DEFAULT_SETTINGS,
      escposCodePage: 2,
      favouriteItemIds: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'],
    });
    expect(settings.escposCodePage).toBe(2);
    expect(settings.favouriteItemIds).toHaveLength(8);
    expect(sanitizeSettings({ ...DEFAULT_SETTINGS, escposCodePage: 99 }).settings.escposCodePage).toBe(16);
  });
  it('adds QR commands after the slip body but before the cut', () => {
    const bytes = escposReceipt(
      {
        id: 'i1',
        receiptNumber: 'R-2026-0001',
        status: 'complete',
        coin: 'btc',
        at: '2026-12-12T18:42:00.000Z',
        walletLabel: 'Coldcard',
        rail: 'onchain',
        atoms: 12345n,
        refundedAtoms: 0n,
        netAtoms: 12345n,
        manual: false,
        note: '',
        receivedAtoms: 12345n,
        overpaidAtoms: 0n,
      } as never,
      DEFAULT_SETTINGS,
      { qrText: 'https://example.test/r/1' },
    );
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text).toContain('https://example.test/r/1');
    expect(Array.from(bytes.slice(-3))).toEqual([0x1d, 0x56, 0x01]);
    const qr = escposQr([], 'abc');
    expect(Array.from(qr.slice(0, 8))).toEqual([0x1d, 0x28, 0x6b, 4, 0, 0x31, 0x41, 0x32]);
  });
});

describe('cashier role flag', () => {
  it('is off by default and can be set in this session', () => {
    expect(isCashierMode()).toBe(false);
    setCashierMode(true);
    expect(isCashierMode()).toBe(true);
    setCashierMode(false);
    expect(isCashierMode()).toBe(false);
  });
});

describe('menu CSV append parsing', () => {
  it('accepts a single item without header', () => {
    const parsed = parseItemsCsv('Cookie,2.50,Bakery,,,FIAT');
    expect(parsed.errors).toEqual([]);
    expect(parsed.items[0]!.name).toBe('Cookie');
  });
});
