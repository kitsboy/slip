/** Cash tendered and change due, kept in integer minor units. */

export interface CashChange {
  readonly tenderedMinor: number;
  readonly totalMinor: number;
  readonly changeMinor: number;
  readonly shortMinor: number;
}

export function cashChange(tenderedMinor: number, totalMinor: number): CashChange {
  const tendered = Math.max(0, Math.round(tenderedMinor));
  const total = Math.max(0, Math.round(totalMinor));
  return {
    tenderedMinor: tendered,
    totalMinor: total,
    changeMinor: Math.max(0, tendered - total),
    shortMinor: Math.max(0, total - tendered),
  };
}

/** Round a total up to the next note/coin so the change is easy to hand back. */
export function nextRoundAmount(totalMinor: number, stepMinor: number): number {
  if (stepMinor <= 0) return totalMinor;
  const total = Math.max(0, Math.round(totalMinor));
  return Math.ceil(total / stepMinor) * stepMinor;
}

/** Common note sizes in minor units for a fiat currency, used as quick "cash given" buttons. */
export function quickTenderAmounts(totalMinor: number, currency: string): number[] {
  const steps = currency === 'CAD' || currency === 'USD' || currency === 'AUD' || currency === 'NZD'
    ? [500, 1000, 2000, 5000, 10000]
    : currency === 'EUR'
      ? [500, 1000, 2000, 5000, 10000, 20000]
      : [500, 1000, 2000, 5000];
  const exact = Math.round(totalMinor);
  const out = new Set<number>([exact]);
  for (const step of steps) {
    const rounded = nextRoundAmount(exact, step);
    if (rounded >= exact && out.size < 5) out.add(rounded);
  }
  return [...out].sort((a, b) => a - b);
}
