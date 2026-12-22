import { describe, expect, it } from 'vitest';
import { adoptDay, describeAdopt, describeMerge, exportDay, mergeDayBundles, readDayBundle } from '../src/core/handoff';
import { emptyLedger, fromWire, toWire } from '../src/core/ledger';
import type { Ledger } from '../src/core/ledger';
import type { Invoice } from '../src/core/orders';

const inv = (over: Partial<Invoice> & { id: string }): Invoice => ({
  walletId: 'w1',
  walletLabel: 'Front counter',
  address: 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu',
  index: 0,
  amountAtoms: 25_000n,
  amountMinor: 1500n,
  currency: 'CAD',
  rateMinorPerCoin: 6_000_000n,
  rateAt: '2026-12-12T09:00:00.000Z',
  lines: [],
  createdAt: '2026-12-12T09:15:00.000Z',
  expiresAt: '2026-12-12T09:30:00.000Z',
  status: 'complete',
  seenAt: '2026-12-12T09:16:00.000Z',
  confirmedAt: '2026-12-12T09:16:00.000Z',
  manual: false,
  note: '',
  receiptNumber: '2026-12-12-001',
  ...over,
});

const books = (...invoices: Invoice[]): Ledger => ({ ...emptyLedger(), invoices });

const DEVICE = 'Front counter phone';

describe('a day handoff is a file a phone can carry', () => {
  it('carries only the day it names', () => {
    const ledger = books(inv({ id: 'a1' }), inv({ id: 'a2', createdAt: '2026-12-11T22:00:00.000Z' }));
    const bundle = exportDay(ledger, '2026-12-12', DEVICE);
    expect(bundle.wire.invoices.map((i) => i.id)).toEqual(['a1']);
    expect(bundle.day).toBe('2026-12-12');
    expect(bundle.device).toBe(DEVICE);
  });

  it('survives JSON without losing a satoshi, because the wire holds atoms as text', () => {
    const only = inv({ id: 'big', amountAtoms: 2_100_000_000_000_000n });
    const text = JSON.stringify(exportDay(books(only), '2026-12-12', DEVICE));
    expect(() => JSON.parse(text)).not.toThrow();
    const back = fromWire(readDayBundle(text).wire);
    expect(back.invoices[0]!.amountAtoms).toBe(2_100_000_000_000_000n);
  });

  it('refuses a file that is not a handoff, a newer version, or a nameless day', () => {
    expect(() => readDayBundle('not json')).toThrow(/not a slip day handoff/);
    expect(() => readDayBundle('{}')).toThrow(/different version/);
    expect(() => readDayBundle(JSON.stringify({ v: 1, day: 'yesterday', wire: toWire(emptyLedger()) }))).toThrow(
      /does not name a day/,
    );
    expect(() => readDayBundle(JSON.stringify({ v: 1, day: '2026-12-12' }))).toThrow(/carries no sales/);
  });

  it('adopting a day adds what the second phone never saw', () => {
    const mine = books(inv({ id: 'a1' }));
    const bundle = readDayBundle(
      JSON.stringify(exportDay(books(inv({ id: 'a1' }), inv({ id: 'a2' })), '2026-12-12', DEVICE)),
    );
    const result = adoptDay(mine, bundle);
    expect(result.added).toBe(1);
    expect(result.agreed).toBe(1);
    expect(result.conflicts).toEqual([]);
    expect(result.ledger.invoices.map((i) => i.id).sort()).toEqual(['a1', 'a2']);
  });

  it('a sale both phones describe the same way is agreed, not duplicated', () => {
    const bundle = readDayBundle(JSON.stringify(exportDay(books(inv({ id: 'a1' })), '2026-12-12', DEVICE)));
    const result = adoptDay(books(inv({ id: 'a1' })), bundle);
    expect(result.ledger.invoices).toHaveLength(1);
    expect(result.agreed).toBe(1);
    expect(result.added).toBe(0);
  });

  it('a sale both phones describe differently is reported, never merged or overwritten', () => {
    const mine = books(inv({ id: 'a1', amountAtoms: 25_000n }));
    const bundle = readDayBundle(
      JSON.stringify(exportDay(books(inv({ id: 'a1', amountAtoms: 30_000n })), '2026-12-12', DEVICE)),
    );
    const result = adoptDay(mine, bundle);
    expect(result.conflicts).toEqual(['a1']);
    expect(result.added).toBe(0);
    // Local wins until a human resolves it: the sheet must not change under the merchant's hands.
    expect(result.ledger.invoices[0]!.amountAtoms).toBe(25_000n);
  });

  it('a manual confirmation and an observed payment are a conflict, not a match', () => {
    const mine = books(inv({ id: 'a1', manual: true, confirmedAt: null }));
    const bundle = readDayBundle(JSON.stringify(exportDay(books(inv({ id: 'a1' })), '2026-12-12', DEVICE)));
    expect(adoptDay(mine, bundle).conflicts).toEqual(['a1']);
  });

  it('a bundle row stamped on another day is skipped, because a day close is a day', () => {
    const wire = toWire(books(inv({ id: 'yesterday', createdAt: '2026-12-11T23:59:59.000Z' })));
    const bundle = readDayBundle(JSON.stringify({ v: 1, day: '2026-12-12', device: DEVICE, exportedAt: '', wire }));
    const result = adoptDay(books(), bundle);
    expect(result.foreignDays).toBe(1);
    expect(result.ledger.invoices).toHaveLength(0);
  });

  it('adopting an identical file twice changes nothing the second time', () => {
    const bundle = readDayBundle(
      JSON.stringify(exportDay(books(inv({ id: 'a1' }), inv({ id: 'a2' })), '2026-12-12', DEVICE)),
    );
    const once = adoptDay(books(), bundle);
    const twice = adoptDay(once.ledger, bundle);
    expect(twice.added).toBe(0);
    expect(twice.agreed).toBe(2);
    expect(twice.ledger.invoices).toHaveLength(2);
  });

  it('keeps the rest of the local books untouched — an adopt is not a restore', () => {
    const local = books(inv({ id: 'a1' }));
    local.items = [
      { id: 'it1', name: 'Espresso', priceMinor: 400n, atoms: 4000n, coin: 'btc' } as unknown as Ledger['items'][number],
    ];
    const bundle = readDayBundle(JSON.stringify(exportDay(books(inv({ id: 'a2' })), '2026-12-12', DEVICE)));
    const result = adoptDay(local, bundle);
    expect(result.ledger.items).toHaveLength(1);
    expect(result.ledger.invoices.map((i) => i.id).sort()).toEqual(['a1', 'a2']);
  });

  it('says out loud what it did, including the parts it refused', () => {
    const bundle = readDayBundle(JSON.stringify(exportDay(books(inv({ id: 'a2' })), '2026-12-12', DEVICE)));
    expect(describeAdopt(adoptDay(books(inv({ id: 'a1' })), bundle), DEVICE)).toContain(
      '1 sale added from Front counter phone',
    );
    const same = readDayBundle(JSON.stringify(exportDay(books(inv({ id: 'a1' })), '2026-12-12', DEVICE)));
    expect(describeAdopt(adoptDay(books(inv({ id: 'a1' })), same), DEVICE)).toContain('already here and identical');
  });

  it('never calls itself a sync', () => {
    const said = describeAdopt({ ledger: books(), added: 0, agreed: 0, conflicts: ['a1'], foreignDays: 0 }, DEVICE);
    expect(said).toMatch(/left alone/);
    expect(said).not.toMatch(/synced|synchronised|merged/i);
  });
});

describe('mergeDayBundles (multi-till close)', () => {
  const bundle = (ids: string[], device: string, day = '2026-12-12') =>
    readDayBundle(
      JSON.stringify(
        exportDay(
          books(...ids.map((id) => inv({ id, createdAt: `${day}T12:00:00.000Z` }))),
          day,
          device,
        ),
      ),
    );

  it('merges two independent tills into one day without losing either side', () => {
    const front = bundle(['f1'], 'Front till');
    const bar = bundle(['b1'], 'Bar till');
    const merged = mergeDayBundles(books(), [front, bar]);
    expect(merged.ledger.invoices.map((i) => i.id).sort()).toEqual(['b1', 'f1']);
    expect(merged.added).toBe(2);
    expect(merged.devices).toEqual(['Front till', 'Bar till']);
    expect(describeMerge(merged)).toContain('2 sales added from Front till, Bar till');
  });

  it('counts a sale both tills wrote once, and reports a disagreement rather than merging it', () => {
    const first = bundle(['shared', 'only-a'], 'Till A');
    const same = bundle(['shared'], 'Till B');
    const agreed = mergeDayBundles(books(), [first, same]);
    expect(agreed.ledger.invoices).toHaveLength(2);
    expect(agreed.agreed).toBe(1);
    expect(agreed.conflicts).toEqual([]);

    const different = readDayBundle(
      JSON.stringify(
        exportDay(
          books(
            inv({
              id: 'shared',
              amountAtoms: 99_000n,
              createdAt: '2026-12-12T12:00:00.000Z',
            }),
          ),
          '2026-12-12',
          'Till C',
        ),
      ),
    );
    const conflicted = mergeDayBundles(books(...[inv({ id: 'shared' })]), [different]);
    expect(conflicted.conflicts).toEqual(['shared']);
    expect(describeMerge(conflicted)).toMatch(/left alone/);
  });

  it('keeps days apart when a weekend of till files is merged', () => {
    const sat = bundle(['s1'], 'Front till', '2026-12-12');
    const sun = bundle(['u1'], 'Front till', '2026-12-13');
    const merged = mergeDayBundles(books(), [sat, sun]);
    expect(merged.ledger.invoices.map((i) => i.id).sort()).toEqual(['s1', 'u1']);
    expect(merged.foreignDays).toBe(0);
  });
});
