import { describe, expect, it } from 'vitest';
import { logAudit, readAudit } from '../src/core/audit';
import { isDayLocked, lockDay, lockedDayCount, unlockDay } from '../src/core/day-lock';
import { readBackupRing, rememberBackup } from '../src/core/backup-ring';
import { itemsToCsv, parseItemsCsv } from '../src/core/catalog-csv';
import { escposReceipt, ESCPOS_DRAWER_KICK } from '../src/core/escpos';
import { sanitizeSettings, DEFAULT_SETTINGS } from '../src/core/settings';
import type { CatalogItem } from '../src/core/catalog';

function mem(): { getItem(k: string): string | null; setItem(k: string, v: string): void; data: Record<string, string> } {
  const data: Record<string, string> = {};
  return {
    data,
    getItem: (k) => (k in data ? data[k]! : null),
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

describe('audit log', () => {
  it('keeps newest first and caps at 200', () => {
    const s = mem();
    for (let i = 0; i < 205; i += 1) logAudit(s, 'test', `entry ${i}`);
    const list = readAudit(s);
    expect(list).toHaveLength(200);
    expect(list[0]!.text).toBe('entry 204');
    expect(list[199]!.text).toBe('entry 5');
  });
  it('survives bad JSON', () => {
    const s = mem();
    s.setItem('slip.audit.v1', 'not json');
    expect(readAudit(s)).toEqual([]);
  });
});

describe('day lock', () => {
  it('locks and unlocks a day, ignoring junk dates', () => {
    const s = mem();
    expect(isDayLocked(s, '2026-12-22')).toBe(false);
    lockDay(s, '2026-12-22');
    expect(isDayLocked(s, '2026-12-22')).toBe(true);
    expect(lockedDayCount(s)).toBe(1);
    unlockDay(s, '2026-12-22');
    expect(isDayLocked(s, '2026-12-22')).toBe(false);
  });
});

describe('backup ring', () => {
  it('keeps only the newest seven encrypted copies', () => {
    const s = mem();
    for (let i = 0; i < 9; i += 1) rememberBackup(s, `envelope-${i}`);
    const ring = readBackupRing(s);
    expect(ring).toHaveLength(7);
    expect(ring[0]!.text).toBe('envelope-8');
    expect(ring[6]!.text).toBe('envelope-2');
  });
  it('does not duplicate the same envelope', () => {
    const s = mem();
    rememberBackup(s, 'same');
    rememberBackup(s, 'same');
    expect(readBackupRing(s)).toHaveLength(1);
  });
});

describe('menu CSV', () => {
  it('round-trips fiat and sats items', () => {
    const items: CatalogItem[] = [
      { id: 'a', name: 'Flat white', priceMinor: 450n, priceCurrency: 'FIAT', category: 'Coffee', emoji: '☕', active: true, sort: 0 },
      { id: 'b', name: 'Sticker', priceMinor: 1200n, priceCurrency: 'SATS', taxBps: 500, category: 'Extras', active: true, sort: 1 },
    ];
    const csv = itemsToCsv(items);
    const parsed = parseItemsCsv(csv);
    expect(parsed.errors).toEqual([]);
    expect(parsed.items).toHaveLength(2);
    expect(parsed.items[0]!.name).toBe('Flat white');
    expect(parsed.items[0]!.priceMinor).toBe(450n);
    expect(parsed.items[1]!.priceCurrency).toBe('SATS');
    expect(parsed.items[1]!.priceMinor).toBe(1200n);
    expect(parsed.items[1]!.taxBps).toBe(500);
  });
  it('reports a bad price by line instead of guessing', () => {
    const parsed = parseItemsCsv('name,price\nTea,abc\nCake,5.00');
    expect(parsed.errors).toHaveLength(1);
    expect(parsed.errors[0]!.line).toBe(2);
    expect(parsed.items).toHaveLength(1);
  });
  it('parses quoted names with commas', () => {
    const parsed = parseItemsCsv('name,price\n"Tea, large",3.50');
    expect(parsed.items[0]!.name).toBe('Tea, large');
    expect(parsed.items[0]!.priceMinor).toBe(350n);
  });
});

describe('thermal extras', () => {
  const settings = DEFAULT_SETTINGS;
  it('moves the drawer on ESC p only', () => {
    expect(Array.from(ESCPOS_DRAWER_KICK)).toEqual([0x1b, 0x70, 0x00, 0x19, 0xfa]);
  });
  it('accepts the new printer settings through sanitize', () => {
    const { settings: clean } = sanitizeSettings({ ...settings, escposDrawer: true, usbPrintWhenPaid: true });
    expect(clean.escposDrawer).toBe(true);
    expect(clean.usbPrintWhenPaid).toBe(true);
  });
  it('heads a reprint REPRINT — COPY', () => {
    const sale = {
      id: 'inv_2026_0001',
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
    } as never;
    const text = new TextDecoder('windows-1252').decode(escposReceipt(sale, settings, { columns: 32, reprint: true }));
    expect(text).toContain('REPRINT — COPY');
  });
});
