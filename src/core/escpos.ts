/**
 * ESC/POS receipts for a 58 mm thermal printer, built in core so the bytes are testable.
 *
 * This file prints paper; it does not shorten the honesty. The status words are the same ones
 * the app ships (see `printReceipt` in the till and the status strings in
 * `digital-receipt.ts`): an observed payment says "Paid — seen on chain", a manual one says
 * "Marked paid by you" and then the longer "not observed by slip" line, and a rehearsal says so
 * in the largest letters on the paper.
 *
 * Charset: the stream selects **WPC1252 / Windows-1252 (ESC/POS code page 16)** with `ESC t 16`.
 * That page can render the em dash in the status labels and the usual Latin accents. Anything it
 * cannot render (emoji, CJK, rare punctuation) is transliterated to ASCII where a sensible
 * spelling exists and stripped otherwise, so an unfamiliar name prints as clean text rather than
 * mojibake. `asciiOnly` forces full ASCII for printers that ignore the code-page command.
 *
 * No floats touch the amount: `formatCoinAmount` works on BigInt atoms.
 */

import { formatCoinAmount } from './money';
import type { SaleRow } from './history';
import { priceText } from './digital-receipt';
import type { ShopSettings } from './settings';
import { escposRaster, type LogoRaster } from './logo';

/** ESC/POS code page 16 = WPC1252 (Windows-1252). */
export const ESCPOS_CODE_PAGE = 16;

/** ESC/POS QR code (model 2) as native printer commands — GS ( k. */
export function escposQr(bytes: readonly number[], text: string): number[] {
  const data = new TextEncoder().encode(text);
  if (data.length === 0 || data.length > 900) return [...bytes];
  const out = [...bytes];
  // model 2, module size 6, error correction M
  out.push(0x1d, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00);
  out.push(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, 0x06);
  out.push(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31);
  const len = data.length + 3;
  out.push(0x1d, 0x28, 0x6b, len & 0xff, (len >> 8) & 0xff, 0x31, 0x50, 0x30, ...data);
  out.push(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30);
  return out;
}

function codePageOf(opts: EscposOptions): number {
  return opts.codePage === 0 || opts.codePage === 2 ? opts.codePage : ESCPOS_CODE_PAGE;
}

/** 58 mm paper at Font A is 32 characters wide. */
export const ESCPOS_COLUMNS = 32;

/** `ESC @` — reset the printer to its power-on defaults. */
export const ESCPOS_INIT: readonly number[] = [0x1b, 0x40];

/** `GS V 1` — partial cut, one point left uncut. */
export const ESCPOS_CUT_PARTIAL: readonly number[] = [0x1d, 0x56, 0x01];

/**
 * The words the app already puts on a receipt. Kept here as constants so the paper path cannot
 * quietly drift from the screen path; the tests pin both an observed and a manual sale.
 */
export const RECEIPT_STATUS_LABEL = {
  observed: 'Paid — seen on chain',
  manual: 'Marked paid by you',
  rehearsal: 'REHEARSAL — nothing was charged',
  cancelled: 'Sale cancelled — no payment',
} as const;

/** The second, fuller sentence that keeps the badge honest. */
export const RECEIPT_STATUS_DETAIL = {
  observed: 'Payment observed by slip',
  manual: 'Marked paid by merchant — not observed by slip',
  rehearsal: 'Simulated — no real payment',
  cancelled: 'No payment was observed.',
} as const;

export interface EscposOptions {
  /** Characters per line. Defaults to 32, the width of 58 mm paper at Font A. */
  readonly columns?: number;
  /** Send the partial-cut command at the end. Defaults to true. */
  readonly cut?: boolean;
  /**
   * IANA zone for the date line, e.g. `Europe/Berlin`. Omitted means the machine's local zone,
   * which is what a till should use: the customer reads the clock on the wall, not UTC.
   */
  readonly timeZone?: string;
  /** Transliterate everything to printable ASCII. For printers that ignore `ESC t`. */
  readonly asciiOnly?: boolean;
  /** 1 for a normal slip, 2 to print the same slip twice (the second is headed COPY). */
  readonly copies?: number;
  /** Second or later print of the same sale — headed REPRINT so it never looks like the first. */
  readonly reprint?: boolean;
  /** ESC t character page: 16 WPC1252 (default), 0 CP437, 2 CP850. */
  readonly codePage?: number;
  /** Text to print as a QR code below the footer (a proof link or invoice). */
  readonly qrText?: string;
  /** Shop logo, already thresholded to one-bit dots by the page. */
  readonly logo?: LogoRaster;
  /** Print a blank tip line and a blank total line on a customer copy. */
  readonly tipLine?: boolean;
}

// ---------------------------------------------------------------------------
// Charset
// ---------------------------------------------------------------------------

/**
 * The part of CP1252 that is not Latin-1. Latin-1 bytes 0xA0–0xFF map to the same code point;
 * printable ASCII maps to itself. Everything else in 0x80–0x9F is listed here explicitly.
 */
const CP1252_SPECIAL: Readonly<Record<string, number>> = {
  '€': 0x80,
  '‚': 0x82,
  ƒ: 0x83,
  '„': 0x84,
  '…': 0x85,
  '†': 0x86,
  '‡': 0x87,
  ˆ: 0x88,
  '‰': 0x89,
  Š: 0x8a,
  '‹': 0x8b,
  Œ: 0x8c,
  Ž: 0x8e,
  '‘': 0x91,
  '’': 0x92,
  '“': 0x93,
  '”': 0x94,
  '•': 0x95,
  '–': 0x96,
  '—': 0x97,
  '˜': 0x98,
  '™': 0x99,
  š: 0x9a,
  '›': 0x9b,
  œ: 0x9c,
  ž: 0x9e,
  Ÿ: 0x9f,
};

/** Sensible ASCII spellings for letters and marks the page cannot hold. */
const TRANSLITERATE: Readonly<Record<string, string>> = {
  ß: 'ss',
  ẞ: 'SS',
  æ: 'ae',
  Æ: 'AE',
  ø: 'o',
  Ø: 'O',
  ł: 'l',
  Ł: 'L',
  đ: 'd',
  Đ: 'D',
  ð: 'd',
  Ð: 'D',
  þ: 'th',
  Þ: 'Th',
  ı: 'i',
  '—': '-',
  '–': '-',
  '‑': '-',
  '‒': '-',
  '−': '-',
  '…': '...',
  '‘': "'",
  '’': "'",
  '“': '"',
  '”': '"',
  '•': '*',
  '×': 'x',
  '÷': '/',
  '±': '+/-',
  '°': ' deg',
  '→': '->',
  '≤': '<=',
  '≥': '>=',
  '€': 'EUR',
  '£': 'GBP',
  '¥': 'JPY',
  '₿': 'BTC',
  '©': '(c)',
  '®': '(R)',
  '™': 'TM',
  '½': '1/2',
  '¼': '1/4',
  '¾': '3/4',
};

function isAsciiPrintable(ch: string): boolean {
  const cp = ch.codePointAt(0);
  return cp !== undefined && cp >= 0x20 && cp <= 0x7e;
}

function isCp1252(ch: string): boolean {
  const cp = ch.codePointAt(0);
  if (cp === undefined) return false;
  if (cp >= 0x20 && cp <= 0x7e) return true; // ASCII
  if (cp >= 0xa0 && cp <= 0xff) return true; // Latin-1 half of the page
  return CP1252_SPECIAL[ch] !== undefined;
}

/**
 * Turns arbitrary merchant/customer text into characters the selected page can actually print.
 * Accents are kept when the page has them; otherwise they are decomposed (`é` → `e`). Emoji and
 * scripts with no Latin spelling are removed, then runs of spaces are collapsed so a removed
 * glyph does not leave a hole in the name.
 */
function printable(text: string, asciiOnly: boolean): string {
  let out = '';
  for (const ch of text.normalize('NFC')) {
    if (ch === '\n' || ch === '\r' || ch === '\t') {
      out += ' ';
      continue;
    }
    if (asciiOnly ? isAsciiPrintable(ch) : isCp1252(ch)) {
      out += ch;
      continue;
    }
    const spelled = TRANSLITERATE[ch] ?? ch.normalize('NFD').replace(/\p{M}/gu, '');
    for (const part of spelled) {
      if (asciiOnly ? isAsciiPrintable(part) : isCp1252(part)) out += part;
    }
  }
  return out.replace(/ {2,}/g, ' ').trim();
}

/** Encodes a string already passed through `printable`. */
function encode(text: string): number[] {
  const bytes: number[] = [];
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    if (cp === undefined) continue;
    if (cp >= 0x20 && cp <= 0x7e) bytes.push(cp);
    else if (cp >= 0xa0 && cp <= 0xff) bytes.push(cp);
    else {
      const special = CP1252_SPECIAL[ch];
      if (special !== undefined) bytes.push(special);
    }
  }
  return bytes;
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

function clampColumns(columns: number | undefined): number {
  if (columns === undefined || !Number.isFinite(columns)) return ESCPOS_COLUMNS;
  return Math.min(48, Math.max(16, Math.floor(columns)));
}

/** Word wrap with a hard break for tokens longer than the line (addresses have no spaces). */
function wrap(text: string, columns: number): string[] {
  const words = text.split(' ').filter((w) => w.length > 0);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let line = '';
  const push = (value: string) => {
    if (value.length > 0) lines.push(value);
  };
  for (const word of words) {
    if (word.length > columns) {
      push(line);
      line = '';
      for (let i = 0; i < word.length; i += columns) push(word.slice(i, i + columns));
      continue;
    }
    if (line.length === 0) line = word;
    else if (line.length + 1 + word.length <= columns) line += ` ${word}`;
    else {
      push(line);
      line = word;
    }
  }
  push(line);
  return lines.length > 0 ? lines : [''];
}

function center(text: string, columns: number): string {
  if (text.length >= columns) return text;
  return ' '.repeat(Math.floor((columns - text.length) / 2)) + text;
}

/** `Label: value`, wrapped with a hanging indent so a long value lines up under itself. */
function field(label: string, value: string, columns: number): string[] {
  const prefix = `${label}: `;
  const width = Math.max(1, columns - prefix.length);
  return wrap(value, width).map((part, i) =>
    i === 0 ? prefix + part : ' '.repeat(prefix.length) + part,
  );
}

function statusOf(sale: SaleRow): { label: string; detail: string } {
  if (sale.note === 'rehearsal') {
    return { label: RECEIPT_STATUS_LABEL.rehearsal, detail: RECEIPT_STATUS_DETAIL.rehearsal };
  }
  if (sale.status === 'cancelled') {
    return { label: RECEIPT_STATUS_LABEL.cancelled, detail: RECEIPT_STATUS_DETAIL.cancelled };
  }
  if (sale.manual) {
    return { label: RECEIPT_STATUS_LABEL.manual, detail: RECEIPT_STATUS_DETAIL.manual };
  }
  return { label: RECEIPT_STATUS_LABEL.observed, detail: RECEIPT_STATUS_DETAIL.observed };
}

const RAIL_WORD: Readonly<Record<SaleRow['rail'], string>> = {
  onchain: 'on-chain',
  lightning: 'Lightning',
  manual: 'manual',
  other: 'other',
};

/** Local date and time, because the paper is read at the counter, not in UTC. */
function localStamp(iso: string, timeZone: string | undefined): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso.slice(0, 16).replace('T', ' ');
  const format = (zone: string | undefined) =>
    new Intl.DateTimeFormat('en-GB', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      ...(zone === undefined ? {} : { timeZone: zone }),
    }).formatToParts(at);
  let parts: Intl.DateTimeFormatPart[];
  let zone = timeZone;
  try {
    parts = format(timeZone);
  } catch {
    // An unknown IANA name must not stop a receipt; fall back to the machine's zone.
    parts = format(undefined);
    zone = undefined;
  }
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';
  const hour = get('hour') === '24' ? '00' : get('hour');
  const stamp = `${get('year')}-${get('month')}-${get('day')} ${hour}:${get('minute')}`;
  return `${stamp} (${zone ?? 'local'})`;
}

interface Rendered {
  /** Centred shop-name lines. */
  readonly heading: string[];
  /** Everything below the name, left aligned. */
  readonly body: string[];
}

function render(sale: SaleRow, settings: ShopSettings, opts: EscposOptions): Rendered {
  const columns = clampColumns(opts.columns);
  const asciiOnly = opts.asciiOnly === true;
  const clean = (value: string) => printable(value, asciiOnly);

  const name = clean(settings.businessName.trim() || 'slip');
  const heading = wrap(name, columns).map((line) => center(line, columns));

  const body: string[] = [];
  body.push('='.repeat(columns));
  body.push(...field('Receipt', clean(sale.receiptNumber ?? sale.id), columns));
  body.push(...field('Date', clean(localStamp(sale.at, opts.timeZone)), columns));
  if (sale.tableLabel) body.push(...field('Table', clean(sale.tableLabel), columns));
  if (sale.orderNote) body.push(...field('Note', clean(sale.orderNote), columns));
  body.push('-'.repeat(columns));

  if (sale.items && sale.items.length > 0) {
    for (const item of sale.items) {
      body.push(...wrap(clean(`${item.quantity} x ${item.name}`), columns));
      if (item.options.length > 0) body.push(...wrap(clean(`  ${item.options.join(', ')}`), columns));
      if (item.note) body.push(...wrap(clean(`  Note: ${item.note}`), columns));
      if (item.ageChecked) body.push(...wrap(clean('  ID checked'), columns));
    }
    body.push('-'.repeat(columns));
  }

  const amount = clean(formatCoinAmount(sale.atoms, sale.coin));
  for (const line of wrap(amount, columns)) body.push(center(line, columns));
  if (sale.price) body.push(...field('Asked', clean(priceText(sale.price, sale.coin)), columns));
  if (sale.refundedAtoms > 0n) {
    body.push(
      ...field('Refunded', clean(formatCoinAmount(sale.refundedAtoms, sale.coin)), columns),
    );
    body.push(...field('Net', clean(formatCoinAmount(sale.netAtoms, sale.coin)), columns));
  }

  body.push('-'.repeat(columns));
  const status = statusOf(sale);
  body.push(...wrap(clean(status.label), columns));
  body.push(...wrap(clean(status.detail), columns));

  body.push('-'.repeat(columns));
  body.push(...field('Wallet', clean(sale.walletLabel || 'not named'), columns));
  body.push(...field('Rail', RAIL_WORD[sale.rail], columns));
  if (sale.receiptNumber !== undefined && sale.receiptNumber !== sale.id) {
    // The id is the join key for the books; keep it when it is not the printed reference.
    body.push(...field('Sale id', clean(sale.id), columns));
  }

  body.push('-'.repeat(columns));
  const footer = clean(settings.receiptFooter.trim() || 'Thank you');
  body.push(...wrap(footer, columns));
  if (sale.receiptMessage) body.push(...wrap(clean(sale.receiptMessage), columns));
  body.push(...wrap('slip · watch-only · no keys, no server', columns));
  body.push('-'.repeat(columns));
  return { heading, body };
}

/**
 * The same receipt as plain text: no ESC/POS control bytes, same sanitised characters and the
 * same 32-column wrapping. Useful for a log, an email, or checking what the paper will say.
 */
export function escposText(
  sale: SaleRow,
  settings: ShopSettings,
  opts: EscposOptions = {},
): string {
  const { heading, body } = render(sale, settings, opts);
  return [...heading, ...body].join('\n') + '\n';
}

/**
 * A complete 58 mm ESC/POS byte stream: `ESC @`, `ESC t 16` (WPC1252), the receipt, and a
 * partial cut (`GS V 1`). Pure: the same sale, settings and options always produce the same
 * bytes.
 */
export function escposReceipt(
  sale: SaleRow,
  settings: ShopSettings,
  opts: EscposOptions = {},
): Uint8Array {
  const copies = opts.copies === 2 ? 2 : 1;
  const bytes: number[] = [];
  for (let copy = 0; copy < copies; copy += 1) {
    const { heading, body } = render(sale, settings, opts);
    bytes.push(...ESCPOS_INIT);
    bytes.push(0x1b, 0x74, codePageOf(opts)); // ESC t — select the chosen page

    bytes.push(0x1b, 0x61, 0x01); // ESC a 1 — centre
    if (opts.logo) {
      bytes.push(...escposRaster([], opts.logo), 0x0a);
    }
    if (opts.reprint) bytes.push(...encode('REPRINT — COPY'), 0x0a);
    if (copy === 1) bytes.push(...encode('COPY'), 0x0a);
    for (const line of heading) {
      bytes.push(...encode(line), 0x0a);
    }
    bytes.push(0x1b, 0x61, 0x00); // ESC a 0 — back to left

    for (const line of body) {
      bytes.push(...encode(line), 0x0a);
    }
    if (opts.tipLine) {
      bytes.push(...encode('Tip: ______________'), 0x0a);
      bytes.push(...encode('Total with tip: _____'), 0x0a);
    }

    bytes.push(0x0a, 0x0a);
    const withQr = escposQr(bytes, opts.qrText ?? '');
    if (opts.cut !== false) withQr.push(...ESCPOS_CUT_PARTIAL);
    bytes.length = 0;
    bytes.push(...withQr);
  }
  return Uint8Array.from(bytes);
}

/** ESC p 0 25 250 — kick the cash drawer wired to the printer's DK port. */
export const ESCPOS_DRAWER_KICK: Uint8Array = Uint8Array.from([0x1b, 0x70, 0x00, 0x19, 0xfa]);

/** A small alignment sheet: ruler, edge marks, and a block that exposes a skewed head. */
export function escposAlignment(columns = 32): Uint8Array {
  const cols = columns === 24 || columns === 48 ? columns : 32;
  const bytes: number[] = [...ESCPOS_INIT, 0x1b, 0x74, ESCPOS_CODE_PAGE, 0x1b, 0x61, 0x00];
  const push = (line: string) => {
    bytes.push(...encode(line), 0x0a);
  };
  push('ALIGNMENT TEST — not a sale');
  push('|' + '-'.repeat(cols - 2) + '|');
  for (let i = 1; i <= 9; i += 1) {
    const line = String(i).padEnd(cols - 1);
    push(line + '|');
  }
  push('|' + '-'.repeat(cols - 2) + '|');
  push('LEFT EDGE IS HERE');
  push('RIGHT EDGE IS HERE'.padStart(cols));
  push('If the box is slanted or cut off, adjust the paper roll.');
  bytes.push(0x0a, 0x0a, ...ESCPOS_CUT_PARTIAL);
  return Uint8Array.from(bytes);
}

/**
 * A short thermal sheet for something that is not a sale receipt — the day close, for the till
 * drawer. Centre shop name and title first, then left-aligned lines at the chosen width.
 */
export function escposSummary(
  settings: ShopSettings,
  title: string,
  lines: readonly string[],
  opts: EscposOptions = {},
): Uint8Array {
  const columns = clampColumns(opts.columns);
  const asciiOnly = opts.asciiOnly === true;
  const clean = (value: string) => printable(value, asciiOnly);
  const name = clean(settings.businessName.trim() || 'slip');
  const heading = [
    ...wrap(name, columns).map((line) => center(line, columns)),
    ...wrap(clean(title), columns).map((line) => center(line, columns)),
  ];
  const body: string[] = ['='.repeat(columns)];
  for (const line of lines) body.push(...wrap(clean(line), columns));
  body.push('-'.repeat(columns), ...wrap(clean('slip · watch-only · not a receipt'), columns));

  const bytes: number[] = [...ESCPOS_INIT, 0x1b, 0x74, codePageOf(opts)];
  bytes.push(0x1b, 0x61, 0x01);
  for (const line of heading) bytes.push(...encode(line), 0x0a);
  bytes.push(0x1b, 0x61, 0x00);
  for (const line of body) bytes.push(...encode(line), 0x0a);
  bytes.push(0x0a, 0x0a);
  const withQr = escposQr(bytes, opts.qrText ?? '');
  if (opts.cut !== false) withQr.push(...ESCPOS_CUT_PARTIAL);
  return Uint8Array.from(withQr);
}

interface TestBlock {
  readonly heading: string[];
  readonly body: string[];
}

function testBlock(settings: ShopSettings, opts: EscposOptions, copy: number): TestBlock {
  const columns = clampColumns(opts.columns);
  const asciiOnly = opts.asciiOnly === true;
  const clean = (value: string) => printable(value, asciiOnly);
  const name = clean(settings.businessName.trim() || 'slip');
  const copies = opts.copies === 2 ? 2 : 1;

  const heading = wrap(name, columns).map((line) => center(line, columns));
  const body: string[] = [
    '='.repeat(columns),
    ...wrap(clean(copy === 1 ? 'COPY — TEST SLIP — no sale' : 'TEST SLIP — no sale'), columns).map((line) =>
      center(line, columns),
    ),
    '='.repeat(columns),
    ...field('Date', clean(localStamp(new Date().toISOString(), opts.timeZone)), columns),
    ...field('Columns', String(columns), columns),
    ...field(
      'Page',
      asciiOnly
        ? 'ASCII only'
        : opts.codePage === 0
          ? 'CP437 (0)'
          : opts.codePage === 2
            ? 'CP850 (2)'
            : 'WPC1252 (16)',
      columns,
    ),
    ...field('Cut', opts.cut === false ? 'off' : 'partial', columns),
    ...field('Copies', String(copies), columns),
    '-'.repeat(columns),
    ...wrap(clean('If this reads cleanly, the printer is ready.'), columns),
    ...wrap(clean('A real receipt uses the same bytes.'), columns),
    '-'.repeat(columns),
    ...wrap(clean('slip · watch-only · no keys, no server'), columns),
    '-'.repeat(columns),
  ];
  return { heading, body };
}

/**
 * The test slip as plain text, for the on-screen preview. Same heading and body the bytes encode,
 * minus the control codes, so what you read is what the paper will say.
 */
export function escposTestText(settings: ShopSettings, opts: EscposOptions = {}): string {
  const copies = opts.copies === 2 ? 2 : 1;
  const blocks: string[] = [];
  for (let copy = 0; copy < copies; copy += 1) {
    const { heading, body } = testBlock(settings, opts, copy);
    blocks.push([...heading, ...body].join('\n'));
  }
  return `${blocks.join('\n\n')}\n`;
}

/**
 * A test slip: the shop name, the selected width and character page, and a clear line saying no
 * sale happened. It goes through the same renderer and control bytes as a real receipt, so if
 * this prints cleanly, the printer, cable and settings are the ones a sale will use.
 */
export function escposTestSlip(
  settings: ShopSettings,
  opts: EscposOptions = {},
): Uint8Array {
  const copies = opts.copies === 2 ? 2 : 1;
  const bytes: number[] = [];
  for (let copy = 0; copy < copies; copy += 1) {
    const { heading, body } = testBlock(settings, opts, copy);
    bytes.push(...ESCPOS_INIT);
    bytes.push(0x1b, 0x74, codePageOf(opts));
    bytes.push(0x1b, 0x61, 0x01);
    for (const line of heading) bytes.push(...encode(line), 0x0a);
    bytes.push(0x1b, 0x61, 0x00);
    for (const line of body) bytes.push(...encode(line), 0x0a);
    bytes.push(0x0a, 0x0a);
    if (opts.cut !== false) bytes.push(...ESCPOS_CUT_PARTIAL);
  }
  return Uint8Array.from(bytes);
}
