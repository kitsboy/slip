// @vitest-environment node — money maths needs no DOM; node keeps this run fast.
import { describe, expect, it } from 'vitest';

import { CURRENCIES, type CurrencyInfo } from '../src/core/currencies';
import {
  applyDiscount, atomsToFiat, changeDue, divRoundHalfUp, fiatToAtoms, formatFiat, isPaidEnough,
  minorUnitsOf, parseFiat, percent, roundToIncrement, shortfall, splitInclusiveTotal, taxOnNet,
} from '../src/core/money';

// Seeded harness (mulberry32): no dependency, and every failure names seed + case.
const BPS = 10_000n;
const SEED = 0x5eed_1e55;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const where = (i: number): string => `seed=0x${SEED.toString(16)} case=#${i}`;
const pick = <T,>(rng: () => number, items: readonly T[]): T => items[Math.floor(rng() * items.length)] as T;
const below = (rng: () => number, max: bigint): bigint => BigInt(Math.floor(rng() * Number(max)));

// An 8-decimal currency, so the crypto-style scale is fuzzed alongside ISO ones.
const XBT = 'XBT';
(CURRENCIES as Record<string, CurrencyInfo>)[XBT] = { code: XBT, name: 'Bitcoin (8dp fixture)', minorUnits: 8 };

const TAX_RATES = [0n, 1n, 250n, 725n, 875n, 1000n, 1900n, 2000n, 2500n, 5000n, 10_000n] as const;

// (1) splitInclusiveTotal: net + tax is exactly the total, never one unit off.
describe('splitInclusiveTotal: net + tax is exactly the total', () => {
  it('holds for every total and inclusive rate, with non-negative parts', () => {
    const rng = mulberry32(SEED);
    for (let i = 0; i < 400; i++) {
      const total = below(rng, 1_000_000n);
      const rateBps = pick(rng, TAX_RATES);
      const { net, tax } = splitInclusiveTotal(total, { rateBps, inclusive: true });
      const at = `${where(i)} total=${total} rateBps=${rateBps}`;
      expect(net + tax, at).toBe(total);
      expect(tax, at).toBe(total - net);
      expect(net >= 0n && tax >= 0n, at).toBe(true);
    }
  });

  it('derives net half-up and tax as the remainder, and tax tracks rate × net', () => {
    const rng = mulberry32(SEED ^ 0x11);
    for (let i = 0; i < 300; i++) {
      const total = below(rng, 500_000n);
      const rateBps = pick(rng, TAX_RATES);
      const { net, tax } = splitInclusiveTotal(total, { rateBps, inclusive: true });
      const at = `${where(i)} total=${total} rateBps=${rateBps} tax=${tax}`;
      expect(net, at).toBe(divRoundHalfUp(total * BPS, BPS + rateBps));
      expect(tax, at).toBe(total - divRoundHalfUp(total * BPS, BPS + rateBps));
      // Rounding the tax on its own instead differs by at most one unit (exact ties).
      const vsSelf = tax - divRoundHalfUp(total * rateBps, BPS + rateBps);
      expect(vsSelf <= 0n && vsSelf >= -1n, `${at} drift=${vsSelf}`).toBe(true);
      const vsNet = tax - percent(net, rateBps);
      expect(vsNet <= 1n && vsNet >= -1n, `${at} vs percent(net)=${percent(net, rateBps)}`).toBe(true);
    }
  });

  it('rounds the net half-up, so at an exact half the tax rounds down', () => {
    // 3 minor at 20% inclusive: net is exactly 2.5 → 3, leaving tax 0 where a
    // half-up tax (3 × 2000 / 12000 = 0.5) would say 1. Source semantics, pinned.
    expect(splitInclusiveTotal(3n, { rateBps: 2000n, inclusive: true })).toEqual({ net: 3n, tax: 0n });
    expect(splitInclusiveTotal(1000n, { rateBps: 875n, inclusive: true })).toEqual({ net: 920n, tax: 80n });
  });
});

// (2) taxOnNet agrees with percent, and with the split when inclusive.
describe('taxOnNet: exclusive tax is percent, inclusive tax is gross − net', () => {
  it('matches percent for exclusive rules and the split for inclusive ones', () => {
    const rng = mulberry32(SEED ^ 0x33);
    for (let i = 0; i < 200; i++) {
      const amount = below(rng, 1_000_000n);
      const rateBps = pick(rng, TAX_RATES);
      const at = `${where(i)} amount=${amount} rateBps=${rateBps}`;
      expect(taxOnNet(amount, { rateBps, inclusive: false }), at).toBe(percent(amount, rateBps));
      const rule = { rateBps, inclusive: true } as const;
      const tax = taxOnNet(amount, rule);
      const { net, tax: splitTax } = splitInclusiveTotal(amount, rule);
      expect(tax, at).toBe(splitTax);
      expect(net + tax, at).toBe(amount); // never charged twice
    }
    expect(percent(1n, 5000n)).toBe(1n); // 0.5 rounds up
    expect(percent(3n, 5000n)).toBe(2n); // 1.5 rounds up
    expect(percent(0n, 875n)).toBe(0n);
  });
});

// (3) fiat → atoms → fiat: never undercharges, never loses a minor unit.
describe('fiatToAtoms → atomsToFiat stays within one minor unit', () => {
  it.each(['USD', 'EUR', 'JPY', XBT])('round-trips %s at its own minor-unit count', (code) => {
    expect(minorUnitsOf(code)).toBeGreaterThanOrEqual(0);
    const rng = mulberry32(SEED ^ code.length);
    for (let i = 0; i < 150; i++) {
      const rate = 1n + below(rng, 100_000_000n); // up to 1e8 minor units per whole coin
      const minor = below(rng, 1_000_000_000n);
      const atoms = fiatToAtoms({ minor, currency: code }, rate);
      const back = atomsToFiat(atoms, rate, code);
      const at = `${where(i)} ${code} minor=${minor} rate=${rate} back=${back.minor}`;
      expect(back.currency, at).toBe(code);
      expect(back.minor >= minor, at).toBe(true);
      expect(back.minor - minor <= 1n, at).toBe(true);
      // Rounded up: the atoms are worth at least the fiat price, by < one rate unit.
      expect(atoms * rate >= minor * 100_000_000n, at).toBe(true);
      expect(atoms * rate - minor * 100_000_000n < rate, at).toBe(true);
    }
  });
});

// (4) parseFiat / formatFiat round-trip for generated decimal strings.
function decimalString(rng: () => number, decimals: number, wholeMax: bigint): string {
  const whole = below(rng, wholeMax).toString();
  if (decimals === 0) return whole;
  return `${whole}.${below(rng, 10n ** BigInt(decimals)).toString().padStart(decimals, '0')}`;
}

describe('parseFiat ↔ formatFiat round-trip', () => {
  it.each([['USD', 2], ['EUR', 2], ['JPY', 0], [XBT, 8]] as const)('preserves generated %s (%i dp) amounts', (code, decimals) => {
    expect(minorUnitsOf(code)).toBe(decimals);
    const rng = mulberry32(SEED ^ (decimals + 0x55));
    for (let i = 0; i < 100; i++) {
      const text = decimalString(rng, decimals, 10_000_000n);
      const parsed = parseFiat(text, code);
      const printed = formatFiat(parsed, 'en').replace(/,/g, '');
      const at = `${where(i)} ${code} input="${text}" printed="${printed}"`;
      expect(printed, at).toBe(`${text} ${code}`);
      expect(parseFiat(printed.slice(0, -code.length - 1), code).minor, at).toBe(parsed.minor);
    }
  });

});

// (5) applyDiscount stays inside [0, subtotal].
describe('applyDiscount never goes negative or above the base', () => {
  it('leaves 0 ≤ result ≤ subtotal for valid percent and fixed discounts', () => {
    const rng = mulberry32(SEED ^ 0x66);
    for (let i = 0; i < 300; i++) {
      const subtotal = below(rng, 1_000_000n);
      const bps = below(rng, 10_001n);
      const pctOut = applyDiscount(subtotal, { kind: 'percent', bps });
      const at = `${where(i)} subtotal=${subtotal} bps=${bps} out=${pctOut}`;
      expect(pctOut >= 0n && pctOut <= subtotal, at).toBe(true);
      expect(pctOut, at).toBe(subtotal - percent(subtotal, bps));
      const minor = below(rng, subtotal + 1n);
      const fixedOut = applyDiscount(subtotal, { kind: 'fixed', minor });
      const atFixed = `${where(i)} subtotal=${subtotal} fixed=${minor} out=${fixedOut}`;
      expect(fixedOut >= 0n && fixedOut <= subtotal, atFixed).toBe(true);
      expect(fixedOut, atFixed).toBe(subtotal - minor);
    }
    expect(() => applyDiscount(100n, { kind: 'fixed', minor: 101n })).toThrow(/larger than the subtotal/);
    expect(() => applyDiscount(100n, { kind: 'percent', bps: 20_000n })).toThrow(/larger than the subtotal/);
    expect(applyDiscount(100n, { kind: 'fixed', minor: 100n })).toBe(0n);
    // 100.01% of 100 rounds to exactly 100: still a free sale, not an error.
    expect(applyDiscount(100n, { kind: 'percent', bps: 10_001n })).toBe(0n);
  });
});

// (6) isPaidEnough: exact, tolerance edge, one unit short, any excess.
/** Smallest received amount that passes: ceil(expected × (1 − tolerance)). */
const payThreshold = (expected: bigint, toleranceBps: bigint): bigint =>
  (expected * (BPS - toleranceBps) + BPS - 1n) / BPS;

describe('isPaidEnough: boundary behaviour', () => {
  it('accepts exact, the exact edge and any excess; rejects one unit short', () => {
    const rng = mulberry32(SEED ^ 0x88);
    for (let i = 0; i < 200; i++) {
      const expected = below(rng, 1_000_000n);
      const toleranceBps = pick(rng, [0n, 1n, 50n, 100n, 250n, 500n]);
      const edge = payThreshold(expected, toleranceBps);
      const at = `${where(i)} expected=${expected} toleranceBps=${toleranceBps} edge=${edge}`;
      expect(isPaidEnough(expected, expected, toleranceBps), at).toBe(true);
      expect(isPaidEnough(expected, edge, toleranceBps), at).toBe(true);
      expect(isPaidEnough(expected, expected + below(rng, 1000n) + 1n, toleranceBps), at).toBe(true);
      if (edge > 0n) expect(isPaidEnough(expected, edge - 1n, toleranceBps), at).toBe(false);
      if (toleranceBps === 0n && expected > 0n) expect(isPaidEnough(expected, expected - 1n, 0n), at).toBe(false);
    }
    // 1% of 1,000,000: 990,000 passes, one unit less does not, a cent more does.
    expect(isPaidEnough(1_000_000n, 990_000n, 100n)).toBe(true);
    expect(isPaidEnough(1_000_000n, 989_999n, 100n)).toBe(false);
    expect(isPaidEnough(1_000_000n, 1_000_001n, 100n)).toBe(true);
    expect(isPaidEnough(0n, 0n, 0n)).toBe(true);
  });
});

// (7) changeDue / shortfall: non-negative, never NaN, exact complements.
describe('changeDue and shortfall are non-negative and complementary', () => {
  it('never returns a negative value, and the two never both fire', () => {
    const rng = mulberry32(SEED ^ 0x99);
    for (let i = 0; i < 300; i++) {
      const expected = below(rng, 1_000_000n);
      const received = below(rng, 1_000_000n);
      const change = changeDue(expected, received);
      const short = shortfall(expected, received);
      const at = `${where(i)} expected=${expected} received=${received}`;
      expect(change >= 0n && short >= 0n && typeof change === 'bigint', at).toBe(true);
      expect(change * short, at).toBe(0n); // at most one is non-zero, never NaN
      expect(change + short, at).toBe(expected > received ? expected - received : received - expected);
    }
  });
});

// (8) roundToIncrement: multiple of the increment, nearest one.
describe('roundToIncrement snaps to the nearest multiple', () => {
  it('returns a multiple within half an increment, and is idempotent', () => {
    const rng = mulberry32(SEED ^ 0xaa);
    for (const increment of [1n, 3n, 5n, 10n, 25n, 100n, 1000n]) {
      for (let i = 0; i < 150; i++) {
        const minor = below(rng, 1_000_000n);
        const out = roundToIncrement(minor, increment);
        const distance = out > minor ? out - minor : minor - out;
        const at = `${where(i)} minor=${minor} increment=${increment} out=${out}`;
        expect(out % increment, at).toBe(0n);
        expect(distance <= (increment + 1n) / 2n, at).toBe(true);
        expect(roundToIncrement(out, increment), at).toBe(out);
      }
    }
    expect(roundToIncrement(1234n, 5n)).toBe(1235n);
    expect(roundToIncrement(1232n, 5n)).toBe(1230n);
  });
});

// (9) divRoundHalfUp: exact halves round up, just-below halves stay down.
describe('divRoundHalfUp never slips off a .5 boundary', () => {
  it('rounds exact halves up and off-by-one neighbours to their own side', () => {
    expect(divRoundHalfUp(5n, 1n)).toBe(5n); // d === 1 has no fraction to round
    expect(divRoundHalfUp(1n, 2n)).toBe(1n); // 0.5 up
    expect(divRoundHalfUp(3n, 2n)).toBe(2n); // 1.5 up
    expect(divRoundHalfUp(-1n, 2n)).toBe(-1n); // -0.5 away from zero
    for (const d of [1n, 2n, 3n, 7n, 10n, 100n, 1000n]) {
      const den = 2n * d;
      for (let k = 0n; k <= 12n; k++) {
        const half = d * (2n * k + 1n); // half/den === k + 0.5 exactly
        const at = `d=${d} k=${k}`;
        expect(divRoundHalfUp(half, den), `${at} exact half`).toBe(k + 1n);
        expect(divRoundHalfUp(-half, den), `${at} negative half`).toBe(-(k + 1n));
        expect(divRoundHalfUp(half - 1n, den), `${at} just below`).toBe(k);
        expect(divRoundHalfUp(half + 1n, den), `${at} just above`).toBe(k + 1n);
        expect(divRoundHalfUp(-(half - 1n), den), `${at} negative below`).toBe(-k);
      }
    }
    // Random signed pairs stay within half a unit of the true quotient.
    const rng = mulberry32(SEED ^ 0xbb);
    for (let i = 0; i < 300; i++) {
      const n = below(rng, 10_000_000n) - 5_000_000n;
      const d = BigInt(Math.floor(rng() * 999) + 1);
      const q = divRoundHalfUp(n, d);
      const residual = 2n * n - 2n * q * d;
      const at = `${where(i)} n=${n} d=${d} q=${q}`;
      expect(residual <= d && residual >= -d, at).toBe(true);
    }
  });
});
