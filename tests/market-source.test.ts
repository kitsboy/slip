import { describe, it, expect } from 'vitest';
import { MARKET_URL, readMarket, quoteText } from '../src/core/providers/market';
import { ageQuote } from '../src/core/providers/rates';
const now = new Date('2026-01-01T00:00:00Z');
const stamp = now.getTime() / 1000;
const row = { usd: 47654.32, jpy: 6789123.6, last_updated_at: stamp };
describe('Market table handling', () => {
  it.each([undefined, 0, stamp - 181, stamp + 1, stamp * 1000, NaN])(
    'rejects invalid, expired or future time %s',
    (last_updated_at) => {
      expect(() =>
        readMarket({ bitcoin: { ...row, last_updated_at } }, 'btc', 'USD', MARKET_URL, now),
      ).toThrow();
    },
  );
  it('keeps provider time, refuses stale data even if just fetched and separates coins', () => {
    const data = {
      bitcoin: { ...row, last_updated_at: stamp - 179 },
      litecoin: { usd: 45.25, last_updated_at: stamp },
    };
    const btc = readMarket(data, 'btc', 'USD', MARKET_URL, now);
    expect(quoteText(btc)).toBe('47654.32');
    expect(ageQuote(btc, new Date(now.getTime() + 1001)).stale).toBe(true);
    expect(quoteText(readMarket(data, 'btc', 'JPY', MARKET_URL, now))).toBe('6789124');
    expect(quoteText(readMarket(data, 'ltc', 'USD', MARKET_URL, now))).toBe('45.25');
    expect(() => readMarket(data, 'ltc', 'JPY', MARKET_URL, now)).toThrow();
  });
  it('requires timestamps on custom feeds and will not borrow another currency', () => {
    const url = 'https://rates.example/prices';
    expect(() => readMarket({ USD: 50000 }, 'btc', 'USD', url, now)).toThrow();
    expect(() => readMarket({ USD: 50000, time: stamp }, 'btc', 'CAD', url, now)).toThrow();
    expect(quoteText(readMarket({ CAD: 70000, time: stamp }, 'btc', 'CAD', url, now))).toBe(
      '70000.00',
    );
  });
});
