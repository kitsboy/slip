import { useEffect, useState, useSyncExternalStore } from 'react';
import { marketQuote, MAX_MARKET_AGE, quoteText } from '../core/providers/market';
import { ageQuote, type RateQuote } from '../core/providers/rates';
import type { ShopSettings } from '../core/settings';
import { isDemo } from '../core/storage';
type MarketState = { quote: RateQuote | null; busy: boolean; error: string | null };
const blank: MarketState = { quote: null, busy: false, error: null };
function feed(coin: 'btc' | 'ltc', currency: string, endpoint: string) {
  let state = blank;
  const listeners = new Set<() => void>();
  const publish = (s: MarketState) => {
    state = s;
    listeners.forEach((fn) => fn());
  };
  let last = 0;
  function load(force = false) {
    if (state.busy || document.hidden) return;
    last = Date.now();
    publish({ ...state, busy: true, error: null });
    void marketQuote(coin, currency, endpoint, force)
      .then((quote) => publish({ quote, busy: false, error: null }))
      .catch(() => publish({ ...blank, error: 'No fresh quote. Retry or enter a checked price.' }));
  }
  function tick() {
    if (state.quote) {
      const q = ageQuote(state.quote, new Date());
      if (q.stale || Date.now() - Date.parse(q.fetchedAt) > MAX_MARKET_AGE * 1000)
        publish({ ...state, quote: null, error: 'Quote expired. Refresh before charging.' });
      else publish({ ...state, quote: q });
    }
    if (Date.now() - last >= 60000 || last > Date.now()) load();
  }
  let timer: number;
  const reconnect = () => load(true);
  return {
    get: () => state,
    refresh: () => load(true),
    subscribe: (fn: () => void) => {
      listeners.add(fn);
      if (listeners.size === 1) {
        tick();
        timer = window.setInterval(tick, 5000);
        document.addEventListener('visibilitychange', tick);
        window.addEventListener('online', reconnect);
      }
      return () => {
        listeners.delete(fn);
        if (!listeners.size) {
          clearInterval(timer);
          document.removeEventListener('visibilitychange', tick);
          window.removeEventListener('online', reconnect);
          last = 0;
          state = blank;
        }
      };
    },
  };
}
const feeds = new Map<string, ReturnType<typeof feed>>();
const off = { get: () => blank, subscribe: () => () => {}, refresh: () => {} };
export function useMarketRate(coin: 'btc' | 'ltc', settings: ShopSettings) {
  const { currency, autoRate } = settings;
  const endpoint = isDemo ? '' : settings.rateEndpoint;
  const mismatch=!!endpoint && coin!==(settings.rateCoin??'btc');
  const key = JSON.stringify([coin, currency, endpoint, autoRate,mismatch]);
  if (autoRate && !mismatch && !feeds.has(key)) feeds.set(key, feed(coin, currency, endpoint));
  const source = feeds.get(key) ?? off;
  const state = useSyncExternalStore(source.subscribe, source.get, () => blank);
  const [override, setOverride] = useState<{ key: string; text: string } | null>(null);
  useEffect(() => {
    setOverride(null);
  }, [key]);
  const manual = override?.key === key;
  const quote = manual ? null : state.quote;
  const rate = manual ? override.text : quote ? quoteText(quote) : '';
  return {
    rate,
    setRate: (text: string) => setOverride({ key, text }),
    quote,
    busy: !manual && state.busy,
    error: manual ? null : autoRate && mismatch?'Custom feed is for another coin. Use manual pricing or change Settings.':state.error,
    manual,
    refresh: () => {
      setOverride(null);
      source.refresh();
    },
  };
}
