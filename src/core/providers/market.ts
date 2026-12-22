import {
  DEFAULT_RATE_ENDPOINTS,
  ageQuote,
  parsePriceResponse,
  type RateQuote,
  assertEndpointAllowed,
} from './rates';
import { minorUnitsOf } from '../money';
// Twenty currencies the public feeds actually quote, kept in one list so the request URL, the
// Settings menu and the docs cannot disagree. CoinGecko quotes every one; mempool.space and
// litecoinspace.org supply the fallback table for the ones they carry (USD, EUR, GBP, CAD,
// CHF, AUD, JPY, and for Litecoin most of the rest). Anything outside this list still works
// with manual pricing or a custom feed.
export const LIVE_CURRENCIES = [
  'USD',
  'CAD',
  'EUR',
  'GBP',
  'AUD',
  'JPY',
  'CHF',
  'NZD',
  'SEK',
  'NOK',
  'DKK',
  'PLN',
  'CZK',
  'HUF',
  'SGD',
  'HKD',
  'BRL',
  'MXN',
  'INR',
  'ZAR',
] as const;
export const MARKET_URL =
  'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,litecoin&vs_currencies=' +
  LIVE_CURRENCIES.map((c) => c.toLowerCase()).join(',') +
  '&include_last_updated_at=true';
export const PUBLIC_MARKETS = [MARKET_URL, DEFAULT_RATE_ENDPOINTS.btc, DEFAULT_RATE_ENDPOINTS.ltc];
/** Named in Settings and the manual so a merchant knows who learns their IP. */
export const PUBLIC_PRICE_SOURCES = [
  { host: 'api.coingecko.com', role: 'every listed currency, both coins' },
  { host: 'mempool.space', role: 'fallback for BTC in USD, EUR, GBP, CAD, CHF, AUD, JPY' },
  {
    host: 'litecoinspace.org',
    role: 'fallback for LTC in USD, EUR, GBP, AUD, JPY and 25 more currencies',
  },
] as const;
export const MAX_MARKET_AGE = 180;
type Coin = 'btc' | 'ltc';
export function quoteText(q: RateQuote) {
  const places = minorUnitsOf(q.currency);
  const s = q.minorPerCoin.toString().padStart(places + 1, '0');
  return places ? `${s.slice(0, -places)}.${s.slice(-places)}` : s;
}
export function readMarket(
  json: unknown,
  coin: Coin,
  currency: string,
  url: string,
  now = new Date(),
) {
  const flat = json as Record<string, unknown> | null;
  const gecko = url === MARKET_URL;
  const row = gecko
    ? (flat?.[coin === 'btc' ? 'bitcoin' : 'litecoin'] as Record<string, unknown> | undefined)
    : flat;
  const stamp = row?.[gecko ? 'last_updated_at' : 'time'];
  if (
    typeof stamp !== 'number' ||
    !Number.isSafeInteger(stamp) ||
    stamp <= 0 ||
    stamp > now.getTime() / 1000
  )
    throw Error('Price time missing or ahead of your clock.');
  const data = gecko ? { [currency]: row?.[currency.toLowerCase()] } : row;
  const q = ageQuote(
    parsePriceResponse(data, currency, new Date(stamp * 1000), new URL(url).hostname),
    now,
  );
  if (q.stale || now.getTime() - stamp * 1000 > MAX_MARKET_AGE * 1000)
    throw Error('The provider price is too old.');
  return { ...q, maxAgeSeconds: MAX_MARKET_AGE };
}
// One public table for every view, not one HTTP request per mounted form.
const tables = new Map<string, { at: number; data: Promise<unknown>; pending: boolean }>();
async function table(url: string, force: boolean) {
  assertEndpointAllowed(url);
  const prev = tables.get(url);
  if (
    prev &&
    (prev.pending || (!force && Date.now() - prev.at >= 0 && Date.now() - prev.at < 55000))
  )
    return prev.data;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6500);
  const data = fetch(url, {
    signal: ctrl.signal,
    credentials: 'omit',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
  }).then((res) => {
    if (!res.ok) throw Error('Price feed unavailable.');
    return res.json() as Promise<unknown>;
  });
  const entry = { at: Date.now(), data, pending: true };
  tables.set(url, entry);
  try {
    return await data;
  } catch (e) {
    tables.delete(url);
    throw e;
  } finally {
    entry.pending = false;
    clearTimeout(timer);
  }
}
export async function marketQuote(coin: Coin, currency: string, endpoint: string, force = false) {
  const fallback = DEFAULT_RATE_ENDPOINTS[coin];
  if(endpoint && PUBLIC_MARKETS.includes(endpoint) && endpoint!==MARKET_URL && endpoint!==fallback)throw Error('Wrong coin for this price service.');
  const urls = endpoint
    ? [endpoint]
    : (LIVE_CURRENCIES as readonly string[]).includes(currency)
      ? [MARKET_URL, fallback]
      : [fallback];
  for (const url of urls) {
    try {
      return readMarket(await table(url, force), coin, currency, url);
    } catch (e) {
      if (url === urls.at(-1)) throw e;
    }
  }
  throw Error('No current price.');
}
