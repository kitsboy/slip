/**
 * Refunds, tested at the counter's edge.
 *
 * slip cannot move money, so these tests hold two lines: the instruction must be exact enough for
 * a wallet to act on, and the record must never exceed what arrived. The last test is a sweep of
 * every sentence the module can print, because "sent" on a slip screen is the one word that would
 * turn a bookkeeping record into a claim the shop cannot prove.
 */

import { describe, expect, it } from 'vitest';
import {
  applyRefund,
  isPaidSale,
  receivedAtomsOf,
  refundBaseAtoms,
  refundRequest,
  refundStatus,
  remainingAtoms,
  type RefundRequest,
} from '../src/core/refund';
import type { SaleRow } from '../src/core/history';

const settings = { businessName: 'Front counter' };

const row = (over: Partial<SaleRow> = {}): SaleRow => ({
  id: 'inv_refund_1',
  receiptNumber: 'S-0007',
  status: 'complete',
  coin: 'btc',
  at: '2026-12-12T10:00:00.000Z',
  walletLabel: 'Counter wallet',
  rail: 'onchain',
  atoms: 120_000n,
  refundedAtoms: 0n,
  netAtoms: 120_000n,
  manual: false,
  note: '',
  receivedAtoms: 120_000n,
  overpaidAtoms: 0n,
  ...over,
});

const BTC_TO = { address: 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4' };
const LTC_TO = { address: 'ltc1qw508d6qejxtdg4y5r3zarvary0c5xw7kgmn4n9', coin: 'ltc' as const };

function wordsOf(request: RefundRequest): string {
  return [
    request.reference,
    request.amountText,
    request.memo,
    request.uri ?? '',
    request.uriNote ?? '',
    request.basisNote ?? '',
    request.instruction,
  ].join(' ');
}

function errorOf(fn: () => unknown): string {
  try {
    fn();
    return '';
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

describe('refundRequest', () => {
  it('builds the exact amount, coin and wallet link for a paid sale', () => {
    const request = refundRequest(row(), settings, BTC_TO);

    expect(request.atoms).toBe(120_000n);
    expect(request.coin).toBe('btc');
    expect(request.amountText).toBe('120,000 sats');
    expect(request.reference).toBe('S-0007');
    expect(request.memo).toBe('refund S-0007');
    expect(request.uri).toBe(
      'bitcoin:bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4?amount=0.0012&label=refund%20S-0007',
    );
    expect(request.manual).toBe(false);
    expect(request.basisNote).toBeNull();
    expect(request.status.state).toBe('owed');
  });

  it('flags a sale a human marked paid, and says slip did not watch it arrive', () => {
    const manual = refundRequest(row({ manual: true, receivedAtoms: null }), settings, BTC_TO);

    expect(manual.manual).toBe(true);
    expect(manual.basisNote).toBe('Marked paid by merchant — not observed by slip');
    expect(manual.uri).not.toBeNull();
    expect(manual.atoms).toBe(120_000n);
  });

  it('refuses a sale that was not actually paid, instead of asking for zero', () => {
    expect(() => refundRequest(row({ status: 'awaiting' }), settings, BTC_TO)).toThrow(
      /not paid \(awaiting\)/,
    );
    expect(() => refundRequest(row({ status: 'expired' }), settings, BTC_TO)).toThrow(/not paid/);
    expect(() => refundRequest(row({ status: 'cancelled' }), settings, BTC_TO)).toThrow(
      /not paid \(cancelled\)/,
    );
  });

  it('builds no link without a customer address, and says why', () => {
    const request = refundRequest(row(), settings);

    expect(request.uri).toBeNull();
    expect(request.uriNote).toMatch(/no customer address/);
    expect(request.atoms).toBe(120_000n);
    expect(request.instruction).toMatch(/slip never moves money itself/);
  });

  it('refuses a sale whose refund is already fully recorded', () => {
    const full = applyRefund(row(), 120_000n).sale;

    expect(() => refundRequest(full, settings, BTC_TO)).toThrow(/nothing remains to refund/);
  });

  it('refuses a destination address from the other chain', () => {
    expect(() => refundRequest(row(), settings, LTC_TO)).toThrow(/needs a Bitcoin address/);
  });

  it('speaks Litecoin in LTC and never borrows the word sats', () => {
    const request = refundRequest(row({ coin: 'ltc' }), settings, LTC_TO);

    expect(request.amountText).toBe('0.0012 LTC');
    expect(request.uri?.startsWith('litecoin:ltc1qw508d6qejxtdg4y5r3zarvary0c5xw7kgmn4n9')).toBe(
      true,
    );
    expect(request.uri).toContain('amount=0.0012');
    expect(wordsOf(request)).not.toMatch(/sats/);
  });
});

describe('applyRefund', () => {
  it('records a part of the sale and leaves the rest owed', () => {
    const before = row();
    const applied = applyRefund(before, 30_000n);

    expect(applied.appliedAtoms).toBe(30_000n);
    expect(applied.sale.refundedAtoms).toBe(30_000n);
    expect(applied.sale.netAtoms).toBe(90_000n);
    expect(applied.status.state).toBe('partly-recorded');
    expect(applied.status.label).toBe('Refund partly recorded');
    expect(applied.status.remainingAtoms).toBe(90_000n);
    // The row it was given is untouched; recording is a new value, not a mutation.
    expect(before.refundedAtoms).toBe(0n);
  });

  it('sums two partial refunds and lets the second complete the sale', () => {
    const first = applyRefund(row(), 60_000n);
    const second = applyRefund(first.sale, 60_000n);

    expect(second.sale.refundedAtoms).toBe(120_000n);
    expect(second.sale.netAtoms).toBe(0n);
    expect(second.status.state).toBe('fully-recorded');
    expect(second.status.remainingAtoms).toBe(0n);
    expect(remainingAtoms(second.sale)).toBe(0n);
  });

  it('refuses an over-refund and names the amount that was received', () => {
    expect(() => applyRefund(row(), 130_000n)).toThrow(/120,000 sats received/);
    // A refused attempt is a state too, and it changes nothing on the books.
    expect(refundStatus(row(), 130_000n).state).toBe('over-refund-refused');
    expect(refundStatus(row(), 130_000n).refusal).toMatch(/120,000 sats received/);
    expect(refundStatus(row(), 130_000n).label).toBe('Over-refund refused');
  });

  it('refuses a zero or negative refund', () => {
    expect(() => applyRefund(row(), 0n)).toThrow(/positive/);
    expect(() => applyRefund(row(), -1n)).toThrow(/positive/);
  });

  it('caps at what arrived when the sale was only partly covered', () => {
    const manual = row({ manual: true, receivedAtoms: 50_000n, atoms: 120_000n });
    const applied = applyRefund(manual, 50_000n);

    expect(applied.status.state).toBe('fully-recorded');
    expect(applied.sale.refundedAtoms).toBe(50_000n);
    expect(() => applyRefund(applied.sale, 1n)).toThrow(/50,000 sats received/);
    expect(refundBaseAtoms(manual)).toBe(50_000n);
  });

  it('lets a freshly checked figure lower the ceiling, never raise it', () => {
    const unchecked = row({ manual: true, receivedAtoms: null });

    expect(receivedAtomsOf(unchecked)).toBe(120_000n);
    expect(() => applyRefund(unchecked, 60_000n, { receivedAtoms: 40_000n })).toThrow(
      /40,000 sats received/,
    );
  });

  it('refuses to record against a sale that never paid', () => {
    expect(() => applyRefund(row({ status: 'awaiting' }), 1000n)).toThrow(/not paid/);
  });
});

describe('refundStatus', () => {
  it('derives the four recorded states plus the unpaid guard, as data', () => {
    const owed = refundStatus(row());
    const partly = refundStatus(applyRefund(row(), 30_000n).sale);
    const full = refundStatus(applyRefund(row(), 120_000n).sale);
    const refused = refundStatus(row(), 130_000n);
    const unpaid = refundStatus(row({ status: 'awaiting' }));

    expect([owed.state, owed.label]).toEqual(['owed', 'Refund owed']);
    expect([partly.state, partly.label]).toEqual(['partly-recorded', 'Refund partly recorded']);
    expect([full.state, full.label]).toEqual(['fully-recorded', 'Refund fully recorded']);
    expect([refused.state, refused.label]).toEqual(['over-refund-refused', 'Over-refund refused']);
    expect([unpaid.state, unpaid.label]).toEqual(['not-payable', 'Not refundable']);
    expect(isPaidSale(row({ status: 'complete', manual: true }))).toBe(true);
    expect(isPaidSale(row({ status: 'underpaid' }))).toBe(false);
  });

  it('never describes a refund as sent or paid back', () => {
    const partly = applyRefund(row(), 30_000n).sale;
    const full = applyRefund(row(), 120_000n).sale;
    const said = [
      refundStatus(row()).label,
      refundStatus(row()).detail,
      refundStatus(partly).label,
      refundStatus(partly).detail,
      refundStatus(full).label,
      refundStatus(full).detail,
      refundStatus(row(), 130_000n).label,
      refundStatus(row(), 130_000n).detail,
      String(refundStatus(row(), 130_000n).refusal),
      refundStatus(row({ status: 'awaiting' })).detail,
      wordsOf(refundRequest(row(), settings, BTC_TO)),
      wordsOf(refundRequest(row(), settings)),
      errorOf(() => refundRequest(row({ status: 'awaiting' }), settings, BTC_TO)),
      errorOf(() => refundRequest(full, settings, BTC_TO)),
      errorOf(() => applyRefund(row(), 0n)),
      errorOf(() => applyRefund(row(), 130_000n)),
    ].join(' ');

    expect(said).not.toMatch(/\bsent\b/i);
    expect(said).not.toMatch(/\bpaid back\b/i);
  });
});
