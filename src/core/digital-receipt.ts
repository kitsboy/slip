import { CURRENCIES } from './currencies';
import { formatFiat } from './money';
import type { Invoice } from './orders';

interface Price {
  minor: string;
  currency: string;
  rateMinorPerCoin?: string;
}

export function receiptPrice(i: Invoice): Price {
  return {
    minor: i.amountMinor.toString(), currency: i.currency,
    ...(i.rateMinorPerCoin && i.rateMinorPerCoin > 0n ? { rateMinorPerCoin: i.rateMinorPerCoin.toString() } : {}),
  };
}

function validPrice(p: Price): boolean {
  return typeof p.currency === 'string' && Object.hasOwn(CURRENCIES, p.currency) &&
    typeof p.minor === 'string' && /^\d{1,30}$/.test(p.minor) &&
    (p.rateMinorPerCoin === undefined || (typeof p.rateMinorPerCoin === 'string' && /^[1-9]\d{0,29}$/.test(p.rateMinorPerCoin)));
}

export function priceText(price: Price, coin: 'btc' | 'ltc'): string {
  if (!validPrice(price)) return 'Price unavailable';
  const fiat = (value: string) => formatFiat({ minor: BigInt(value), currency: price.currency });
  return fiat(price.minor) + (price.rateMinorPerCoin ? ` at ${fiat(price.rateMinorPerCoin)}/${coin.toUpperCase()}` : '');
}

export interface DigitalReceipt extends Price {
  version: 1;
  shop: string;
  reference: string;
  at: string;
  atoms: string;
  coin: 'btc' | 'ltc';
  network?: string;
  split?: {reference: string; atoms: string; coin: 'btc' | 'ltc'; network: string; address: string; status: string; price?: Price}[];
  address: string;
  status: string;
}
export function receiptLink(
  i: Invoice,
  shop: string,
  coin: 'btc' | 'ltc',
  base: string,
  demo: boolean,
  network = 'unknown',
  second?: {invoice: Invoice; coin: 'btc' | 'ltc'; network: string},
): string {
  const record: DigitalReceipt = {
    version: 1,
    shop: shop.slice(0, 120),
    reference: i.receiptNumber ?? i.id,
    at: i.confirmedAt ?? i.createdAt,
    atoms: i.amountAtoms.toString(),
    ...receiptPrice(i),
    coin,
    network,
    ...(second ? {split: [{
      reference: second.invoice.receiptNumber ?? second.invoice.id,
      atoms: second.invoice.amountAtoms.toString(), coin: second.coin, network: second.network,
      price: receiptPrice(second.invoice), address: second.invoice.address,
      status: demo || second.invoice.note === 'rehearsal' ? 'Simulated — no real payment' : second.invoice.manual ? 'Marked paid by merchant — not observed by slip' : second.invoice.status === 'complete' ? 'Payment observed by slip' : 'Payment not complete',
    }]} : {}),
    address: i.address,
    status:
      demo || i.note === 'rehearsal'
        ? 'Simulated — no real payment'
        : i.manual
          ? 'Marked paid by merchant — not observed by slip'
          : i.status === 'complete'
            ? 'Payment observed by slip'
            : 'Payment not complete',
  };
  const url = new URL(base);
  url.search = 'receipt=1';
  url.hash = 'receipt=' + encodeURIComponent(JSON.stringify(record));
  return url.toString();
}
export function readReceipt(hash: string): DigitalReceipt | null {
  try {
    const r = JSON.parse(decodeURIComponent(hash.replace(/^#receipt=/, ''))) as DigitalReceipt;
    if (r.network !== undefined && typeof r.network !== 'string') return null;
    if (r.split !== undefined && (!Array.isArray(r.split) || r.split.length !== 1 || !r.split.every(l => l && ['btc','ltc'].includes(l.coin) && ['reference','atoms','network','address','status'].every(k => typeof (l as unknown as Record<string,unknown>)[k] === 'string') && /^\d{1,30}$/.test(l.atoms)))) return null;
    if (
      r.version !== 1 ||
      !['btc', 'ltc'].includes(r.coin) ||
      !['shop', 'reference', 'at', 'atoms', 'minor', 'currency', 'address', 'status'].every(
        (k) => typeof (r as unknown as Record<string, unknown>)[k] === 'string',
      ) ||
      !/^\d{1,30}$/.test(r.atoms) ||
      !validPrice(r) || r.split?.some(leg => leg.price !== undefined && !validPrice(leg.price)) ||
      JSON.stringify(r).length > 4000
    )
      return null;
    return r;
  } catch {
    return null;
  }
}
