import { fiatToAtoms, formatFiat, parseRate } from '../core/money';
import { ageQuote, requireFresh } from '../core/providers/rates';
import { MAX_MARKET_AGE } from '../core/providers/market';
import type { Coin } from '../core/network';
import type { useMarketRate } from './useMarketRate';
import { c5 } from './classes';

type Market = ReturnType<typeof useMarketRate>;

/** Capture once at issue time. Neither settlement nor a re-render may reprice the QR. */
export function priceSale({ rate, manual, quote }: Market, currency: string, minor: bigint, coin: Coin = 'btc') {
  const now = new Date();
  if (!rate.trim()) throw new Error('Refresh the rate or enter one manually.');
  const rateMinorPerCoin = parseRate(rate, currency);
  if (!manual) {
    if (!quote || quote.currency !== currency || quote.minorPerCoin !== rateMinorPerCoin) {
      throw new Error('Refresh the rate for this currency or enter one manually.');
    }
    requireFresh(ageQuote(requireFresh(quote), now));
    if (now.getTime() - Date.parse(quote.fetchedAt) > MAX_MARKET_AGE * 1000) {
      throw new Error('Quote expired. Refresh before charging.');
    }
  }
  const source = manual ? 'Manual' : quote?.source;
  return {
    currency, minor, rateMinorPerCoin,
    sats: fiatToAtoms({ minor, currency }, rateMinorPerCoin),
    rateAt: !manual && quote ? quote.fetchedAt : now.toISOString(),
    description: `${formatFiat({ minor: rateMinorPerCoin, currency })} per ${coin.toUpperCase()} · ${source}`,
  } as const;
}

export function SaleRate({ id, currency, coin = 'btc', market, auto }: {
  id: string; currency: string; coin?: Coin; market: Market; auto: boolean;
}) {
  const { rate, setRate, quote, busy, error, refresh, manual } = market;
  return (
    <div>
      <label className="block" htmlFor={id}>
        <span className="eyebrow">Rate per 1 {coin.toUpperCase()} ({currency})</span>
        <input id={id} value={rate} onChange={(e) => setRate(e.target.value)}
          inputMode="decimal" placeholder="Enter rate" className={c5} />
      </label>
      <p role="status" className="mt-1 text-xs text-muted">
        {manual || !auto ? 'Manual rate' : quote ? `${quote.source} · ${quote.fetchedAt.slice(11, 16)} UTC` : 'Enter a rate manually or refresh.'}
        {error && <span className="text-warn"> {error}</span>}
      </p>
      {auto && <button type="button" className="btn btn-secondary mt-1" disabled={busy} onClick={() => void refresh()}>
        {busy ? 'Fetching rate…' : 'Refresh rate'}
      </button>}
    </div>
  );
}
