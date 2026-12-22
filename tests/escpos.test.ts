import { describe, expect, it } from 'vitest';
import {
  ESCPOS_CODE_PAGE,
  ESCPOS_CUT_PARTIAL,
  ESCPOS_INIT,
  RECEIPT_STATUS_DETAIL,
  RECEIPT_STATUS_LABEL,
  escposReceipt,
  escposSummary,
  escposTestSlip,
  escposTestText,
  escposText,
  type EscposOptions,
} from '../src/core/escpos';
import type { SaleRow } from '../src/core/history';
import { DEFAULT_SETTINGS, type ShopSettings } from '../src/core/settings';

const SETTINGS: ShopSettings = {
  ...DEFAULT_SETTINGS,
  businessName: 'Slip Test Shop',
  receiptFooter: 'Thank you for your custom',
};

function sale(overrides: Partial<SaleRow> = {}): SaleRow {
  return {
    id: 'inv_2026_0001',
    receiptNumber: 'R-2026-0001',
    status: 'complete',
    coin: 'btc',
    at: '2026-12-12T18:42:00.000Z',
    walletLabel: 'Coldcard',
    rail: 'onchain',
    atoms: 12_345n,
    refundedAtoms: 0n,
    netAtoms: 12_345n,
    manual: false,
    note: '',
    receivedAtoms: 12_345n,
    overpaidAtoms: 0n,
    ...overrides,
  };
}

/** Decodes the printable part of a stream so the paper layout itself can be checked. */
function decodedLines(bytes: Uint8Array): string[] {
  const out: string[] = [];
  let line = '';
  for (let i = 0; i < bytes.length; i += 1) {
    const byte = bytes[i]!;
    if (byte === 0x1b) {
      const next = bytes[i + 1];
      if (next === 0x40) i += 1;
      else if (next === 0x74 || next === 0x61) i += 2;
      continue;
    }
    if (byte === 0x1d) {
      i += 2; // GS V m
      continue;
    }
    if (byte === 0x0a) {
      out.push(line);
      line = '';
      continue;
    }
    line += String.fromCharCode(byte);
  }
  if (line.length > 0) out.push(line);
  return out;
}

/** Wrapping turns one sentence into lines; join them back to look for a full phrase. */
const flat = (text: string): string => text.replace(/\n/g, ' ');

describe('ESC/POS receipt bytes', () => {
  it('opens with ESC @ and selects WPC1252', () => {
    const bytes = escposReceipt(sale(), SETTINGS);
    expect(Array.from(bytes.slice(0, ESCPOS_INIT.length))).toEqual([0x1b, 0x40]);
    expect(Array.from(bytes.slice(2, 5))).toEqual([0x1b, 0x74, ESCPOS_CODE_PAGE]);
    expect(ESCPOS_CODE_PAGE).toBe(16);
  });

  it('ends with a partial cut, after a little feed', () => {
    const bytes = escposReceipt(sale(), SETTINGS);
    expect(Array.from(bytes.slice(-ESCPOS_CUT_PARTIAL.length))).toEqual([0x1d, 0x56, 0x01]);
    expect(Array.from(bytes.slice(-5, -3))).toEqual([0x0a, 0x0a]);
  });

  it('can omit the cut for a printer without a cutter', () => {
    const bytes = escposReceipt(sale(), SETTINGS, { cut: false });
    expect(Array.from(bytes.slice(-ESCPOS_CUT_PARTIAL.length))).not.toEqual([0x1d, 0x56, 0x01]);
    expect(Array.from(bytes.slice(-2))).toEqual([0x0a, 0x0a]);
  });
});

describe('ESC/POS receipt content', () => {
  it('prints the shop, the sale reference and the coin amount exactly', () => {
    const text = escposText(sale(), SETTINGS);
    expect(text).toContain('Slip Test Shop');
    expect(text).toContain('Receipt: R-2026-0001');
    expect(text).toContain('12,345 sats');
  });

  it('does not drift on an amount past Number.MAX_SAFE_INTEGER', () => {
    const atoms = 90_071_992_547_409_993n;
    const text = escposText(sale({ atoms, netAtoms: atoms }), SETTINGS);
    expect(text).toContain('90,071,992,547,409,993 sats');
  });

  it('prints Litecoin in LTC, with integer arithmetic and no trailing zeros', () => {
    const text = escposText(sale({ coin: 'ltc', atoms: 100_000_001n }), SETTINGS);
    expect(text).toContain('1.00000001 LTC');
    expect(text).not.toContain('sats');
  });

  it('says "Paid — seen on chain" verbatim for an observed sale', () => {
    const text = escposText(sale(), SETTINGS);
    expect(flat(text)).toContain(RECEIPT_STATUS_LABEL.observed);
    expect(flat(text)).toContain(RECEIPT_STATUS_DETAIL.observed);
    expect(RECEIPT_STATUS_LABEL.observed).toBe('Paid — seen on chain');
    // The em dash is a single CP1252 byte, not UTF-8 mojibake.
    expect(Array.from(escposReceipt(sale(), SETTINGS))).toContain(0x97);
  });

  it('never calls a manual sale observed, and states who vouched for it', () => {
    const manual = sale({ manual: true, receivedAtoms: null, overpaidAtoms: 0n });
    const text = flat(escposText(manual, SETTINGS));
    expect(text).toContain(RECEIPT_STATUS_LABEL.manual);
    expect(text).toContain(RECEIPT_STATUS_DETAIL.manual);
    expect(text).toContain('Marked paid by merchant — not observed by slip');
    expect(text).not.toContain('Paid — seen on chain');
  });

  it('prints the local date and time, not the UTC timestamp', () => {
    const text = escposText(sale(), SETTINGS, { timeZone: 'Europe/Berlin' });
    expect(text).toContain('2026-12-12 19:42');
    expect(text).toContain('(Europe/Berlin)');
  });

  it('names the wallet and the rail the money arrived on', () => {
    const text = escposText(sale({ rail: 'lightning', walletLabel: 'Phoenix' }), SETTINGS);
    expect(text).toContain('Wallet: Phoenix');
    expect(text).toContain('Rail: Lightning');
  });

  it('shows a refund against the gross amount without losing the original', () => {
    const text = escposText(
      sale({ refundedAtoms: 2_000n, netAtoms: 10_345n, receivedAtoms: 12_345n }),
      SETTINGS,
    );
    expect(text).toContain('12,345 sats');
    expect(text).toContain('Refunded: 2,000 sats');
    expect(text).toContain('Net: 10,345 sats');
  });

  it('prints a rehearsal as a rehearsal, never as a payment', () => {
    const text = flat(escposText(sale({ note: 'rehearsal' }), SETTINGS));
    expect(text).toContain(RECEIPT_STATUS_LABEL.rehearsal);
    expect(text).toContain('Simulated — no real payment');
    expect(text).not.toContain('Paid — seen on chain');
  });

  it('falls back to a kind footer when the shop has not written one', () => {
    const text = escposText(sale(), { ...SETTINGS, receiptFooter: '' });
    expect(text).toContain('Thank you');
  });
});

describe('ESC/POS layout and defensiveness', () => {
  it('keeps every printed line inside 32 columns, including a long shop name', () => {
    const longName = 'The Extremely Long Lighthouse Coffee And Bakery Company Name';
    const settings = { ...SETTINGS, businessName: longName };
    const bytes = escposReceipt(sale(), settings);
    const textLines = escposText(sale(), settings).split('\n');
    const byteLines = decodedLines(bytes);
    expect(textLines.every((line) => line.length <= 32)).toBe(true);
    expect(byteLines.every((line) => line.length <= 32)).toBe(true);
    expect(flat(escposText(sale(), settings)).replace(/\s+/g, ' ')).toContain(longName);
  });

  it('hard-breaks a single unbroken token instead of overflowing the paper', () => {
    const token = 'A'.repeat(70);
    const text = escposText(sale(), { ...SETTINGS, businessName: token });
    expect(text.replace(/\s+/g, '')).toContain(token);
    expect(text.split('\n').every((line) => line.length <= 32)).toBe(true);
  });

  it('keeps a printable accent and strips an emoji rather than printing garbage', () => {
    const settings = { ...SETTINGS, businessName: 'Café ☕ Sol' };
    const text = escposText(sale(), settings);
    const bytes = escposReceipt(sale(), settings);
    expect(text).toContain('Café Sol');
    expect(text).not.toContain('☕');
    expect(text).not.toContain('\uFFFD');
    expect(Array.from(bytes)).toContain(0xe9); // é in CP1252
  });

  it('can transliterate everything to ASCII for a printer that ignores ESC t', () => {
    const settings = { ...SETTINGS, businessName: 'Café — Øl' };
    const text = escposText(sale(), settings, { asciiOnly: true });
    expect(text).toContain('Cafe - Ol');
    expect(text).not.toContain('é');
    expect(text).not.toContain('—');
  });

  it('is byte-for-byte stable for the same input', () => {
    const opts: EscposOptions = { timeZone: 'UTC' };
    const first = escposReceipt(sale(), SETTINGS, opts);
    const second = escposReceipt(sale(), SETTINGS, opts);
    expect(first.length).toBe(second.length);
    expect(Array.from(first)).toEqual(Array.from(second));
    expect(escposText(sale(), SETTINGS, opts)).toBe(escposText(sale(), SETTINGS, opts));
  });

  it('offers a plain-text fallback with no ESC/POS control bytes', () => {
    const text = escposText(sale(), SETTINGS);
    expect(text).not.toContain('\x1b');
    expect(text).not.toContain('\x1d');
    expect(
      text
        .trimEnd()
        .split('\n')
        .every((line) => line.length <= 32),
    ).toBe(true);
  });

  it('honours a narrower column setting predictably', () => {
    const text = escposText(sale(), SETTINGS, { columns: 24 });
    expect(text.split('\n').every((line) => line.length <= 24)).toBe(true);
    expect(text).toContain('Receipt:');
  });
});

describe('escposTestSlip', () => {
  const decode = (bytes: Uint8Array) => new TextDecoder('windows-1252').decode(bytes);

  it('says plainly that it is a test and no sale happened', () => {
    const text = decode(escposTestSlip(SETTINGS, { columns: 32, timeZone: 'UTC' }));
    expect(text).toContain('TEST SLIP');
    expect(text).toContain('no sale');
    expect(text).toContain('Slip Test Shop');
    expect(text).not.toMatch(/\d+\s*sat/i);
  });

  it('reports the same shape options a real receipt would use', () => {
    const wide = decode(escposTestSlip(SETTINGS, { columns: 48, asciiOnly: false, cut: true }));
    expect(wide).toContain('48');
    expect(wide).toContain('WPC1252');
    expect(Array.from(escposTestSlip(SETTINGS, { columns: 48, cut: true })).slice(-3)).toEqual([
      ...ESCPOS_CUT_PARTIAL,
    ]);
    const plain = decode(escposTestSlip({ ...SETTINGS, businessName: 'Café' }, { asciiOnly: true, cut: false }));
    expect(plain).toContain('Cafe');
    expect(plain).not.toContain('é');
    expect(plain).toContain('ASCII only');
    const bytes = Array.from(escposTestSlip(SETTINGS, { cut: false }));
    expect(bytes.slice(-3)).not.toEqual([...ESCPOS_CUT_PARTIAL]);
  });

  it('prints two copies on request, the second clearly headed COPY', () => {
    const text = decode(escposTestSlip(SETTINGS, { columns: 32, copies: 2 }));
    expect(text.match(/TEST SLIP/g)?.length).toBe(2);
    expect(text).toContain('COPY — TEST SLIP');
    expect(text).toContain('Copies');
    const once = decode(escposTestSlip(SETTINGS, { columns: 32 }));
    expect(once).not.toContain('COPY');
  });

  it('previews the same words the bytes encode, without control codes', () => {
    const text = escposTestText(SETTINGS, { columns: 24, copies: 2 });
    expect(text).toContain('COPY — TEST SLIP');
    expect(text.split('\n').filter((line) => line.length > 0).every((line) => line.length <= 24)).toBe(true);
    const bytes = decode(escposTestSlip(SETTINGS, { columns: 24, copies: 2 }));
    for (const phrase of ['TEST SLIP', 'no sale', 'If this reads cleanly']) {
      expect(text).toContain(phrase);
      expect(bytes).toContain(phrase);
    }
  });
});

describe('thermal receipt and day-close sheet', () => {
  const decode = (bytes: Uint8Array) => new TextDecoder('windows-1252').decode(bytes);

  it('sends a real receipt twice when Two copies is on, second headed COPY', () => {
    const once = decode(escposReceipt(sale(), SETTINGS, { columns: 32 }));
    expect(once).not.toContain('COPY');
    expect(once.match(/R-2026-0001/g)?.length).toBe(1);
    const twice = decode(escposReceipt(sale(), SETTINGS, { columns: 32, copies: 2 }));
    expect(twice).toContain('COPY');
    expect(twice.match(/R-2026-0001/g)?.length).toBe(2);
  });

  it('prints a day-close sheet that says it is not a receipt', () => {
    const bytes = escposSummary(
      SETTINGS,
      'DAY CLOSE — 2026-12-12',
      ['Day: 2026-12-12', 'Sales: 3', 'BTC net: 12,000 sats'],
      { columns: 32 },
    );
    const text = decode(bytes);
    expect(text).toContain('Slip Test Shop');
    expect(text).toContain('DAY CLOSE');
    expect(text).toContain('Sales: 3');
    expect(text).toContain('BTC net: 12,000 sats');
    expect(text).toMatch(/not a\s+receipt/);
    expect(bytes).toContain(ESCPOS_CUT_PARTIAL[1]);
  });
});
