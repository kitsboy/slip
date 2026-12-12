import { describe, expect, it } from 'vitest';
import { salesCsv } from '../src/core/history';
import type { SaleRow } from '../src/core/history';

const row = (over: Partial<SaleRow> & { id: string }): SaleRow => ({
  coin: 'btc',
  at: '2026-12-12T09:15:00.000Z',
  walletLabel: 'Front counter',
  rail: 'onchain',
  atoms: 25_000n,
  refundedAtoms: 0n,
  netAtoms: 25_000n,
  manual: false,
  note: '',
  receivedAtoms: 25_000n,
  overpaidAtoms: 0n,
  receiptNumber: '2026-12-12-001',
  status: 'complete',
  ...over,
});

/** Counts cells the way a spreadsheet does: a comma inside quotes is data, not a separator. */
const cells = (line: string) => {
  let n = 1;
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === ',' && !quoted) n += 1;
  }
  return n;
};

describe('the CSV the merchant imports', () => {
  it('every row has exactly as many cells as the header', () => {
    const csv = salesCsv([row({ id: 'a1' }), row({ id: 'a2', at: '2026-12-12T10:00:00.000Z' })]);
    const [header, ...lines] = csv.split('\n');
    expect(header).toBeDefined();
    const n = cells(header!);
    expect(n).toBe(16);
    for (const line of lines) expect(cells(line)).toBe(n);
  });

  it('writes the day and the position it advertises, instead of leaving two empty cells', () => {
    const csv = salesCsv([row({ id: 'a2', at: '2026-12-12T10:00:00.000Z' }), row({ id: 'a1' })]);
    const [, first, second] = csv.split('\n');
    // Out of order on purpose: the CSV sorts nothing, but the numbering still says who is first.
    expect(first!.endsWith('2026-12-12,2')).toBe(true);
    expect(second!.endsWith('2026-12-12,1')).toBe(true);
  });

  it('a single sale of the day is sale 1, not a blank', () => {
    const [, line] = salesCsv([row({ id: 'only' })]).split('\n');
    expect(line!.endsWith('2026-12-12,1')).toBe(true);
  });

  it('two sales in the same millisecond still get distinct, stable numbers', () => {
    const csv = salesCsv([row({ id: 'b1' }), row({ id: 'b0' })]);
    const [, first, second] = csv.split('\n');
    // Tie broken by id, so the file is reproducible rather than dependent on array order: b0 is
    // sale 1 and b1 is sale 2 no matter which row the export happened to walk first.
    expect(first!.endsWith(',2')).toBe(true);
    expect(second!.endsWith(',1')).toBe(true);
  });

  it('a cancelled sale is still numbered, because the sheet must account for it', () => {
    const [, line] = salesCsv([row({ id: 'c1', status: 'cancelled', atoms: 0n, netAtoms: 0n })]).split('\n');
    expect(line!.endsWith('2026-12-12,1')).toBe(true);
  });
});
