import { useMarketRate } from './useMarketRate';
import type { ShopSettings } from '../core/settings';
import { formatFiat } from '../core/money';
export default function MarketBar({ settings }: { settings: ShopSettings }) {
  const { quote, busy, error, refresh } = useMarketRate('btc', settings);
  const { currency, autoRate } = settings;
  return (
    <div
      data-market={quote ? 'current' : autoRate ? 'waiting' : 'manual'}
      data-quote-time={quote?.fetchedAt}
      data-price-minor={quote?.minorPerCoin.toString()}
      className="my-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent/40 bg-accent/5 px-3 py-2"
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-2">
          <strong className="text-accent">₿ BTC · {currency}</strong>
          <strong className="figure text-lg">
            {quote
              ? formatFiat({ minor: quote.minorPerCoin, currency })
              : busy
                ? 'Checking…'
                : autoRate
                  ? 'Price unavailable'
                  : 'Manual pricing'}
          </strong>
        </div>
        <div className="text-xs text-muted break-all">
          {quote
            ? `${quote.source} · ${new Date(quote.fetchedAt).toLocaleTimeString()} · ${quote.ageSeconds}s ago`
            : (error ?? 'Turn on “Fetch the rate for me” in Settings.')}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {autoRate && (
          <button
            type="button"
            className="min-h-12 px-2 text-sm font-semibold text-accent"
            disabled={busy}
            onClick={refresh}
          >
            {busy ? 'Checking…' : 'Refresh'}
          </button>
        )}
        <a className="inline-flex min-h-12 items-center px-2 text-sm underline" href="#settings">
          {autoRate ? 'Currency' : 'Price settings'}
        </a>
      </div>
    </div>
  );
}
