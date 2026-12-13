import { useMarketRate } from './useMarketRate';
import { loadSettings, saveSettings, type ShopSettings } from '../core/settings';
import { store } from '../core/storage';
import { useState } from 'react';
import { formatFiat } from '../core/money';
export default function MarketBar({ settings }: { settings: ShopSettings }) {
  const { quote, busy, error, refresh } = useMarketRate('btc', settings);
  const { currency, autoRate } = settings;
  const [warning, setWarning] = useState('');
  function enable() {
    const current = loadSettings(store());
    if (
      current.warnings.length ||
      current.settings.rateEndpoint ||
      current.settings.currency !== currency
    ) {
      setWarning('Check your saved feed and currency in Settings first.');
      return;
    }
    saveSettings(store(), { ...current.settings, autoRate: true });
    setWarning('');
    window.dispatchEvent(new Event('slip:settings-changed'));
  }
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
        <div className="text-xs text-muted break-words">
          {quote
            ? `${quote.source} · ${new Date(quote.fetchedAt).toLocaleTimeString()} · ${quote.ageSeconds}s ago`
            : (error ??
              (autoRate
                ? 'Checking price…'
                : warning ||
                  (settings.rateEndpoint
                    ? 'Check your custom feed in Settings.'
                    : 'Online price services see your IP, not your wallet.')))}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {!autoRate && !settings.rateEndpoint && (
          <button type="button" className="btn btn-primary" onClick={enable}>
            Use live prices
          </button>
        )}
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
