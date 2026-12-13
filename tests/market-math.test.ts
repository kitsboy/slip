// @vitest-environment jsdom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { readReceipt, receiptLink } from '../src/core/digital-receipt';
import { atomsToFiat, computeTotals, fiatToAtoms, parseFiat, parseRate } from '../src/core/money';
import { MARKET_URL, quoteText, readMarket } from '../src/core/providers/market';
import { priceSale } from '../src/ui/SaleRate';
import DigitalReceipt from '../src/ui/DigitalReceipt';

// Independent Python Decimal goldens, not live prices. ROUND_HALF_UP on provider quotes,
// added tax and inclusive net (tax = gross - net); ROUND_CEILING on each atom charge.
// The basket is 12,345 minor units. Each raw quote lands exactly on a half-minor tie.
const markets = [
  // code, raw quote, editable rate, minor/coin, bps, included tax, added tax, gross, atoms for 1 / basket / gross, receipt
  ['USD', 67321.005, '67321.01', 6732101n, 875n, 993n, 1080n, 13425n, 15n, 183376n, 199418n, '134.25 USD'],
  ['CAD', 92456.785, '92456.79', 9245679n, 1300n, 1420n, 1605n, 13950n, 11n, 133522n, 150882n, '139.50 CAD'],
  ['JPY', 10101010.5, '10101011', 10101011n, 1000n, 1122n, 1235n, 13580n, 10n, 122216n, 134442n, '13,580 JPY'],
  ['EUR', 61234.565, '61234.57', 6123457n, 1900n, 1971n, 2346n, 14691n, 17n, 201602n, 239914n, '146.91 EUR'],
  ['GBP', 53456.125, '53456.13', 5345613n, 2000n, 2057n, 2469n, 14814n, 19n, 230938n, 277125n, '148.14 GBP'],
  ['AUD', 102345.675, '102345.68', 10234568n, 1000n, 1122n, 1235n, 13580n, 10n, 120621n, 132688n, '135.80 AUD'],
] as const;

for (const [currency, raw, text, rate, rateBps, included, added, gross, one, basket, charge, printed] of markets) {
  describe(currency, () => {
    const yen = currency === 'JPY';
    const amount = parseFiat(yen ? '12345' : '123.45', currency);
    const lines = [{ unitMinor: amount.minor, priceCurrency: 'FIAT', quantity: 1n }] as const;
    const now = new Date('2026-01-01T00:00:00Z');

    it('locks the provider quote at the same scale as a typed rate', () => {
      const at = new Date();
      const last_updated_at = Math.floor(at.getTime() / 1000);
      const table = {
        bitcoin: { [currency.toLowerCase()]: raw, last_updated_at },
        litecoin: { [currency.toLowerCase()]: yen ? 12345 : 123.45, last_updated_at },
      };
      const quote = readMarket(table, 'btc', currency, MARKET_URL, at);
      expect(quote).toMatchObject({ currency, minorPerCoin: rate });
      expect(quoteText(quote)).toBe(text);
      expect(parseRate(quoteText(quote), currency)).toBe(rate);
      const ltc = readMarket(table, 'ltc', currency, MARKET_URL, at);
      expect(quoteText(ltc)).toBe(yen ? '12345' : '123.45');
      for (const [coin, snapshot, sats] of [['btc', quote, basket], ['ltc', ltc, 100_000_000n]] as const) {
        const market = { rate: quoteText(snapshot), quote: snapshot, manual: false, busy: false,
          error: null, setRate: () => undefined, refresh: () => undefined };
        expect(priceSale(market, currency, amount.minor, coin)).toMatchObject({
          currency, minor: 12345n, sats, rateMinorPerCoin: coin === 'btc' ? rate : 12345n,
          rateAt: snapshot.fetchedAt,
        });
      }
      expect(atomsToFiat(100_000_000n, quote.minorPerCoin, currency)).toEqual({ currency, minor: rate });
      expect(() => parseRate(text + (yen ? '.00' : '0'), currency)).toThrow();
    });

    it('charges the minimum whole atoms covering each price', () => {
      expect(amount.minor).toBe(12345n);
      for (const [minor, atoms] of [[1n, one], [12345n, basket], [gross, charge]] as const) {
        expect(fiatToAtoms({ currency, minor }, rate)).toBe(atoms);
        expect(atomsToFiat(atoms, rate, currency)).toEqual({ currency, minor });
        expect(atomsToFiat(atoms - 1n, rate, currency).minor).toBe(minor - 1n);
      }
    });

    it('does not add an atom at exact division or drop a tiny remainder', () => {
      const unit = parseFiat(yen ? '1' : '0.01', currency);
      for (const [divisor, expected] of [[9_999_999n, 11n], [10_000_000n, 10n], [10_000_001n, 10n], [100_000_001n, 1n]] as const) {
        expect(fiatToAtoms(unit, divisor)).toBe(expected);
      }
    });

    it('extracts included tax but adds exclusive tax exactly once', () => {
      for (const inclusive of [true, false]) {
        const total = inclusive ? 12345n : gross;
        expect(computeTotals({ currency, lines, tax: { rateBps, inclusive } })).toMatchObject({
          subtotalMinor: 12345n, taxMinor: inclusive ? included : added,
          totalMinor: total, roundedTotalMinor: total,
        });
      }
    });

    it('preserves the taxed charge and currency in the link and customer receipt', () => {
      const { totalMinor } = computeTotals({ currency, lines, tax: { rateBps, inclusive: false } });
      const link = receiptLink({
        id: 'sale', walletId: 'shop', walletLabel: 'Till', address: 'test', index: null,
        amountAtoms: fiatToAtoms({ currency, minor: totalMinor }, rate), amountMinor: totalMinor,
        currency, rateMinorPerCoin: rate, rateAt: now.toISOString(), lines: [],
        createdAt: now.toISOString(), expiresAt: '2026-01-01T00:15:00Z', status: 'awaiting',
        seenAt: null, confirmedAt: null, manual: false, note: '',
      }, 'Shop', 'btc', 'https://example.org/', true);
      const { hash } = new URL(link);
      expect(readReceipt(hash)).toMatchObject({ currency, minor: String(gross), atoms: String(charge), coin: 'btc' });
      const previous = location.href;
      try {
        history.replaceState(null, '', hash);
        const html = renderToStaticMarkup(createElement(DigitalReceipt));
        const groupedRate = text.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
        expect(html).toContain(`>${printed} at ${groupedRate} ${currency}/BTC<`);
        expect(html).toContain(`>${charge.toLocaleString('en')} sats<`);
      } finally {
        history.replaceState(null, '', previous);
      }
    });
  });
}
