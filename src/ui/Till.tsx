import { c2, c4, c5, c6, c9, c14, c18, c19, c23, c24, c25, c26, c27 } from './classes';
/**
 * The till.
 *
 * Everything a sale needs, with the two rules that keep it honest baked in:
 *   - the address on screen comes from a RESERVED index, created with the invoice — not from
 *     whatever the last render happened to compute;
 *   - "paid" is never guessed. It is either observed through the explorer (and says whether
 *     it is mined or still in the mempool) or a human pressed "I have the money", which is
 *     recorded as manual and labelled as such.
 *
 * QR appears three times, deliberately: on the payment screen for the customer, on the
 * receipt as proof, and in the rent/subscription panel where a standing request is often
 * paid by someone standing in front of you.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createRepository,
  deriveForAccount,
  statusOf,
  type CounterAccount,
} from '../core/accounts';
import { sameInvoice, resolveInvoice } from '../core/orders';
import ReceiptHandoff from './ReceiptHandoff';
import { paymentGuidance } from '../core/selling-guidance';
import { receiptLink } from '../core/digital-receipt';
import { createLedger, type LedgerRepository } from '../core/ledger';
import { toRow } from '../core/history';
import { escposReceipt, ESCPOS_DRAWER_KICK } from '../core/escpos';
import { logAudit } from '../core/audit';
import { logoRasterFromDataUrl } from './logo-image';
import { sendEscposBytes, usbSerialSupported } from '../core/escpos-serial';
import {
  applyStatus,
  burnInvoiceIndex,
  completeIfConfirmed,
  createInvoice,
  markManualPaid,
  overpaidBy,
  statusFromObservation,
  type Invoice,
} from '../core/orders';
import {
  TEMPLATES,
  categories,
  searchItems,
  templateItems,
  type CatalogItem,
} from '../core/catalog';
import {
  applyDiscount,
  computeTotals,
  fiatToAtoms,
  formatCoinAmount,
  formatFiat,
  formatSats,
  minorUnitsOf,
  parseFiat,
} from '../core/money';
import { loadSettings } from '../core/settings';
import { fetchAddressActivity, targetFor } from '../core/providers/esplora';
import { paymentUri, renderQrSvg } from '../core/qr';
import { cancelInvoice, takingsToday } from '../core/orders';
import { formatProof, type ReceiptProof } from '../core/proof';
import { SaleRate,priceSale } from './SaleRate';
import { useMarketRate } from './useMarketRate';
import { ageQuote, type RateQuote } from '../core/providers/rates';
import { MAX_MARKET_AGE } from '../core/providers/market';
import { publishToDisplay, openCustomerDisplay } from './CustomerDisplay';
import {
  closeTab,
  park,
  repeatable,
  tabLabel,
  tabSubtotalMinor,
  toTabLine,
  type ParkedTab,
  type RepeatSale,
} from '../core/tabs';
import FreshnessRing from './FreshnessRing';
import Explain from './Explain';

import { openPrintable } from './print';
import { paymentLabel } from '../core/brand';
import { registerDemoSale } from '../demo/fakeExplorer';
import { isDemo } from '../core/storage';
import Badge from './Badge';
import { isCompareStopped } from '../core/compare-stop';
import { resumeOpenSale } from '../core/resume-sale';
import { shortcutAllowed } from '../core/digit-guard';
import AddressText from './AddressText';
import { store as appStore, rememberRecoverySale } from '../core/storage';
import { isQuotaError, isWriteFailed } from '../core/save-state';
import AwaitingStrip from './AwaitingStrip';
import OpenTill, { type OpenShift } from './OpenTill';
import ScanToCart from './ScanToCart';
import InfoVideo from './InfoVideo';
import AmountPad from './AmountPad';
import Failure from './Failure';
import ItemMark from './Mark';
import { announceOnce, cueForTransition, primeAudio } from '../core/sound';
import { t } from '../core/i18n';
import { closingNudge, dailyTargetProgress } from '../core/nudge';
import { dayFingerprint } from '../core/day-close';
import { kitchenTicketHtml } from '../core/kitchen';
import { cashChange, quickTenderAmounts } from '../core/cash';
import ManagerGate from './ManagerGate';

interface CartLine {
  /** Stable per-line key: the same item with different choices stays two lines. */
  readonly key: string;
  readonly item: CatalogItem;
  quantity: number;
  readonly options: readonly string[];
  readonly optionDeltaMinor: bigint;
  readonly overrideMinor?: bigint;
  readonly discount?: { kind: 'percent'; bps: bigint } | { kind: 'fixed'; minor: bigint };
  readonly note?: string;
  readonly ageChecked?: boolean;
}

const POLL_MS = 10_000;

function expired(quote: RateQuote, now: Date): boolean {
  return quote.stale || ageQuote(quote, now).stale ||
    now.getTime() - Date.parse(quote.fetchedAt) > MAX_MARKET_AGE * 1000;
}

/** Parked sales and the last completed one, both local to this device. */
const TABS_KEY = 'slip.tabs.v1';
type TillTab = ParkedTab & { currency?: string };
type TillSale = RepeatSale & { currency?: string };
const LAST_SALE_KEY = 'slip.lastSale.v1';

function qrSvg(text: string, scale = 8): string {
  return renderQrSvg(text, { scale, margin: 4 });
}

export default function Till() {
  const [settings, setSettings] = useState(() => loadSettings(appStore()).settings);
  const [wallets, setWallets] = useState<CounterAccount[]>([]);
  const [walletId, setWalletId] = useState<string>('');
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [category, setCategory] = useState<string>('All');
  const [query, setQuery] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [optionPick, setOptionPick] = useState<CatalogItem | null>(null);
  const [optionChoice, setOptionChoice] = useState<Record<string, boolean>>({});
  const [agePrompt, setAgePrompt] = useState<{
    item: CatalogItem;
    options: readonly string[];
    delta: bigint;
  } | null>(null);
  const [tableLabel, setTableLabel] = useState('');
  const [orderNote, setOrderNote] = useState('');
  const [receiptMessage, setReceiptMessage] = useState('');
  const [cashGiven, setCashGiven] = useState('');
  const [editLineKey, setEditLineKey] = useState<string | null>(null);
  const [editNote, setEditNote] = useState('');
  const [editPreviewPrice, setEditPreviewPrice] = useState('');
  const [editPercent, setEditPercent] = useState('');
  const [editFixed, setEditFixed] = useState('');
  const [managerAction, setManagerAction] = useState<null | (() => void)>(null);
  const [managerTitle, setManagerTitle] = useState('Manager approval');
  const [editReason, setEditReason] = useState('Change a saved line');
  const [custom, setCustom] = useState('');
  const [tipJar, setTipJar] = useState(false);
  const [busyCounter, setBusyCounter] = useState(() => appStore().getItem('slip.busy-counter.v1') === '1');
  function toggleBusyCounter() {
    try {
      appStore().setItem('slip.busy-counter.v1', busyCounter ? '0' : '1');
      setBusyCounter(!busyCounter);
    } catch { setStatus('Could not remember counter mode. Resolve the device save warning.'); }
  }
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [receipt, setReceipt] = useState<Invoice | null>(null);
  const [status, setStatus] = useState<string>('');
  const [notice, setNotice] = useState('');
  const [compareStopped, setCompareStoppedFlag] = useState(() => isCompareStopped());
  useEffect(() => {
    const sync = () => setCompareStoppedFlag(isCompareStopped());
    window.addEventListener('slip:compare-stop', sync);
    return () => window.removeEventListener('slip:compare-stop', sync);
  }, []);
  const [online, setOnline] = useState(navigator.onLine);
  /**
   * Print the receipt by itself, once, when money is seen and the shop asked for it.
   *
   * Three rules, because paper is real: it never fires for a rehearsal; it fires once per receipt
   * (a re-render must not spend a second roll); and it prints the receipt view as it stands, so the
   * claim on the paper is the claim slip actually observed — "seen on chain", "marked paid by you",
   * or "simulated". With Chrome's `--kiosk-printing` the print view is silent; anywhere else the
   * browser shows its dialog, and the button on the receipt is still the way that always works.
   */
  const autoPrinted = useRef<string | null>(null);
  useEffect(() => {
    if (!receipt || !settings.printWhenPaid) return;
    if (receipt.note === 'rehearsal') return;
    if (autoPrinted.current === receipt.id) return;
    autoPrinted.current = receipt.id;
    // One painted frame first: the print view snapshots the page, and a snapshot taken in the same
    // tick as the state change prints the payment screen instead of the receipt.
    const timer = setTimeout(() => {
      try {
        window.print();
      } catch {
        /* the browser refused the print view; nothing is lost, the receipt's button remains */
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [receipt, settings.printWhenPaid]);
  const [staffId, setStaffId] = useState<string>('');
  const [proof, setProof] = useState<ReceiptProof | null>(null);
  const ledger = useMemo<LedgerRepository>(() => createLedger(appStore()), []);
  const [thermalNote, setThermalNote] = useState<string | null>(null);
  const printedThermal = useRef<Set<string>>(new Set());
  const autoUsbPrinted = useRef<string | null>(null);
  const printThermalReceipt = useCallback(async () => {
    if (!receipt) return;
    if (!usbSerialSupported()) {
      setThermalNote('This browser cannot open a USB printer. Use Print receipt instead.');
      return;
    }
    try {
      const receiptCoin = wallets.find((w) => w.id === receipt.walletId)?.coin ?? 'btc';
      const row = toRow(receipt, ledger.load().refunds, receiptCoin);
      const reprint = printedThermal.current.has(receipt.id);
      const logo = settings.logoDataUrl
        ? await logoRasterFromDataUrl(settings.logoDataUrl, 256).catch(() => null)
        : null;
      const receiptBytes = escposReceipt(row, settings, {
        columns: settings.escposColumns,
        asciiOnly: settings.escposAsciiOnly,
        cut: settings.escposCut,
        copies: settings.escposCopies,
        reprint,
        logo: logo ?? undefined,
        tipLine: settings.escposCopies === 2,
        qrText: `Receipt ${row.receiptNumber ?? row.id} | sale ${row.id} | slip.giveabit.io/#verify`,
      });
      const bytes = settings.escposDrawer
        ? Uint8Array.from([...receiptBytes, ...ESCPOS_DRAWER_KICK])
        : receiptBytes;
      setThermalNote('Sending to the USB printer…');
      await sendEscposBytes(bytes);
      printedThermal.current.add(receipt.id);
      setThermalNote(
        reprint
          ? 'Reprint sent over USB — headed REPRINT. Check the paper.'
          : 'Receipt sent over USB. Check the paper.',
      );
    } catch (e) {
      setThermalNote(e instanceof Error ? `USB printing stopped: ${e.message}` : 'USB printing stopped.');
    }
  }, [receipt, ledger, settings, wallets]);
  // "Print paid sales on USB by itself" — only on a browser that can reach the printer, never a rehearsal.
  useEffect(() => {
    if (!receipt || !settings.usbPrintWhenPaid || !usbSerialSupported()) return;
    if (receipt.note === 'rehearsal' || autoUsbPrinted.current === receipt.id) return;
    autoUsbPrinted.current = receipt.id;
    void printThermalReceipt();
  }, [receipt, settings.usbPrintWhenPaid, printThermalReceipt]);
  /** A split sale's second leg: its own address, its own QR, its own status. */
  const [leg2, setLeg2] = useState<Invoice | null>(null);
  const [bigLeg, setBigLeg] = useState<1 | 2 | null>(null);
  const [split, setSplit] = useState(false);
  const [splitWalletId, setSplitWalletId] = useState('');
  const [splitPercent, setSplitPercent] = useState('50');
  const [sweepNote, setSweepNote] = useState<string>('');
  // When the till last looked. Shown on the payment screen: visible watching is the difference
  // between trust and "is it working?" — and it is a timestamp of a real request, not decoration.
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const [, setTick] = useState(0);
  /** Open sales, for the strip above the counter. Refreshed with the rest of the ledger. */
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  /** The shift, derived from the hashed log — never from a second store of its own. */
  const [shift, setShift] = useState<OpenShift | null>(null);
  const [shiftBusy, setShiftBusy] = useState(false);
  const [shiftError, setShiftError] = useState<string | null>(null);
  const [tabs, setTabs] = useState<TillTab[]>(() => {
    try {
      return JSON.parse(appStore().getItem(TABS_KEY) ?? '[]') as TillTab[];
    } catch {
      return [];
    }
  });
  const [lastSale, setLastSale] = useState<TillSale | null>(() => {
    try {
      return JSON.parse(appStore().getItem(LAST_SALE_KEY) ?? 'null') as TillSale | null;
    } catch {
      return null;
    }
  });
  const poller = useRef<number | null>(null);
  const focusSearch = useRef(false);

  // Up to six things this shop sold recently, one tap each — no search while a queue waits.
  const recentItems = useMemo(() => {
    const seen: string[] = [];
    for (const inv of ledger.load().invoices) {
      if (inv.status !== 'complete') continue;
      for (const line of inv.lines) if (!seen.includes(line.name)) seen.push(line.name);
      if (seen.length >= 12) break;
    }
    return seen
      .map((name) => items.find((item) => item.name === name))
      .filter((item): item is CatalogItem => Boolean(item))
      .slice(0, 6);
  }, [items, ledger, receipt]);
  // Up to eight pinned favourites from Settings, in the order the owner pinned them.
  const favouriteItems = useMemo(
    () =>
      settings.favouriteItemIds
        .map((id) => items.find((item) => item.id === id && item.active !== false))
        .filter((item): item is CatalogItem => Boolean(item))
        .slice(0, 8),
    [items, settings.favouriteItemIds],
  );
  const firstSaleToday = useMemo(() => {
    const localDay = new Date().toLocaleDateString('en-CA');
    return !ledger.load().invoices.some((inv) => inv.status === 'complete' && inv.createdAt.slice(0, 10) === localDay);
  }, [receipt, ledger]);
  const wallet = wallets.find((w) => w.id === walletId) ?? null;

  const payee = tipJar && staffId ? wallets.find((w) => w.id === staffId) : wallet;
  const coin = payee?.coin ?? wallet?.coin ?? 'btc';
  const coinName = coin === 'ltc' ? 'Litecoin' : 'Bitcoin';
  const { rate, setRate, quote, busy: rateBusy, error: rateFailed, refresh, manual } = useMarketRate(coin, settings);
  const market = manual ? null : quote;
  const stale = market && expired(market, new Date());
  const rateMinor = parseFiatSafe(rate, settings.currency);
  const validRate = rateMinor !== null && rateMinor > 0n && (manual ||
    (market && !stale && market.currency === settings.currency && market.minorPerCoin === rateMinor));
  // Expire the preview even when the counter is idle. Recheck on the press too (sleeping tabs).
  useEffect(() => {
    if (!market || stale || invoice) return;
    const delay = Date.parse(market.fetchedAt) + MAX_MARKET_AGE * 1000 + 1 - Date.now();
    const timer = window.setTimeout(() => setTick(n => n + 1), Math.max(0, delay));
    return () => window.clearTimeout(timer);
  }, [market, stale, invoice]);

  /** The coin a given wallet takes, falling back to the counter's own wallet. */
  const coinOf = (id?: string) => wallets.find((w) => w.id === id)?.coin ?? wallet?.coin ?? 'btc';

  const reload = useCallback(() => {
    const accounts = createRepository(appStore()).load().accounts;
    setWallets(accounts);
    setWalletId((current) => current || (accounts.find((a) => statusOf(a) === 'ready')?.id ?? ''));
    const l = ledger.load();
    setItems(l.items);
    setInvoices(l.invoices);
  }, [ledger]);

  /**
   * The till is open when the last event for the active counter today is `open` or `handoff`.
   * Derived from the hashed log rather than kept beside it: a second copy of "is the till open"
   * is a second thing that can disagree with the books.
   */
  const loadShift = useCallback(() => {
    const repo = createRepository(appStore());
    const account = repo.active();
    if (!account) {
      setShift(null);
      return;
    }
    const log = repo.shifts();
    const today = new Date().toISOString().slice(0, 10);
    const events = log.events.filter(
      (e) => e.accountId === account.id && e.at.slice(0, 10) === today,
    );
    const last = events[events.length - 1];
    if (!last || (last.kind !== 'open' && last.kind !== 'handoff')) {
      setShift(null);
      return;
    }
    const counted = last.detail?.match(/float\s+(\d+)/i)?.[1];
    setShift({
      staff: last.staff ?? 'unassigned',
      since: last.at,
      floatMinor: counted ? BigInt(counted) : null,
    });
  }, []);

  useEffect(() => {
    loadShift();
    const onChanged = () => loadShift();
    window.addEventListener('slip:data-changed', onChanged);
    return () => window.removeEventListener('slip:data-changed', onChanged);
  }, [loadShift]);

  useEffect(() => {
    reload();
    const onChange = () => reload();
    const onSettings = () => {
      const next = loadSettings(appStore()).settings;
      if (next.currency !== settings.currency) {
        // Catalog prices are unlabelled minor units. Never reinterpret an open cart as a new currency.
        setCart([]);
        setCustom('');
        setUndone(null);
        setPadOpen(false);
        setStatus(`Currency changed to ${next.currency}. Cart cleared. Check item prices before selling; they are not converted.`);
      }
      setSettings(next);
    };
    window.addEventListener('slip:settings-changed', onSettings);
    window.addEventListener('slip:data-changed', onChange);
    const onNet = () => setOnline(navigator.onLine);
    window.addEventListener('online', onNet);
    window.addEventListener('offline', onNet);
    return () => {
      window.removeEventListener('slip:data-changed', onChange);
      window.removeEventListener('slip:settings-changed', onSettings);
      window.removeEventListener('online', onNet);
      window.removeEventListener('offline', onNet);
    };
  }, [reload, settings.currency]);

  function invoiceCoin(i: Invoice): 'btc' | 'ltc' {
    return createRepository(appStore()).load().accounts.find(a => a.id === i.walletId)?.coin ?? 'btc';
  }
  function invoiceNetwork(i: Invoice): string {
    return createRepository(appStore()).load().accounts.find(a => a.id === i.walletId)?.networkId ?? 'unknown';
  }
  // A reload used to forget the sale. The books still hold it, and the strip above the
  // till is how it is reopened. Opening the pay screen here hid the till, so the page
  // had no counter. The customer screen still gets the same code back.
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current) return;
    resumed.current = true;
    const found = resumeOpenSale(ledger.load().invoices);
    if (!found) return;
    const shop = loadSettings(appStore()).settings;
    publishToDisplay({
      kind: 'pay',
      uri: paymentUri(invoiceCoin(found.primary) === 'ltc' ? 'litecoin' : 'bitcoin', {
        address: found.primary.address,
        amountSats: found.primary.amountAtoms,
        label: paymentLabel(found.primary.walletLabel, shop.signature),
      }),
      uri2: found.second
        ? paymentUri(invoiceCoin(found.second) === 'ltc' ? 'litecoin' : 'bitcoin', {
            address: found.second.address,
            amountSats: found.second.amountAtoms,
            label: found.second.walletLabel,
          })
        : undefined,
      coin: invoiceCoin(found.primary), network: invoiceNetwork(found.primary),
        sats: found.primary.amountAtoms.toString(),
      sats2: found.second ? found.second.amountAtoms.toString() : undefined,
      label: found.primary.walletLabel,
      status: 'awaiting',
      shop: shop.businessName,
    });
  }, [ledger]);

  useEffect(() => {
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel('slip-display');
    } catch {
      return;
    }
    channel.onmessage = (e: MessageEvent<{ kind?: string }>) => {
      if (e.data?.kind !== 'hello') return;
      const found = resumeOpenSale(ledger.load().invoices);
      if (!found) return;
      const shop = loadSettings(appStore()).settings;
      publishToDisplay({
        kind: 'pay',
        uri: paymentUri(invoiceCoin(found.primary) === 'ltc' ? 'litecoin' : 'bitcoin', {
          address: found.primary.address,
          amountSats: found.primary.amountAtoms,
          label: paymentLabel(found.primary.walletLabel, shop.signature),
        }),
        uri2: found.second
          ? paymentUri(invoiceCoin(found.second) === 'ltc' ? 'litecoin' : 'bitcoin', {
              address: found.second.address,
              amountSats: found.second.amountAtoms,
              label: found.second.walletLabel,
            })
          : undefined,
        coin: invoiceCoin(found.primary), network: invoiceNetwork(found.primary),
        sats: found.primary.amountAtoms.toString(),
        sats2: found.second ? found.second.amountAtoms.toString() : undefined,
        label: found.primary.walletLabel,
        status: 'awaiting',
        shop: shop.businessName,
      });
    };
    return () => channel?.close();
  }, [ledger]);

  /**
   * Offline reconciliation lives in the app shell now (src/ui/Watcher.tsx): it sweeps on load, on
   * reconnect, on tab focus and on a timer, so a sale is spotted from any panel. The till only
   * shows what the watcher found — one poller, not two racing the same invoices.
   */
  useEffect(() => {
    const onSwept = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (typeof detail === 'string') setSweepNote(detail);
    };
    window.addEventListener('slip:swept', onSwept);
    return () => window.removeEventListener('slip:swept', onSwept);
  }, []);

  const visible = useMemo(() => {
    const filtered = category === 'All' ? items : items.filter((i) => i.category === category);
    return searchItems(filtered, query);
  }, [items, category, query]);

  useEffect(() => {
    if (query.trim() === '') return;
    const tile = document.querySelector('[data-panel="till"] .v2-tile');
    if (!(tile instanceof HTMLElement)) return;
    tile.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
    tile.classList.add('v2-jump');
    const id = window.setTimeout(() => tile.classList.remove('v2-jump'), 280);
    return () => window.clearTimeout(id);
  }, [query, visible]);

  useEffect(() => {
    if (focusSearch.current && !receipt && !invoice) {
      focusSearch.current = false;
      document.getElementById('tl-search')?.focus();
      return;
    }
    if (receipt) {
      document.getElementById('tl-next')?.focus();
      return;
    }
    if (!invoice) return;
    const check = document.getElementById('tl-check');
    check?.focus({ preventScroll: true });
    document
      .querySelector('#tl-pay .v2-qr, #tl-pay .v2-split-codes')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [invoice?.id, receipt?.id]);

  const totals = useMemo(() => {
    if (!wallet) return null;
    const lines = cart.map((l) => {
      const base = l.overrideMinor ?? l.item.priceMinor;
      const addOn = l.overrideMinor === undefined && l.item.priceCurrency === 'FIAT' ? l.optionDeltaMinor : 0n;
      return {
        unitMinor: base,
        priceCurrency: l.item.priceCurrency,
        quantity: BigInt(l.quantity),
        ...(addOn > 0n ? { modifiersMinor: addOn } : {}),
        ...(l.discount ? { discount: l.discount } : {}),
        ...(l.item.taxBps !== undefined ? { taxBps: l.item.taxBps } : {}),
      };
    });
    const customMinor = custom.trim() ? parseFiatSafe(custom, settings.currency) : null;
    if (custom.trim() && customMinor === null) return null;
    if (customMinor !== null)
      lines.push({ unitMinor: customMinor, priceCurrency: 'FIAT' as const, quantity: 1n });
    if (lines.length === 0) return null;

    try {
      return computeTotals({
        currency: settings.currency,
        lines,
        ...(settings.taxBps > 0
          ? { tax: { rateBps: BigInt(settings.taxBps), inclusive: settings.taxInclusive } }
          : {}),
        ...(validRate && rateMinor ? { rateMinorPerCoin: rateMinor } : {}),
      });
    } catch {
      return null;
    }
  }, [cart, custom, rateMinor, validRate, settings, wallet]);

  const chargeSats = useMemo(() => {
    if (!totals || !validRate || !rateMinor) return null;
    try {
      return fiatToAtoms(
        { minor: totals.roundedTotalMinor, currency: settings.currency },
        rateMinor,
      );
    } catch {
      return null;
    }
  }, [totals, rateMinor, validRate, settings.currency]);

  const otherWallet=split?wallets.find(w=>w.id===splitWalletId && w.id!==payee?.id):undefined;
  const mixedSplit=!!otherWallet && otherWallet.coin!==coin;
  const otherMarket=useMarketRate(otherWallet?.coin??coin,settings);
  // Split fiat first. BTC and LTC atoms never share a denominator or a price.
  function previewSplit(){
    if(!mixedSplit || !totals || !rateMinor || !validRate || !/^\d{1,2}$/.test(splitPercent))return null;
    const minor=(totals.roundedTotalMinor*BigInt(splitPercent)+50n)/100n;
    const first=totals.roundedTotalMinor-minor;
    if(first<=0n||minor<=0n)return null;
    try{return {first,atoms:fiatToAtoms({minor:first,currency:settings.currency},rateMinor),second:priceSale(otherMarket,settings.currency,minor,otherWallet.coin)};}catch{return null;}
  }
  const pair=previewSplit();
  const chargeLabel=pair&&otherWallet?`${formatCoinAmount(pair.atoms,coin)} + ${formatCoinAmount(pair.second.sats,otherWallet.coin)}`:mixedSplit?'Check both prices':formatCoinAmount(chargeSats??0n,coin);

  // Cash helper: what to hand back when the customer pays with notes. Nothing is stored.
  const cashChangeNote = (() => {
    if (!cashGiven.trim() || !totals) return '';
    const given = parseFiatSafe(cashGiven, settings.currency);
    if (given === null) return `Check the amount in ${settings.currency}`;
    const out = cashChange(Number(given), Number(totals.totalMinor));
    if (out.shortMinor > 0) {
      return `Short ${formatFiat({ minor: BigInt(out.shortMinor), currency: settings.currency })}`;
    }
    return `${t(settings.language, 'change')} ${formatFiat({ minor: BigInt(out.changeMinor), currency: settings.currency })}`;
  })();

  // Removing a line completely is destructive, so it leaves a way back for a moment.
  const [undone, setUndone] = useState<CartLine | null>(null);
  const [padOpen, setPadOpen] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  // "/" jumps to item search from anywhere on Sell, unless a field or dialog is already focused.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (event.key === '?') {
        event.preventDefault();
        setShowShortcuts((v) => !v);
        return;
      }
      if (event.key !== '/') return;
      const search = document.getElementById('tl-search') as HTMLInputElement | null;
      if (!search) return;
      event.preventDefault();
      search.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function addResolved(
    item: CatalogItem,
    options: readonly string[],
    optionDeltaMinor: bigint,
    ageChecked: boolean,
  ) {
    setCart((lines) => {
      const same = lines.find(
        (l) =>
          l.item.id === item.id &&
          l.options.join('|') === options.join('|') &&
          l.ageChecked === (ageChecked || undefined) &&
          l.overrideMinor === undefined &&
          l.discount === undefined &&
          l.note === undefined,
      );
      if (same)
        return lines.map((l) => (l.key === same.key ? { ...l, quantity: l.quantity + 1 } : l));
      return [
        ...lines,
        {
          key: `ln_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
          item,
          quantity: 1,
          options,
          optionDeltaMinor,
          ...(ageChecked ? { ageChecked: true } : {}),
        },
      ];
    });
  }

  function addLine(item: CatalogItem) {
    const live = items.find((i) => i.id === item.id) ?? item;
    if (live.stock !== undefined && live.stock <= 0) {
      setStatus(`${live.name} is out of stock. Add stock in Settings → Menu table.`);
      return;
    }
    if (live.options && live.options.length > 0) {
      setOptionChoice({});
      setOptionPick(live);
      return;
    }
    if (live.ageRestricted) {
      setAgePrompt({ item: live, options: [], delta: 0n });
      return;
    }
    addResolved(live, [], 0n, false);
  }

  function confirmOptions() {
    if (!optionPick) return;
    const chosen = (optionPick.options ?? []).filter((o) => optionChoice[o.name]);
    const names = chosen.map((o) => o.name);
    const delta = chosen.reduce((sum, o) => sum + o.deltaMinor, 0n);
    const item = optionPick;
    setOptionPick(null);
    if (item.ageRestricted) setAgePrompt({ item, options: names, delta });
    else addResolved(item, names, delta, false);
  }

  function removeLine(key: string) {
    setCart((lines) =>
      lines
        .map((l) => (l.key === key ? { ...l, quantity: l.quantity - 1 } : l))
        .filter((l) => l.quantity > 0),
    );
  }

  function bumpLine(line: CartLine) {
    if (
      line.overrideMinor !== undefined ||
      line.discount !== undefined ||
      (line.note ?? '').trim() !== '' ||
      line.ageChecked
    ) {
      setCart((lines) =>
        lines.map((l) => (l.key === line.key ? { ...l, quantity: l.quantity + 1 } : l)),
      );
      return;
    }
    addResolved(line.item, line.options, line.optionDeltaMinor, false);
  }

  function confirmAge() {
    if (!agePrompt) return;
    addResolved(agePrompt.item, agePrompt.options, agePrompt.delta, true);
    setAgePrompt(null);
  }

  function minorToInput(minor: bigint): string {
    const decimals = minorUnitsOf(settings.currency);
    const digits = minor.toString().padStart(decimals + 1, '0');
    return decimals === 0
      ? digits
      : `${digits.slice(0, digits.length - decimals)}.${digits.slice(digits.length - decimals)}`;
  }

  function openLineEdit(l: CartLine) {
    setEditLineKey(l.key);
    setEditNote(l.note ?? '');
    setEditPreviewPrice(
      l.overrideMinor === undefined
        ? ''
        : l.item.priceCurrency === 'SATS'
          ? l.overrideMinor.toString()
          : minorToInput(l.overrideMinor),
    );
    setEditPercent(l.discount?.kind === 'percent' ? String(l.discount.bps / 100n) : '');
    setEditFixed(l.discount?.kind === 'fixed' ? minorToInput(l.discount.minor) : '');
    setEditReason('Change a saved line');
  }

  function applyLineEdit(next: Partial<CartLine>) {
    if (!editLineKey) return;
    setCart((lines) => lines.map((l) => (l.key === editLineKey ? { ...l, ...next } : l)));
  }

  function saveLineEdit() {
    if (!editLineKey) return;
    const base = cart.find((l) => l.key === editLineKey);
    if (!base) {
      setEditLineKey(null);
      return;
    }
    const note = editNote.trim();
    let discount: CartLine['discount'] | undefined;
    const pct = editPercent.trim();
    const fixed = editFixed.trim();
    if (pct) {
      const n = Number(pct);
      if (!Number.isFinite(n) || n <= 0 || n > 100) {
        setStatus('Enter a discount from 0 to 100.');
        return;
      }
      discount = { kind: 'percent', bps: BigInt(Math.round(n * 100)) };
    } else if (fixed) {
      const minor = parseFiatSafe(fixed, settings.currency);
      if (minor === null || minor <= 0n) {
        setStatus(`Check the discount amount in ${settings.currency}.`);
        return;
      }
      discount = { kind: 'fixed', minor };
    }
    let overrideMinor: bigint | undefined;
    const px = editPreviewPrice.trim();
    if (px) {
      if (base.item.priceCurrency === 'SATS') {
        if (!/^\d+$/.test(px)) {
          setStatus('Enter a whole number of sats for the new price.');
          return;
        }
        overrideMinor = BigInt(px);
      } else {
        const minor = parseFiatSafe(px, settings.currency);
        if (minor === null || minor <= 0n) {
          setStatus(`Check the new price in ${settings.currency}.`);
          return;
        }
        overrideMinor = minor;
      }
    }
    applyLineEdit({
      note: note || undefined,
      discount,
      overrideMinor,
      ...(editReason.trim() ? { editReason: editReason.trim() } : {}),
    });
    setEditLineKey(null);
  }

  function presetDiscount(bps: bigint) {
    if (!editLineKey) return;
    setEditPercent(String(bps / 100n));
    setEditFixed('');
  }

  function withManager(title: string, action: () => void) {
    if (settings.managerPinHash && settings.managerPinSalt) {
      setManagerTitle(title);
      setManagerAction(() => action);
    } else {
      action();
    }
  }

  function printKitchen(invoice: Invoice) {
    const html = kitchenTicketHtml(invoice, settings.businessName);
    openPrintable(html, 'slip-kitchen', 'width=380,height=620');
  }

  /** Open the drawer wired to the USB printer's DK port, behind the manager PIN, and log it. */
  function openCashDrawer() {
    withManager('Open the cash drawer', () => {
      if (!usbSerialSupported()) {
        setThermalNote('This browser cannot open a USB printer. Use Print on thermal instead.');
        return;
      }
      void (async () => {
        try {
          setThermalNote('Sending the drawer pulse…');
          await sendEscposBytes(ESCPOS_DRAWER_KICK);
          logAudit(
            appStore(),
            'drawer',
            `Opened the cash drawer${receipt ? ` for receipt ${receipt.receiptNumber ?? receipt.id}` : ''}.`,
          );
          setThermalNote('Drawer pulse sent over USB.');
        } catch (e) {
          setThermalNote(
            e instanceof Error ? `Drawer did not open: ${e.message}` : 'Drawer did not open.',
          );
        }
      })();
    });
  }

  function saveTabs(next: ParkedTab[]) {
    setTabs(next);
    appStore().setItem(TABS_KEY, JSON.stringify(next));
  }

  function parkCurrent() {
    if (!wallet) return;
    const draft: TillTab = {
      currency: settings.currency,
      id: `tab_${Date.now().toString(36)}`,
      label: '',
      lines: cart.map((l) => toTabLine(l.item, l.quantity)),
      custom,
      walletId: wallet.id,
      note: tipJar ? 'tip jar' : '',
      createdAt: new Date().toISOString(),
    };
    const result = park(tabs, draft);
    if (!result.ok) {
      setStatus(result.reason ?? 'could not park that sale');
      return;
    }
    saveTabs([...result.tabs]);
    setCart([]);
    setCustom('');
    setTipJar(false);
    setStatus('parked — tap it above to resume');
  }

  function resumeTab(tab: TillTab) {
    if (tab.currency && tab.currency !== settings.currency) {
      setStatus(`Switch back to ${tab.currency} to resume this sale.`);
      return;
    }
    const lines: CartLine[] = [];
    const missing: string[] = [];
    for (const line of tab.lines) {
      const item = items.find((i) => i.id === line.itemId);
      if (item)
        lines.push({
          key: `ln_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
          item,
          quantity: line.quantity,
          options: [],
          optionDeltaMinor: 0n,
        });
      else missing.push(line.name);
    }
    setCart(lines);
    setCustom(tab.custom);
    if (tab.walletId && wallets.some((w) => w.id === tab.walletId)) setWalletId(tab.walletId);
    saveTabs(closeTab(tabs, tab.id));
    setStatus(
      missing.length > 0
        ? `resumed, but ${missing.join(', ')} is no longer in the catalog`
        : 'resumed',
    );
  }

  function repeatLast() {
    if (!repeatable(lastSale)) return;
    if (lastSale.currency && lastSale.currency !== settings.currency) {
      setStatus(`Switch back to ${lastSale.currency} to repeat this sale.`);
      return;
    }
    const lines: CartLine[] = [];
    for (const line of lastSale.lines) {
      const item = items.find((i) => i.id === line.itemId);
      if (item)
        lines.push({
          key: `ln_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
          item,
          quantity: line.quantity,
          options: [],
          optionDeltaMinor: 0n,
        });
    }
    setCart(lines);
    setCustom(lastSale.custom);
    setTipJar(false);
    setStatus('last sale loaded — check the total, then charge');
  }

  async function charge() {
    if (isWriteFailed()) {
      setStatus(
        'A previous save is unresolved. Retry saving or download a recovery backup before starting another sale.',
      );
      return;
    }
    // Browsers only allow audio after a gesture. Prime it on the press that starts the sale, so the
    // cue that matters later is not the one the browser refuses.
    primeAudio();
    if (!payee || statusOf(payee) !== 'ready' || !totals || !chargeSats || !validRate || !rateMinor) return;
    const now = new Date();
    if (market && expired(market, now)) {
      setTick(n => n + 1);
      return;
    }
    // Both legs use the exact displayed price and original quote time, not the next poll.
    const rateAt = market?.fetchedAt ?? now.toISOString();
    if (compareStopped) {
      setStatus(
        'The addresses did not match. Open Setup and check address 0/0. slip will not take a sale until they match.',
      );
      return;
    }

    // Split: a percentage of this sale is billed to a second wallet, with its own address.
    // Both legs are ordinary invoices, so both obey the index rule.
    const leg2Wallet =
      split && splitWalletId && splitWalletId !== payee.id
        ? wallets.find((w) => w.id === splitWalletId)
        : null;
    const pct = (() => {
      const n = Number(splitPercent);
      if (!Number.isInteger(n) || n <= 0 || n >= 100) return 0n;
      return BigInt(n);
    })();
    if(mixedSplit && (!pair || !previewSplit() || settings.assist.rehearsal)){
      setStatus('Check both prices, choose a split with two positive amounts and leave rehearsal for a two-coin sale.');return;
    }
    const leg2Atoms = pair?pair.second.sats:leg2Wallet && pct > 0n ? (chargeSats * pct) / 100n : 0n;
    if (split && (!leg2Wallet || statusOf(leg2Wallet) !== 'ready')) {
      setStatus(`Choose another checked wallet for the split.`);
      return;
    }
    if (split && (leg2Atoms <= 0n || (!pair && leg2Atoms >= chargeSats))) {
      setStatus('a split needs two positive amounts — adjust the percentage');
      return;
    }
    const primaryAtoms = pair?.atoms ?? (chargeSats - leg2Atoms);

    void ensureShiftOpen();
    rememberRecoverySale({
      kind: 'unsubmitted cart',
      createdAt: new Date().toISOString(),
      walletId: payee.id,
      currency: settings.currency,
      rate,
      cart,
      custom,
      totalAtoms: primaryAtoms,
      ...(pair?{secondAtoms:pair.second.sats,secondRate:pair.second.rateMinorPerCoin}:{}),
      splitWalletId: leg2Wallet?.id ?? null,
      splitPercent: leg2Wallet ? splitPercent : null,
    });

    if (settings.assist.rehearsal) {
      // A rehearsal shows the real QR and the real flow, but reserves no index and writes no
      // books: a practice sale must not become a sale. The first address is used because it is
      // already public to the merchant and nothing new is revealed.
      setInvoice({
        id: `inv_rehearsal_${now.getTime().toString(36)}`,
        walletId: payee.id,
        walletLabel: payee.label,
        address: payee.firstAddress,
        index: null,
        amountAtoms: chargeSats,
        amountMinor: totals.roundedTotalMinor,
        currency: settings.currency,
        rateMinorPerCoin: rateMinor,
        rateAt,
        lines: [],
        createdAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + 15 * 60_000).toISOString(),
        status: 'awaiting',
        seenAt: null,
        confirmedAt: null,
        manual: false,
        note: 'rehearsal',
      });
      setReceipt(null);
      setProof(null);
      setLeg2(null);
      setStatus('rehearsal — nothing is being watched and nothing will be recorded');
      return;
    }

    const lines = cart.map((l) => {
      const base = l.overrideMinor ?? l.item.priceMinor;
      const addOn = l.overrideMinor === undefined && l.item.priceCurrency === 'FIAT' ? l.optionDeltaMinor : 0n;
      const raw = (base + addOn) * BigInt(l.quantity);
      const discountMinor = l.discount ? raw - applyDiscount(raw, l.discount) : 0n;
      return {
        name: l.item.name,
        quantity: l.quantity,
        unitAtoms: l.item.priceCurrency === 'SATS' ? base : 0n,
        unitMinor: l.item.priceCurrency === 'SATS' ? 0n : base + addOn,
        itemId: l.item.id,
        ...(l.options.length > 0 ? { options: l.options } : {}),
        ...(l.note?.trim() ? { note: l.note.trim() } : {}),
        ...(discountMinor > 0n ? { discountMinor } : {}),
        ...(l.ageChecked ? { ageChecked: true } : {}),
      };
    });

    try {
      const { created, secondInvoice } = await ledger.transaction((ledger) => {
        if (mixedSplit && !previewSplit()) throw new Error('Refresh the second price.');
        if (market && expired(market, new Date())) throw new Error('Price expired. Refresh or type a price in Tools.');
        const book = ledger.book(payee.id);
        const created = createInvoice({
          wallet: payee,
          book,
          amountAtoms: primaryAtoms,
          amountMinor: pair?.first ?? (totals.roundedTotalMinor * primaryAtoms) / chargeSats,
          currency: settings.currency,
          rateMinorPerCoin: rateMinor,
          lines,
          buildAddress: (index) => deriveForAccount(payee, index),
          note: tipJar
            ? `tip jar${staffId ? ` for ${settings.staff.find((s) => s.walletId === staffId)?.name ?? ''}` : ''}`
            : '',
          ...(tableLabel.trim() ? { tableLabel: tableLabel.trim() } : {}),
          ...(orderNote.trim() ? { orderNote: orderNote.trim() } : {}),
          ...(receiptMessage.trim() ? { receiptMessage: receiptMessage.trim() } : {}),
        });
        // The address is about to reach a payer, so the index is burned now — not at
        // creation, so an abandoned cart never consumes one.
        ledger.setBook(payee.id, burnInvoiceIndex(created.invoice, created.book));
        ledger.putInvoice({ ...created.invoice, rateAt });
        // In the demo the explorer is simulated: it needs to know the amount so it can "confirm"
        // after a few seconds and the walkthrough can show the whole sequence.
        let secondInvoice: Invoice | null = null;
        if (leg2Wallet && leg2Atoms > 0n) {
          const second = createInvoice({
            wallet: leg2Wallet,
            book: ledger.book(leg2Wallet.id),
            amountAtoms: leg2Atoms,
            amountMinor:
              pair?.second.minor ?? totals.roundedTotalMinor - (totals.roundedTotalMinor * primaryAtoms) / chargeSats,
            currency: settings.currency,
            rateMinorPerCoin: pair?.second.rateMinorPerCoin ?? rateMinor,
            buildAddress: (index) => deriveForAccount(leg2Wallet, index),
            note: `split with ${payee.label}`,
          });
          ledger.setBook(leg2Wallet.id, burnInvoiceIndex(second.invoice, second.book));
          ledger.putInvoice({ ...second.invoice, rateAt:pair?.second.rateAt??rateAt });
          // Both legs are real addresses to the payer, so both must be registered: an unregistered
          // leg used to fall back to a made-up 100,000 sats, or hang for ever on 'waiting'.
          secondInvoice = second.invoice;
        }

        return {
          created: {
            ...created,
            invoice: ledger.load().invoices.find((i) => i.id === created.invoice.id)!,
          },
          secondInvoice: secondInvoice
            ? ledger.load().invoices.find((i) => i.id === secondInvoice!.id)!
            : null,
        };
      });

      // Neither payer sees a code until every leg has been saved. In particular, a
      // failed second leg must not leave the first leg looking ready to accept money.
      if (isDemo) {
        registerDemoSale(created.invoice.address, created.invoice.amountAtoms);
        if (secondInvoice) registerDemoSale(secondInvoice.address, secondInvoice.amountAtoms);
      }
      setInvoice(created.invoice);
      setLeg2(secondInvoice);
      setReceipt(null);
      setProof(null);
      setStatus('waiting');
      rememberRecoverySale(null);

      publishToDisplay({
        kind: 'pay',
        uri: paymentUri(invoiceCoin(created.invoice) === 'ltc' ? 'litecoin' : 'bitcoin', {
          address: created.invoice.address,
          amountSats: created.invoice.amountAtoms,
          label: paymentLabel(payee.label, settings.signature),
        }),
        uri2: secondInvoice
          ? paymentUri(invoiceCoin(secondInvoice) === 'ltc' ? 'litecoin' : 'bitcoin', {
              address: secondInvoice.address,
              amountSats: secondInvoice.amountAtoms,
              label: secondInvoice.walletLabel,
            })
          : undefined,
        coin: invoiceCoin(created.invoice), network: invoiceNetwork(created.invoice),
        sats: created.invoice.amountAtoms.toString(),
        sats2: secondInvoice ? secondInvoice.amountAtoms.toString() : undefined,
        label: payee.label,
        status: 'awaiting',
        shop: settings.businessName,
      });
    } catch (e) {
      // A failed write re-throws from the guarded store. The invoice never reached the screen
      // (the write precedes the "waiting" display), so the sale is not shown as recorded — but
      // the sale is not lost either: it stays in the cart, and a clear warning explains why.
      if (isWriteFailed()) {
        setStatus(
          isQuotaError(e)
            ? 'this device is full — the sale is NOT recorded. Free space or leave private mode, then charge again. It is still in the cart.'
            : 'this device refused to store the sale — NOT recorded. It is still in the cart; charge again once it saves.',
        );
      } else {
        setStatus(e instanceof Error ? e.message : 'could not create the invoice');
      }
    }
  }

  const check = useCallback(
    async (target: Invoice) => {
      if (target.note === 'rehearsal') {
        setStatus('this is a rehearsal — no payment is expected and nothing is being watched');
        return;
      }
      const account = wallets.find((w) => w.id === target.walletId);
      if (!account) return;
      const t = targetFor(account.networkId, settings.explorerUrl);
      if (!t) {
        setStatus('no explorer for this network — confirm by eye');
        return;
      }
      try {
        const activity = await fetchAddressActivity(t, target.address);
        setCheckedAt(Date.now());
        const next = statusFromObservation(target, { activity });
        const observed = activity.chainReceivedAtoms + activity.mempoolReceivedAtoms;
        const updated = completeIfConfirmed({
          ...applyStatus(target, next),
          receivedAtoms: observed,
        });
        // A cue is a courtesy, never evidence: nothing about the invoice changes here.
        const cue = cueForTransition(target.status, updated.status);
        await ledger.transaction(draft => {
          const live = draft.load().invoices.find(i => i.id === updated.id);
          if (!live || !sameInvoice(live, target)) throw new Error('This sale changed in another tab. Reopen it before checking again.');
          draft.touchInvoice(live.id, { status: updated.status, seenAt: updated.seenAt, confirmedAt: updated.confirmedAt, receivedAtoms: updated.receivedAtoms });
        });
        if (cue) announceOnce(updated.id, cue, { enabled: settings.assist.soundOnPayment, style: settings.paymentSound });
        setInvoice((cur) => (cur && cur.id === updated.id ? updated : cur));
        const bothIn = !leg2 || leg2.status === 'complete';
        const displayPaid = updated.status === 'complete' && bothIn;
        publishToDisplay({
          kind: 'status',
          uri: paymentUri(invoiceCoin(updated) === 'ltc' ? 'litecoin' : 'bitcoin', {
            address: updated.address,
            amountSats: updated.amountAtoms,
            label: paymentLabel(updated.walletLabel, settings.signature),
          }),
          uri2: leg2
            ? paymentUri(invoiceCoin(leg2) === 'ltc' ? 'litecoin' : 'bitcoin', {
                address: leg2.address,
                amountSats: leg2.amountAtoms,
                label: leg2.walletLabel,
              })
            : undefined,
          coin: invoiceCoin(updated), network: invoiceNetwork(updated),
        sats: updated.amountAtoms.toString(),
          sats2: leg2 ? leg2.amountAtoms.toString() : undefined,
          label: updated.walletLabel,
          status: displayPaid ? 'paid' : updated.status === 'seen' ? 'seen' : 'awaiting',
          shop: settings.businessName,
        });
        if (updated.status === 'complete' && leg2 && leg2.status !== 'complete') {
          // A split sale is not a sale until both legs are in. Say so rather than printing a
          // receipt for half a payment.
          try {
            const secondAccount = wallets.find((w) => w.id === leg2.walletId);
            const secondTarget = secondAccount
              ? targetFor(secondAccount.networkId, settings.explorerUrl)
              : null;
            if (secondTarget) {
              const secondActivity = await fetchAddressActivity(secondTarget, leg2.address);
              const secondNext = statusFromObservation(leg2, { activity: secondActivity });
              const secondUpdated = completeIfConfirmed({
                ...applyStatus(leg2, secondNext),
                receivedAtoms:
                  secondActivity.chainReceivedAtoms + secondActivity.mempoolReceivedAtoms,
              });
              await ledger.transaction(draft => {
                const live = draft.load().invoices.find(i => i.id === leg2.id);
                if (!live || !sameInvoice(live, leg2)) throw new Error('This split leg changed. Reopen the sale.');
                draft.touchInvoice(live.id, { status: secondUpdated.status, seenAt: secondUpdated.seenAt, confirmedAt: secondUpdated.confirmedAt, receivedAtoms: secondUpdated.receivedAtoms });
              });
              setLeg2(secondUpdated);
              if (secondUpdated.status !== 'complete') {
                setStatus(
                  `${updated.walletLabel} is in. ${secondUpdated.walletLabel} is still waiting. The sale is not paid.`,
                );
                return;
              }
            }
          } catch {
            setStatus(
              `${updated.walletLabel} is in. ${leg2.walletLabel} could not be checked, so this sale is not paid.`,
            );
            return;
          }
        }
        if (updated.status === 'complete') {
          // The day's anchor depends on the day digest, which is computed elsewhere; a receipt
          // made before the day is stamped carries a dash, and says so.
          const anchor = ledger
            .load()
            .anchors.find((a) => a.date === updated.createdAt.slice(0, 10));
          setProof({
            id: updated.id,
            address: updated.address,
            amountAtoms: updated.amountAtoms,
            createdAt: updated.createdAt,
            dayDigestHex: anchor?.status === 'submitted' ? anchor.digestHex : null,
          });
          setReceipt(ledger.load().invoices.find(i => i.id === updated.id) ?? updated);
        }
      } catch (e) {
        setStatus(e instanceof Error ? e.message : 'could not reach the explorer');
      }
    },
    [leg2, ledger, settings.explorerUrl, settings.assist.soundOnPayment, wallets],
  );

  async function openTill(staffName: string, floatMinor: bigint | null) {
    setShiftBusy(true);
    setShiftError(null);
    try {
      const repo = createRepository(appStore());
      const account = repo.active();
      if (!account) throw new Error('no counter chosen yet — add one in Setup first');
      await repo.recordShift(
        'open',
        account,
        staffName,
        `float ${floatMinor === null ? 'none' : floatMinor.toString()}`,
      );
      loadShift();
      window.dispatchEvent(new Event('slip:data-changed'));
    } catch (e) {
      setShiftError(e instanceof Error ? e.message : 'could not open the till');
    } finally {
      setShiftBusy(false);
    }
  }

  /** Renaming who holds the till is a hand-off line, so the log keeps both names and both times. */
  async function sayWhoIsOn(staffName: string) {
    setShiftBusy(true);
    setShiftError(null);
    try {
      const repo = createRepository(appStore());
      const account = repo.active();
      if (!account) throw new Error('no counter chosen yet');
      await repo.recordShift('handoff', account, staffName, 'named on the counter');
      loadShift();
      window.dispatchEvent(new Event('slip:data-changed'));
    } catch (e) {
      setShiftError(e instanceof Error ? e.message : 'could not record who is on');
    } finally {
      setShiftBusy(false);
    }
  }

  async function closeTill() {
    setShiftBusy(true);
    setShiftError(null);
    try {
      const repo = createRepository(appStore());
      const account = repo.active();
      if (!account) throw new Error('no counter chosen yet');
      await repo.recordShift(
        'return',
        account,
        shift?.staff ?? null,
        'till closed from the counter',
      );
      loadShift();
      window.dispatchEvent(new Event('slip:data-changed'));
    } catch (e) {
      setShiftError(e instanceof Error ? e.message : 'could not close the till');
    } finally {
      setShiftBusy(false);
    }
  }

  /**
   * The first sale of the day opens the till.
   *
   * The shift log needs a beginning or the day cannot be reconciled — but making a shopkeeper press
   * "Open the till" before their first customer is a step that exists for the books, not for them.
   * So the first Charge writes the `open` line itself and names it plainly; the counter card then
   * offers the one thing the shop may still want to say, which is who is on.
   */
  async function ensureShiftOpen(): Promise<void> {
    if (shift) return;
    const repo = createRepository(appStore());
    const account = repo.active();
    if (!account) return;
    try {
      await repo.recordShift(
        'open',
        account,
        repo.currentStaff() ?? 'unassigned',
        'opened by the first sale of the day',
      );
      loadShift();
      window.dispatchEvent(new Event('slip:data-changed'));
    } catch {
      /* a sale must never fail because the log entry did */
    }
  }

  /**
   * Counter shortcuts: `/` search, `c` charge, `n` next sale, `p` print. Letter keys only, and
   * never while a field has focus — someone typing a customer's name must not fire a sale.
   */
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const el = event.target as HTMLElement | null;
      const typing =
        el !== null &&
        (el.tagName === 'INPUT' ||
          el.tagName === 'TEXTAREA' ||
          el.tagName === 'SELECT' ||
          el.isContentEditable);
      if (event.key === 'Escape') {
        if (document.querySelector('[role="dialog"], [role="menu"]')) return;
        if (!invoice || receipt) return;
        event.preventDefault();
        if (bigLeg) {
          setBigLeg(null);
          setNotice('Showing both codes.');
          return;
        }
        abandon();
        return;
      }
      if (!shortcutAllowed(event.key, typing)) return;

      if (event.key === '/') {
        const field = document.getElementById('tl-search');
        if (!field) return;
        event.preventDefault();
        field.focus();
        return;
      }
      if (!receipt) return;
      if (event.key === 'n') {
        event.preventDefault();
        void finish();
      }
      if (event.key === 'p') {
        event.preventDefault();
        printReceipt(receipt, proof, settings.businessName, settings.receiptFooter);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [receipt, proof, settings.businessName, settings.receiptFooter, invoice, bigLeg]);

  // Poll only while a payment screen is open. Never in the background: a till that chatters
  // to an explorer while idle is a privacy leak with no benefit.
  useEffect(() => {
    if (poller.current) window.clearInterval(poller.current);
    if (!invoice || invoice.status === 'complete') return;
    poller.current = window.setInterval(
      () => {
        void check(invoice);
      },
      isDemo ? 2_000 : POLL_MS,
    );
    return () => {
      if (poller.current) window.clearInterval(poller.current);
    };
  }, [invoice, check]);

  useEffect(() => {
    if (!invoice || invoice.status === 'complete') return;
    const t = window.setInterval(() => setTick((n) => n + 1), 1_000);
    return () => window.clearInterval(t);
  }, [invoice]);

  async function callAgent(event: string, detail: unknown) {
    window.dispatchEvent(new CustomEvent(event, { detail }));
  }

  async function abandon() {
    if (!invoice) return;
    try {
      await ledger.transaction((draft) => {
        for (const captured of [invoice, leg2].filter((i): i is Invoice => Boolean(i))) {
          const live = draft.load().invoices.find(i => i.id === captured.id);
          if (!live || !sameInvoice(live, captured)) throw new Error('This sale changed in another tab. Reopen it before cancelling.');
          const next = resolveInvoice(live, 'cancel');
          draft.setBook(live.walletId, cancelInvoice(live, draft.book(live.walletId)));
          draft.touchInvoice(live.id, { status: next.status });
        }
      });
    } catch (e) { setInvoice(ledger.load().invoices.find(i => i.id === invoice.id) ?? invoice); setStatus(e instanceof Error ? e.message : 'Could not cancel'); return; }
    setInvoice(null);
    setLeg2(null);
    setBigLeg(null);
    setStatus('');
    setNotice('Sale cancelled. Nothing was paid.');
    // A cancelled sale leaves the strip at once; a "waiting" line for a dead invoice is a lie.
    setInvoices(ledger.load().invoices);
    window.dispatchEvent(new CustomEvent('slip:books'));
  }

  async function markPaid() {
    if (!invoice) return;
    const updated = markManualPaid(invoice);
    // A rehearsal never touches the books, even when the merchant confirms it.
    if (invoice.note !== 'rehearsal') {
      try {
        await ledger.transaction(draft => {
          const live = draft.load().invoices.find(i => i.id === invoice.id);
          if (!live || !sameInvoice(live, invoice)) throw new Error('This sale changed. Reopen it before marking paid.');
          const next = resolveInvoice(live, 'manual');
          draft.touchInvoice(live.id, { status: next.status, manual: true, confirmedAt: next.confirmedAt });
        });
      } catch (e) { setStatus(e instanceof Error ? e.message : 'Could not mark paid'); return; }
    }
    setInvoice(updated);
    if (leg2 && leg2.status !== 'complete') {
      setStatus(
        `${updated.walletLabel} is marked by you. ${leg2.walletLabel} is still waiting. The sale is not paid.`,
      );
      publishToDisplay({
        kind: 'status',
        uri: paymentUri(invoiceCoin(updated) === 'ltc' ? 'litecoin' : 'bitcoin', {
          address: updated.address,
          amountSats: updated.amountAtoms,
          label: paymentLabel(updated.walletLabel, settings.signature),
        }),
        coin: invoiceCoin(updated), network: invoiceNetwork(updated),
        sats: updated.amountAtoms.toString(),
        label: updated.walletLabel,
        status: 'awaiting',
        shop: settings.businessName,
        uri2: paymentUri(invoiceCoin(leg2) === 'ltc' ? 'litecoin' : 'bitcoin', {
          address: leg2.address,
          amountSats: leg2.amountAtoms,
          label: leg2.walletLabel,
        }),
        sats2: leg2.amountAtoms.toString(),
      });
      return;
    }
    announceOnce(updated.id, 'paid', { enabled: settings.assist.soundOnPayment, style: settings.paymentSound });
    const anchor = ledger.load().anchors.find((a) => a.date === updated.createdAt.slice(0, 10));
    setProof({
      id: updated.id,
      address: updated.address,
      amountAtoms: updated.amountAtoms,
      createdAt: updated.createdAt,
      dayDigestHex: anchor?.status === 'submitted' ? anchor.digestHex : null,
    });
    setReceipt(ledger.load().invoices.find(i => i.id === updated.id) ?? updated);
    publishToDisplay({
      kind: 'status',
      uri: paymentUri(invoiceCoin(updated) === 'ltc' ? 'litecoin' : 'bitcoin', {
        address: updated.address,
        amountSats: updated.amountAtoms,
        label: paymentLabel(updated.walletLabel, settings.signature),
      }),
      coin: invoiceCoin(updated), network: invoiceNetwork(updated),
        sats: updated.amountAtoms.toString(),
      label: updated.walletLabel,
      status: leg2 && leg2.status !== 'complete' ? 'awaiting' : 'manual',
      shop: settings.businessName,
      uri2: leg2
        ? paymentUri(invoiceCoin(leg2) === 'ltc' ? 'litecoin' : 'bitcoin', {
            address: leg2.address,
            amountSats: leg2.amountAtoms,
            label: leg2.walletLabel,
          })
        : undefined,
      sats2: leg2 ? leg2.amountAtoms.toString() : undefined,
    });
    await callAgent('slip:paid', { invoice: updated, manual: true });
  }

  async function finish() {
    if (receipt) {
      // Remember what was sold, so the next identical order is one tap. Local only.
      if (cart.length > 0 || custom.trim() !== '') {
        const sale: TillSale = {
          currency: receipt.currency,
          lines: cart.map((l) => toTabLine(l.item, l.quantity)),
          custom,
          totalMinor: receipt.amountMinor.toString(),
          at: new Date().toISOString(),
        };
        setLastSale(sale);
        appStore().setItem(LAST_SALE_KEY, JSON.stringify(sale));
      }
      await callAgent('slip:paid', { invoice: receipt, manual: receipt.manual });
    }
    publishToDisplay({ kind: 'clear' });
    setProof(null);
    setReceipt(null);
    setInvoice(null);
    setLeg2(null);
    setBigLeg(null);
    setCart([]);
    setCustom('');
    setTipJar(false);
    setStatus('');
    setNotice('');
    focusSearch.current = true;
    reload();
    // Every panel reads the same store: the books changed, so the footer seal and the day close
    // must recompute rather than showing the digest from before this sale.
    window.dispatchEvent(new Event('slip:data-changed'));
  }

  // --- payment screen -------------------------------------------------------
  if (invoice && !receipt) {
    const uri = paymentUri(invoiceCoin(invoice) === 'ltc' ? 'litecoin' : 'bitcoin', {
      address: invoice.address,
      amountSats: invoice.amountAtoms,
      label: paymentLabel(invoice.walletLabel, settings.signature),
    });
    const pending = invoice.status === 'awaiting' || invoice.status === 'seen';
    const shown = bigLeg === 2 && leg2 ? leg2 : invoice;
    const waitingLine = !leg2
      ? ''
      : invoice.status === 'complete' && leg2.status !== 'complete'
        ? `${invoice.walletLabel} is in. ${leg2.walletLabel} is still waiting. The sale is not paid.`
        : leg2.status === 'complete' && invoice.status !== 'complete'
          ? `${leg2.walletLabel} is in. ${invoice.walletLabel} is still waiting. The sale is not paid.`
          : `${invoice.walletLabel} is waiting. ${leg2.walletLabel} is waiting. The sale is not paid until both are in.`;
    const legWords = (item: Invoice) =>
      item.status === 'complete'
        ? 'this wallet is in — the sale is not paid yet'
        : item.status === 'seen'
          ? 'seen on its way — not confirmed yet'
          : 'waiting — not paid';
    const legUri = (item: Invoice) =>
      paymentUri(invoiceCoin(item) === 'ltc' ? 'litecoin' : 'bitcoin', {
        address: item.address,
        amountSats: item.amountAtoms,
        label: item.walletLabel,
      });
    return (
      <section className={`mt-6 panel v2-pay`} id="tl-pay" tabIndex={-1}>
        {/* Said out loud, once, for anyone listening rather than looking: a screen-reader user gets the
            same news a sighted one does the moment the screen changes, instead of having to hunt for it. */}
        <p className="sr-only" role="status" aria-live="polite" data-sale-announcer>
          {invoice.status === 'complete'
            ? `Paid. ${formatCoinAmount(shown.amountAtoms, coinOf(shown.walletId))} is in at ${shown.walletLabel}.`
            : invoice.status === 'seen'
              ? `Seen on its way, not confirmed yet. ${formatCoinAmount(shown.amountAtoms, coinOf(shown.walletId))} at ${shown.walletLabel}.`
              : `${leg2 ? waitingLine : `Waiting to be paid, ${formatCoinAmount(invoice.amountAtoms, coinOf(invoice.walletId))} at ${invoice.walletLabel}. The code is on screen.`}`}
        </p>
        <div className={c19}>
          <p className="eyebrow">Payment</p>
          <span className={`chip ${pending ? 'border-warn text-warn' : 'chip-good'}`}>
            {invoice.status === 'awaiting'
              ? 'waiting for payment'
              : invoice.status === 'seen'
                ? 'seen on its way — not confirmed yet'
                : invoice.status}
          </span>
        </div>
        <h2 className="panel-title mt-1">Pay exactly</h2>
        <p
          className={['figure mt-1 text-[2.5rem] font-bold leading-none tabular-nums', 'v2-engrave']
            .filter(Boolean)
            .join(' ')}
        >
          {formatCoinAmount(shown.amountAtoms, coinOf(shown.walletId))}
        </p>
        {<span className="v2-rule" aria-hidden />}
        {(wallet?.source === 'xpub' || wallet?.source === 'descriptor') && (
          <p className="mt-1 text-sm text-ink">
            HD wallet. Address #{invoice.index ?? 0} comes from your public code. Each sale gets the
            next one. slip cannot spend it.
          </p>
        )}
        {leg2 && (
          <p className="v2-wait-line mt-1 text-base text-ink" data-split-wait>
            {waitingLine} The second leg is {leg2.walletLabel}. A split sale is one sale: the
            receipt appears when both legs are paid.
          </p>
        )}
        <p className="mt-1 text-sm text-secondary">
          {checkedAt === null
            ? 'watching — the first check is on its way'
            : `checked ${Math.max(0, Math.round((Date.now() - checkedAt) / 1000))}s ago · it keeps looking`}
        </p>

        {notice && (
          <p className="v2-notice" data-cancelled>
            {notice}
          </p>
        )}
        {leg2 ? (
          bigLeg ? (
            <div className="v2-split-big" data-split-big={bigLeg}>
              <p className="v2-split-who">{shown.walletLabel}</p>
              <div className="v2-qr">
                <div
                  className="v2-qr-box"
                  dangerouslySetInnerHTML={{ __html: qrSvg(legUri(shown), 8) }}
                />
              </div>
              <p className="v2-split-wait">{legWords(shown)}</p>
              <p className="text-base text-ink">
                {shown.index === null
                  ? 'This wallet has ONE fixed address; it is reused for every sale.'
                  : `Address #${shown.index} for this sale. Do not pay it twice.`}
              </p>
              <button type="button" className="btn btn-secondary" onClick={() => setBigLeg(null)}>
                Show both codes
              </button>
            </div>
          ) : (
            <div className="v2-split-codes">
              <article>
                <button
                  type="button"
                  className="v2-code-btn"
                  onClick={() => setBigLeg(1)}
                  aria-label={`Show ${invoice.walletLabel} large`}
                >
                  <p className="text-sm text-ink">
                    {invoice.walletLabel} ·{' '}
                    {formatCoinAmount(invoice.amountAtoms, coinOf(invoice.walletId))}
                  </p>
                  <div className="v2-qr">
                    <div
                      className="v2-qr-box"
                      dangerouslySetInnerHTML={{ __html: qrSvg(uri, 8) }}
                    />
                  </div>
                  <p>{legWords(invoice)}</p>
                </button>
              </article>
              <article data-split-leg="2">
                <button
                  type="button"
                  className="v2-code-btn"
                  onClick={() => setBigLeg(2)}
                  aria-label={`Show ${leg2.walletLabel} large`}
                >
                  <p className="text-sm text-ink">
                    {leg2.walletLabel} · {formatCoinAmount(leg2.amountAtoms, coinOf(leg2.walletId))}
                  </p>
                  <div className="v2-qr">
                    <div
                      className="v2-qr-box"
                      dangerouslySetInnerHTML={{ __html: qrSvg(legUri(leg2), 8) }}
                    />
                  </div>
                  <p>{legWords(leg2)}</p>
                </button>
              </article>
              <p className="v2-split-hint">Tap a code to fill the screen.</p>
            </div>
          )
        ) : (
          <div className="mt-4 flex flex-col items-center gap-3 sm:flex-row sm:items-start">
            <div className={`relative shrink-0 rounded-2xl bg-white p-4 v2-qr`}>
              <p className="v2-qr-ticket" aria-hidden>
                <span>{invoice.walletLabel}</span>
                <span>{formatFiat({ minor: invoice.amountMinor, currency: invoice.currency })}</span>
              </p>
              <div className="v2-qr-box" dangerouslySetInnerHTML={{ __html: qrSvg(uri, 8) }} />
              <span
                aria-hidden
                className="pointer-events-none absolute -left-1 -top-1 h-4 w-4 border-l-2 border-t-2 border-accent"
              />
              <span
                aria-hidden
                className="pointer-events-none absolute -right-1 -top-1 h-4 w-4 border-r-2 border-t-2 border-accent"
              />
              <span
                aria-hidden
                className="pointer-events-none absolute -bottom-1 -left-1 h-4 w-4 border-b-2 border-l-2 border-accent"
              />
              <span
                aria-hidden
                className="pointer-events-none absolute -bottom-1 -right-1 h-4 w-4 border-b-2 border-r-2 border-accent"
              />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs leading-relaxed text-muted">
                {coinOf(invoice.walletId) === 'ltc' ? 'Scan with any Litecoin wallet' : 'Scan with any Bitcoin wallet'}, or copy the address. slip is watching this address on{' '}
                <span className="text-ink">{invoice.walletLabel}</span>.
              </p>
              <p className="mt-2 break-all rounded-lg border border-line bg-bg p-2 font-mono text-[11px]">
                <AddressText address={invoice.address} />
              </p>
              <button
                type="button"
                onClick={() => void navigator.clipboard?.writeText(invoice.address)}
                className="mt-2 rounded-lg border border-line px-3 py-2 text-xs text-muted hover:text-ink"
              >
                copy address
              </button>

              <p className="mt-3 text-xs leading-relaxed text-warn">
                · Pay the exact amount, on the <span className="text-ink">{invoiceNetwork(invoice)}</span>{' '}
                network.
                {!online && (
                  <span className="text-bad"> · Offline: detection paused, money is not lost.</span>
                )}
              </p>
              <p className={c9}>
                {invoice.index === null
                  ? 'This wallet has ONE fixed address; it is reused for every sale.'
                  : `Address #${invoice.index} for this sale. Do not pay it twice.`}
              </p>
              <details className={c24}>
                <summary className="cursor-pointer">The rest of the small print</summary>
                <ul className="mt-1 space-y-1">
                  <li>· A different amount needs review against this sale and your wallet.</li>
                  <li>
                    · An invoice is good for 15 minutes; a late payment is judged, not assumed.
                  </li>
                </ul>
              </details>

            </div>
          </div>
        )}

        {shown.rateMinorPerCoin !== null && (
          <p className={c6}>
            Locked price: {formatFiat({ minor: shown.rateMinorPerCoin, currency: shown.currency })} per {coinOf(shown.walletId).toUpperCase()}
            {shown.rateAt ? ` · ${shown.rateAt.slice(11, 16)} UTC` : ''}
          </p>
        )}
        <p className="v2-notice" data-payment-next>{paymentGuidance(invoice, invoiceCoin(invoice))}{leg2 && <span className="block" data-leg2-guidance>{leg2.walletLabel}: {paymentGuidance(leg2, invoiceCoin(leg2))}</span>}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void check(invoice)}
            id="tl-check"
            className="btn btn-secondary"
          >
            Check now
          </button>
          <button type="button" onClick={() => void markPaid()} className="btn btn-ghost">
            I have the money (manual)
          </button>
          <button
            type="button"
            onClick={abandon}
            className={c23}
          >
            cancel sale
          </button>
        </div>

        {status && <p className={c6}>{status}</p>}
      </section>
    );
  }

  // --- receipt --------------------------------------------------------------
  if (receipt) {
    const proofUri = receiptLink(
      receipt,
      settings.businessName,
      createRepository(appStore())
        .load()
        .accounts.find((a) => a.id === receipt.walletId)?.coin ?? 'btc',
      location.href,
      new URLSearchParams(location.search).get('demo') === '1',
      invoiceNetwork(receipt),
      leg2 ? { invoice: ledger.load().invoices.find(i => i.id === leg2.id) ?? leg2, coin: invoiceCoin(leg2), network: invoiceNetwork(leg2) } : undefined,
    );
    return (
      <section className="v2-receipt">
        {/* The same news, spoken. 'Marked paid by you' and 'seen on chain' are different claims, and a
            screen-reader user must hear which one it is — not just that something finished. */}
        <p className="sr-only" role="status" aria-live="polite" data-sale-announcer>
          {receipt.manual
            ? `Marked paid by you. ${formatCoinAmount(receipt.amountAtoms, coinOf(receipt.walletId))}. slip did not observe this payment.`
            : receipt.note === 'rehearsal'
              ? 'Rehearsal finished. Nothing was charged.'
              : `Paid — seen on chain. ${formatCoinAmount(receipt.amountAtoms, coinOf(receipt.walletId))}.`}
        </p>
        <div
          className={['flex items-start justify-between gap-3', 'v2-receipt-head']
            .filter(Boolean)
            .join(' ')}
        >
          {/* The seal is decoration over the words above and the badge beside it: the words
              carry the claim, the stamp only makes the moment feel printed. It sits inside the
              head so it lands on the card, and behind the badge so nothing is obscured. */}
          <span className="v2-seal" aria-hidden>
            {receipt.note === 'rehearsal'
              ? 'rehearsal'
              : receipt.manual
                ? 'marked by you'
                : 'seen on chain'}
          </span>
          <div>
            <p className="eyebrow">Receipt {receipt.receiptNumber ?? receipt.id}</p>
            <p
              className={[
                'figure mt-1 text-[2rem] font-bold leading-none tabular-nums',
                'v2-paid-figure',
                'v2-engrave',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              {formatCoinAmount(receipt.amountAtoms, coinOf(receipt.walletId))}
            </p>
            {<span className="v2-rule v2-rule-tight" aria-hidden />}
            <p className="mt-1 text-xs text-muted">
              <span className="v2-yours">{settings.businessName || 'Your shop'}</span>
              {' · '}
              {formatFiat({ minor: receipt.amountMinor, currency: receipt.currency })} ·{' '}
              {receipt.confirmedAt?.slice(0, 16).replace('T', ' ')}
            </p>
          </div>
          {
            <span className="shrink-0">
              <Badge
                kind={
                  receipt.note === 'rehearsal' ? 'simulated' : receipt.manual ? 'manual' : 'good'
                }
                word={
                  receipt.note === 'rehearsal'
                    ? 'rehearsal'
                    : receipt.manual
                      ? 'marked paid by you'
                      : 'seen on chain'
                }
              />
            </span>
          }
        </div>
        <h2
          role="status" aria-live="polite"
          className={`mt-2 text-sm font-semibold v2-paid${
            receipt.note !== 'rehearsal' && !receipt.manual ? ' v2-yours' : ''
          }`}
        >
          {receipt.note === 'rehearsal'
            ? 'REHEARSAL — nothing was charged'
            : receipt.manual
              ? 'Marked paid by you'
              : 'Paid — seen on chain'}
        </h2>
        {receipt.index !== null && (
          <p className={`mt-2 text-sm font-semibold text-ink v2-next-address`}>
            This sale was address #{receipt.index}. Next sale uses address #
            {ledger.book(receipt.walletId).next}.
          </p>
        )}

        <div
          className={['mt-3 flex flex-wrap items-start gap-3', 'v2-receipt-body']
            .filter(Boolean)
            .join(' ')}
        >
          <div className="v2-receipt-qr" dangerouslySetInnerHTML={{ __html: qrSvg(proofUri, 5) }} />
          <div className={c14}>
            <p className="break-all font-mono">
              <AddressText address={receipt.address} />
            </p>
            <p className="mt-1">
              {receipt.manual
                ? 'This receipt records a manual confirmation. slip did not observe a payment.'
                : isDemo || receipt.note === 'rehearsal' ? 'Simulated payment — no real money moved.' : 'slip observed this payment at this address.'}
            </p>
            <p className="mt-1">
              Receipt {receipt.receiptNumber ?? receipt.id} · Unsigned record
              <a className="block underline mt-2" href={proofUri} target="_blank" rel="noreferrer">
                Open customer receipt
              </a>
              <span className="block mt-2">
                Scan to keep this receipt, not to pay again. The link contains this record; anyone
                with it can read it.
              </span>
            </p>
          </div>
        </div>

        <ReceiptHandoff url={proofUri} />
        {overpaidBy(receipt.amountAtoms, receipt.receivedAtoms) > 0n && <p data-exception-over>{paymentGuidance(receipt, invoiceCoin(receipt))}</p>}
        {overpaidBy(receipt.amountAtoms, receipt.receivedAtoms) > 0n && (
          <p
            className="mt-3 rounded-lg border border-warn/60 bg-warn/10 p-2 text-[11px] leading-relaxed"
            data-overpaid
          >
            <strong className="text-ink">More arrived than the ask.</strong> The source reports{' '}
            {formatCoinAmount(receipt.receivedAtoms ?? 0n, coinOf(receipt.walletId))} at this address —{' '}
            {formatCoinAmount(overpaidBy(receipt.amountAtoms, receipt.receivedAtoms), coinOf(receipt.walletId))} over the{' '}
            {formatCoinAmount(receipt.amountAtoms, coinOf(receipt.walletId))} asked for. The sale still counts; the extra is at the
            same address. Worth checking the customer meant it.
          </p>
        )}

        {proof && receipt.note !== 'rehearsal' && (
          <div data-proof-row className="mt-3 flex flex-wrap items-start gap-3 border-t border-line pt-3">
            <div
              className="h-28 w-28 rounded-lg bg-white p-1"
              dangerouslySetInnerHTML={{ __html: qrSvg(formatProof(proof), 4) }}
            />
            <div className={c14}>
              <p className="text-ink">Proof the customer keeps</p>
              <p className="mt-0.5">
                Scanning this shows the invoice, the address, the amount and — if the day was
                stamped — the day digest. It is a record, not a signature: slip holds no key that
                could sign one.
              </p>
              <p className="mt-1 break-all font-mono text-[11px]">{formatProof(proof)}</p>
            </div>
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-2 pb-1">
          <button
            type="button"
            id="tl-next"
            onClick={() => void finish()}
            className={`btn btn-primary v2-charge`}
          >
            Next sale
          </button>
          <button
            type="button"
            onClick={() =>
              printReceipt(receipt, proof, settings.businessName, settings.receiptFooter)
            }
            className="btn btn-secondary"
          >
            Print receipt
          </button>
          <button
            type="button"
            onClick={() =>
              printReceipt(receipt, proof, settings.businessName, settings.receiptFooter, 'a4')
            }
            className="btn btn-secondary"
          >
            Print on A4
          </button>
          {usbSerialSupported() && receipt.note !== 'rehearsal' && (
            <button
              type="button"
              data-thermal-receipt
              onClick={() => void printThermalReceipt()}
              className="btn btn-secondary"
            >
              Print on thermal
            </button>
          )}
          {usbSerialSupported() && receipt.note !== 'rehearsal' && (
            <button
              type="button"
              data-drawer-kick
              onClick={openCashDrawer}
              className="btn btn-secondary"
            >
              Open cash drawer
            </button>
          )}
          {receipt.note !== 'rehearsal' && (
            <button
              type="button"
              data-kitchen-ticket
              onClick={() => printKitchen(receipt)}
              className="btn btn-secondary"
            >
              {t(settings.language, 'kitchen')}
            </button>
          )}
          {thermalNote && (
            <span className="w-full text-[11px] text-muted" role="status" data-thermal-note>
              {thermalNote}
            </span>
          )}
          <span className="text-[11px] text-muted">
            Saved in Books{receipt.confirmedAt ? ` — ${receipt.confirmedAt.slice(0, 10)}` : ''}
          </span>
        </div>
      </section>
    );
  }

  // --- sale building --------------------------------------------------------
  const blocked = !wallet || !payee || statusOf(payee) !== 'ready' || !totals || !chargeSats || compareStopped;
  const cats = ['All', ...categories(items)];
  const walletTakings = wallet ? takingsToday(ledger.load().invoices, wallet.id) : 0n;
  // Daily target is in sats; only shown for a BTC wallet where atoms are sats.
  const targetProgress =
    wallet && wallet.coin !== 'ltc' ? dailyTargetProgress(walletTakings, settings.dailyTargetSats) : null;
  const todayDay = new Date().toISOString().slice(0, 10);
  const todayLedger = ledger.load();
  // "Closed today" only counts when the closure still matches today's books — a new sale re-opens it.
  const todayClosed = (todayLedger.closures ?? []).some(
    (c) => c.date === todayDay && c.fingerprint === dayFingerprint(todayLedger, todayDay),
  );
  const showClosingNudge = closingNudge(settings.closingTime, new Date(), todayClosed);

  return (
    <section className="mt-6 panel" data-panel="till" data-busy-counter={busyCounter ? "on" : "off"}>
      <button className="btn btn-secondary" aria-pressed={busyCounter} onClick={toggleBusyCounter}>{busyCounter ? "Exit busy counter mode" : "Busy counter mode"}</button>
      <div
        className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 v2-till-status${wallets.length === 0 ? ' v2-open-status' : ''}`}
      >
        <span className={`badge ${online ? 'badge-pending' : 'badge-bad'} v2-watch`}>
          {online ? 'Browser online — provider checks not guaranteed' : 'Offline — not watching'}
        </span>
      </div>
      <div className="mt-1 flex items-center gap-2 v2-till-title">
        <h2 className="panel-title">Take a payment</h2>
        {firstSaleToday && wallets.length > 0 && (
          <span className="text-[11px] text-muted" data-first-sale>
            Day open · first sale
          </span>
        )}
        <button
          type="button"
          className="chip ml-auto"
          aria-expanded={showShortcuts}
          onClick={() => setShowShortcuts((v) => !v)}
          data-shortcuts-toggle
        >
          ? Shortcuts
        </button>
      </div>
      {showShortcuts && (
        <div className="mt-2 rounded-lg border border-line p-3 text-xs text-muted" data-shortcuts-panel>
          <p>
            <strong className="font-mono">/</strong> jump to item search ·{' '}
            <strong className="font-mono">Enter</strong> add the first search result or confirm an amount where a
            field asks for it · <strong className="font-mono">Esc</strong> close a dialog ·{' '}
            <strong className="font-mono">?</strong> show or hide this list. A custom amount is under Tools.
          </p>
          <p className="mt-1 text-[11px]">
            Shortcuts only fire when a text field or a dialog is not using the key — typing a price never pops a
            panel over it.
          </p>
        </div>
      )}

      <AwaitingStrip
        invoices={invoices}
        onOpen={(prior) => {
          setReceipt(null);
          setInvoice(prior);
          setStatus('picked the sale back up');
        }}
      />

      {wallets.length > 0 && (
        <OpenTill
          staff={settings.staff.map((person) => person.name)}
          shift={shift}
          counter={wallet?.label ?? ''}
          currency={settings.currency}
          busy={shiftBusy}
          error={shiftError}
          onOpen={openTill}
          onClose={closeTill}
          onHandoff={sayWhoIsOn}
        />
      )}

      {wallets.length === 0 ? (
        <div className="mt-3 v2-empty-shop">
          <p className="text-base text-ink">Tell slip where to send the money first.</p>
          <button
            type="button"
            className="btn btn-primary mt-3"
            onClick={() => window.dispatchEvent(new Event('slip:open-wizard'))}
          >
            Start setup
          </button>
        </div>
      ) : (
        <>
          {/* On a shop laptop the counter is two panes: choose and ring up on the left, the money
              and the Charge press on the right, held in place while the list scrolls (D-83). */}
          <div
            className={`lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-6 v2-two`}
          >
            <div className={`min-w-0 v2-sale`}>
              <div className={`mt-3 grid gap-2 sm:grid-cols-2 v2-wallet-row${wallets.length === 1 ? ' v2-one-wallet' : ''}`}>
                <label className="block" htmlFor="tl-wallet">
                  <span className="eyebrow">Which wallet gets the money</span>
                  <select
                    id="tl-wallet"
                    value={walletId}
                    onChange={(e) => setWalletId(e.target.value)}
                    className={c4}
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id} disabled={statusOf(w) !== 'ready'}>
                        {w.label}
                        {w.networkId === 'btc-mainnet' ? '' : ` · ${w.networkId}`}
                        {statusOf(w) !== 'ready' ? ' (not checked yet)' : ''}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {items.length === 0 && (
                <div className="mt-3 rounded-lg border border-line p-3">
                  <p className="text-xs text-muted">No items yet. Start from a template:</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {TEMPLATES.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={async () => {
                          await ledger.replaceItems(templateItems(t.id));
                          reload();
                        }}
                        className={c2}
                      >
                        {t.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {items.length > 0 && (
                <>
                  {(tabs.length > 0 || repeatable(lastSale)) && (
                    <div className="mt-3 flex flex-wrap items-center gap-1" data-tabs={tabs.length}>
                      {tabs.map((tab) => (
                        <span
                          key={tab.id}
                          className="inline-flex items-center gap-1 rounded-full border border-line px-2 py-1 text-[11px]"
                        >
                          <button
                            type="button"
                            onClick={() => resumeTab(tab)}
                            className="text-muted hover:text-ink"
                            title={`Resume ${tabLabel(tab)}`}
                          >
                            {tabLabel(tab)} ·{' '}
                            {formatFiat({
                              minor: tabSubtotalMinor({ ...tab, custom: '' }) + (parseFiatSafe(tab.custom, tab.currency ?? settings.currency) ?? 0n),
                              currency: tab.currency ?? settings.currency,
                            })}
                          </button>
                          <button
                            type="button"
                            onClick={() => saveTabs(closeTab(tabs, tab.id))}
                            aria-label={`Close ${tabLabel(tab)}`}
                            className="text-[11px] text-muted hover:text-bad"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                      {repeatable(lastSale) && (
                        <button
                          type="button"
                          onClick={repeatLast}
                          className="rounded-full border border-accent px-2 py-1 text-xs text-accent"
                        >
                          repeat last
                        </button>
                      )}
                    </div>
                  )}

                  <div className={`mt-3 flex flex-wrap gap-1 v2-cats`}>
                    {cats.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setCategory(c)}
                        aria-pressed={category === c}
                        tabIndex={2}
                        className={`rounded-full border px-3 text-[11px] ${category === c ? 'border-accent text-accent' : 'border-line text-muted'}`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                  <div className={`mt-2 flex flex-wrap items-start gap-2 v2-find`}>
                    {notice && (
                      <p className="v2-notice w-full text-base text-ink" data-cancelled>
                        {notice}
                      </p>
                    )}
                    <input
                      id="tl-search"
                      tabIndex={1}
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key !== 'Enter') return;
                        e.preventDefault();
                        const first = visible[0];
                        if (first) addLine(first);
                        window.setTimeout(() => {
                          const charge = document.getElementById(
                            'tl-charge',
                          ) as HTMLButtonElement | null;
                          if (charge && !charge.disabled) charge.focus();
                          else document.getElementById('tl-rate')?.focus();
                        }, 0);
                      }}
                      placeholder="search items"
                      aria-label="Search items"
                      className="min-w-0 flex-1 rounded-lg border border-line bg-bg p-2 text-sm outline-none focus:border-accent"
                    />
                    {query && <button type="button" className="btn btn-secondary" onClick={() => { setQuery(''); document.getElementById('tl-search')?.focus(); }}>Clear search</button>}
                    <button type="button" className="btn btn-secondary" onClick={() => setPadOpen(true)}>Keypad</button>
                    <a className="btn btn-secondary" href="#tl-cart" onClick={e => { e.preventDefault(); document.getElementById('tl-cart')?.focus(); }}>Edit sale</a>
                    <ScanToCart
                      key={settings.currency}
                      items={items}
                      currency={settings.currency}
                      onPick={addLine}
                      onAmount={(raw) => {
                        setCustom(raw);
                        setStatus(
                          'amount from the scan is in the custom field — check it, then charge',
                        );
                      }}
                    />
                  </div>
                  {favouriteItems.length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5" data-favourite-items>
                      <span className="text-[11px] text-muted">Favourites:</span>
                      {favouriteItems.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className="chip"
                          onClick={() => addLine(item)}
                        >
                          {item.emoji ? `${item.emoji} ` : ''}
                          {item.name}
                        </button>
                      ))}
                    </div>
                  )}
                  {recentItems.length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5" data-recent-items>
                      <span className="text-[11px] text-muted">Recent:</span>
                      {recentItems.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className="chip"
                          onClick={() => addLine(item)}
                        >
                          {item.emoji ? `${item.emoji} ` : ''}
                          {item.name}
                        </button>
                      ))}
                    </div>
                  )}
                  {items.length > 0 && visible.length === 0 && (
                    // A search that matches nothing used to leave blank space where the shelf should be:
                    // the till looked broken rather than empty-handed. Say what was searched for, and
                    // offer the one thing that helps — everything back on the shelf.
                    <div className="mt-3 rounded-lg border border-line p-3" data-catalog-empty>
                      <p className="text-xs text-muted">
                        Nothing on the shelf matches &ldquo;{query}&rdquo;. Search checks the item
                        name and its note.
                      </p>
                      <button
                        type="button"
                        onClick={() => setQuery('')}
                        className="btn btn-secondary mt-2 text-xs"
                      >
                        Show everything
                      </button>
                    </div>
                  )}
                  <div
                    className={`mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 v2-catalog`}
                  >
                    {visible.map((i) => {
                      const inCart = cart.find((l) => l.item.id === i.id);
                      const soldOut = i.stock !== undefined && i.stock <= 0;
                      const low = !soldOut && i.stock !== undefined && i.stock <= (i.lowStockThreshold ?? 3);
                      return (
                        <button
                          key={i.id}
                          type="button"
                          tabIndex={3}
                          onClick={() => addLine(i)}
                          aria-disabled={soldOut || undefined}
                          className={`relative flex min-h-24 flex-col justify-between rounded-xl border border-line bg-surface-2 p-3 text-left transition hover:border-accent active:scale-[0.98] v2-tile${soldOut ? ' opacity-50' : ''}`}
                        >
                          {inCart && (
                            <span
                              className="absolute right-2 top-2 rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-bg"
                              aria-label={`${inCart.quantity} in the cart`}
                            >
                              ×{inCart.quantity}
                            </span>
                          )}
                          {soldOut ? (
                            <span className="absolute left-2 top-2 rounded-full border border-line px-2 py-0.5 text-[10px] font-semibold text-secondary">
                              Sold out
                            </span>
                          ) : low ? (
                            <span className="absolute left-2 top-2 rounded-full border border-line px-2 py-0.5 text-[10px] font-semibold text-warn">
                              Low · {i.stock}
                            </span>
                          ) : null}
                          <span className="block" aria-hidden>
                            <ItemMark id={i.id} emoji={i.emoji} />
                          </span>
                          <span className="mt-2 block text-sm font-semibold leading-tight">
                            {i.name}
                          </span>
                          <span className="figure mt-1 block text-sm tabular-nums text-secondary">
                            {i.priceCurrency === 'SATS'
                              ? formatSats(i.priceMinor)
                              : formatFiat({ minor: i.priceMinor, currency: settings.currency })}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              <details className="v2-tools" key={String(busyCounter)} open={!busyCounter}>
                {<summary>Tools</summary>}
                <InfoVideo
                  src="videos/02-take-a-payment.mp4"
                  poster="videos/02-take-a-payment.jpg"
                  title="Taking a payment"
                  seconds={11}
                />
                {(wallet?.source === 'xpub' || wallet?.source === 'descriptor') && (
                  <p className="text-xs text-muted">Next address #{ledger.book(wallet.id).next}</p>
                )}
                {
                  <label className="v2-price mt-2 block" htmlFor="tl-rate">
                    <span className="eyebrow">
                      What one {coinName} is worth
                    </span>
                    <span className="v2-price-in">
                      <input
                        id="tl-rate"
                        tabIndex={4}
                        value={rate}
                        onChange={(e) => setRate(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key !== 'Enter') return;
                          e.preventDefault();
                          const charge = document.getElementById(
                            'tl-charge',
                          ) as HTMLButtonElement | null;
                          if (charge && !charge.disabled) charge.focus();
                        }}
                        inputMode="decimal"
                        placeholder="Enter price"
                        aria-label={`What one ${coinName} is worth (${settings.currency})`}
                      />
                      <span className="v2-unit" aria-hidden>
                        {settings.currency}
                      </span>
                    </span>
                  </label>
                }
                {settings.autoRate && (
                  <button type="button" className="btn btn-secondary mt-1" disabled={rateBusy}
                    onClick={() => void refresh()}>
                    {rateBusy ? 'Refreshing…' : manual ? 'Use live price' : 'Refresh price'}
                  </button>
                )}
                <div className={c25}>
                  <label className="block" htmlFor="tl-custom">
                    <span className="eyebrow">
                      Custom amount ({settings.currency}) — added to the items
                    </span>
                    <span className="v2-custom-in">
                      <input
                        id="tl-custom"
                        value={custom}
                        onChange={(e) => setCustom(e.target.value)}
                        inputMode="decimal"
                        placeholder={minorUnitsOf(settings.currency) === 0 ? '12' : '12.50'}
                        className={c5}
                      />
                      {
                        <span className="v2-unit" aria-hidden>
                          {settings.currency}
                        </span>
                      }
                    </span>

                  </label>
                  <div className="flex items-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCustom('');
                        setCart([]);
                        setTipJar(true);
                        setCategory('All');
                      }}
                      aria-pressed={tipJar}
                      className={`btn btn-secondary${tipJar ? ' v2-on' : ''}`}
                    >
                      Tip jar
                    </button>
                    {(cart.length > 0 || custom.trim() !== '') && (
                      <>
                        <button
                          type="button"
                          onClick={parkCurrent}
                          className={c18}
                        >
                          park sale
                        </button>
                        <button
                          type="button"
                          onClick={() => setCart([])}
                          className="rounded-lg border border-line px-3 py-2 text-xs text-muted"
                        >
                          clear cart
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {tipJar && settings.staff.length > 0 && (
                  <label className="mt-2 block" htmlFor="tl-staff">
                    <span className="eyebrow">Whose tips are these</span>
                    <select
                      id="tl-staff"
                      value={staffId}
                      onChange={(e) => setStaffId(e.target.value)}
                      className={c4}
                    >
                      <option value="">the shop&apos;s wallet</option>
                      {settings.staff
                        .filter((s) => wallets.some((w) => w.id === s.walletId))
                        .map((s) => (
                          <option key={s.walletId} value={s.walletId}>
                            {s.name} — their own wallet
                          </option>
                        ))}
                    </select>
                  </label>
                )}

                <label className="mt-2 flex items-start gap-2 text-xs" htmlFor="tl-split">
                  <input
                    id="tl-split"
                    type="checkbox"
                    checked={split}
                    onChange={(e) => setSplit(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    Split this sale across two wallets
                    <span className="mt-0.5 block text-[11px] text-muted">
                      Each leg gets its own address and its own QR. The receipt waits for both.
                    </span>
                  </span>
                </label>
                {split && (
                  <div className={c26}>
                    <label className="block" htmlFor="tl-split-wallet">
                      <span className="eyebrow">Second wallet</span>
                      <select
                        id="tl-split-wallet"
                        value={wallets.some(w => w.id === splitWalletId && w.id !== payee?.id && statusOf(w) === 'ready') ? splitWalletId : ''}
                        onChange={(e) => setSplitWalletId(e.target.value)}
                        className={c4}
                      >
                        <option value="">— choose —</option>
                        {wallets
                          .filter((w) => w.id !== payee?.id && statusOf(w) === 'ready')
                          .map((w) => (
                            <option key={w.id} value={w.id}>
                              {w.label}
                            </option>
                          ))}
                      </select>
                    </label>
                    {mixedSplit && <SaleRate key={otherWallet.id} id="tl-second-rate" currency={settings.currency} coin={otherWallet.coin} market={otherMarket} auto={settings.autoRate}/>}
                    <label className="block" htmlFor="tl-split-pct">
                      <span className="eyebrow">Percent to the second wallet</span>
                      <input
                        id="tl-split-pct"
                        value={splitPercent}
                        onChange={(e) => setSplitPercent(e.target.value)}
                        inputMode="numeric"
                        className={c5}
                      />
                    </label>
                  </div>
                )}
              </details>

              {rateBusy && !manual && (
                // The loading state of the price line. A price source that is slow is not a broken till,
                // and silence in this spot used to read as one.
                <p
                  className="mt-1 flex items-center gap-2 text-[11px] text-muted"
                  role="status"
                  data-rate-busy
                >
                  <span className="v2-beat" aria-hidden />
                  <span>Asking the price source… you can still type a rate in Tools.</span>
                </p>
              )}
              {(manual || market) && (
                <p className="mt-1 flex items-center gap-2 text-[11px] text-muted">
                  {market && settings.assist.freshnessRings && (
                    <FreshnessRing fetchedAt={market.fetchedAt} />
                  )}
                  <span>{market ? `${stale ? 'Expired · ' : ''}fetched ${market.fetchedAt.slice(11, 16)} UTC from ${market.source}` : 'Manual price'}</span>
                </p>
              )}
              {rateFailed && !manual && !rateBusy && (
                <Failure
                  coin={coinName}
                  kind={
                    rateFailed === 'offline' || /network|fetch|offline/i.test(rateFailed)
                      ? 'network'
                      : 'rate'
                  }
                  what="Could not refresh the price."
                  safe="Existing invoices keep their original price."
                  next="Refresh or type a price in Tools."
                  detail={rateFailed}
                />
              )}
              {sweepNote && sweepNote !== 'nothing was open to check' && (
                <p className={c9}>Open sales: {sweepNote}</p>
              )}
            </div>

            <div className={`lg:sticky lg:top-20 v2-held`} id="tl-cart" tabIndex={-1}>
              <h3 className="v2-cart-heading">
                Current sale <span>{cart.reduce((n, line) => n + line.quantity, 0)} items</span>
              </h3>
              {showClosingNudge && (
                <p
                  className="mt-2 rounded-lg border border-line bg-surface px-3 py-2 text-xs"
                  role="status"
                  data-closing-nudge
                >
                  It is past closing time ({settings.closingTime}). Close today's books in
                  History when you are ready.
                </p>
              )}
              {targetProgress && (
                <div className="mt-2 rounded-lg border border-line bg-surface px-3 py-2 text-xs" data-target>
                  <div className="flex items-center justify-between gap-2">
                    <span>
                      {t(settings.language, 'target')}: {formatSats(targetProgress.todayAtoms)} /{' '}
                      {formatSats(targetProgress.targetAtoms)}
                    </span>
                    <span className="figure">{targetProgress.percent}%</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line">
                    <div
                      className="h-full rounded-full bg-accent"
                      style={{ width: `${targetProgress.percent}%` }}
                    />
                  </div>
                  {targetProgress.met && (
                    <p className="mt-1 text-muted">Target met today.</p>
                  )}
                </div>
              )}
              {cart.length > 0 && (
                <ul className="mt-3 space-y-1 v2-cart-lines">
                  {cart.map((l) => {
                    const base = l.overrideMinor ?? l.item.priceMinor;
                    const addOn =
                      l.overrideMinor === undefined && l.item.priceCurrency === 'FIAT'
                        ? l.optionDeltaMinor
                        : 0n;
                    const unit = base + addOn;
                    return (
                      <li
                        key={l.key}
                        className="flex flex-wrap items-center gap-2 rounded-lg border border-line px-2 py-1.5 text-sm"
                      >
                        <span className="flex-1 v2-cart-name">
                          {l.item.name}
                          {l.options.length > 0 && (
                            <span className="block text-[11px] text-muted">
                              {l.options.join(', ')}
                            </span>
                          )}
                          {(l.overrideMinor !== undefined || l.discount || l.note || l.ageChecked) && (
                            <span className="block text-[11px] text-muted">
                              {l.overrideMinor !== undefined && (
                                <>
                                  price set to{' '}
                                  {l.item.priceCurrency === 'SATS'
                                    ? formatSats(l.overrideMinor)
                                    : formatFiat({ minor: l.overrideMinor, currency: settings.currency })}
                                  {' · '}
                                </>
                              )}
                              {l.discount && <>discount {describeDiscount(l.discount, settings.currency)} · </>}
                              {l.ageChecked && <>ID checked · </>}
                              {l.note && <>“{l.note}”</>}
                              <button
                                type="button"
                                className="ml-1 underline"
                                onClick={() => openLineEdit(l)}
                              >
                                edit
                              </button>
                            </span>
                          )}
                        </span>
                        <span className="figure text-[11px] text-muted">
                          {l.item.priceCurrency === 'SATS'
                            ? formatSats(unit)
                            : formatFiat({ minor: unit, currency: settings.currency })}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeLine(l.key)}
                          className={c27}
                          aria-label={`One fewer ${l.item.name}`}
                        >
                          −
                        </button>
                        <span className="figure w-6 text-center tabular-nums">{l.quantity}</span>
                        <button
                          type="button"
                          onClick={() => bumpLine(l)}
                          className={c27}
                          aria-label={`One more ${l.item.name}`}
                        >
                          +
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setUndone(l);
                            setCart((lines) => lines.filter((x) => x.key !== l.key));
                          }}
                          className={`grid h-9 w-9 place-items-center rounded-lg border border-line text-base text-secondary v2-qremove`}
                          aria-label={`Remove ${l.item.name} entirely`}
                        >
                          ×
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {undone && (
                <p
                  className="mt-2 flex items-center gap-3 rounded-lg border border-line bg-surface px-3 py-2 text-xs"
                  role="status"
                >
                  <span className="flex-1">
                    {undone.item.name} removed — {undone.quantity} ×{' '}
                    {undone.item.priceCurrency === 'SATS' ? formatSats(undone.item.priceMinor)
                      : formatFiat({ minor: undone.item.priceMinor, currency: settings.currency })}
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary px-2 py-1 text-xs"
                    onClick={() => {
                      setCart((lines) => [
                        ...lines,
                        {
                          ...undone,
                          key: `ln_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
                        },
                      ]);
                      setUndone(null);
                    }}
                  >
                    Undo
                  </button>
                  <button
                    type="button"
                    className="text-muted"
                    onClick={() => setUndone(null)}
                    aria-label="Dismiss"
                  >
                    ×
                  </button>
                </p>
              )}

              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {settings.tableService && (
                  <label className="text-xs text-secondary">
                    {t(settings.language, 'table')}
                    <input
                      type="text"
                      value={tableLabel}
                      onChange={(e) => setTableLabel(e.target.value)}
                      maxLength={16}
                      placeholder="12 or patio"
                      className="mt-1 w-full rounded-lg border border-line px-2 py-1.5 text-sm"
                    />
                  </label>
                )}
                <label className="text-xs text-secondary">
                  {t(settings.language, 'note')}
                  <input
                    type="text"
                    value={orderNote}
                    onChange={(e) => setOrderNote(e.target.value)}
                    maxLength={120}
                    placeholder="for the kitchen"
                    className="mt-1 w-full rounded-lg border border-line px-2 py-1.5 text-sm"
                  />
                </label>
                {settings.receiptMessages.length > 0 && (
                  <label className="text-xs text-secondary sm:col-span-2">
                    Receipt message
                    <select
                      value={receiptMessage}
                      onChange={(e) => setReceiptMessage(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-line px-2 py-1.5 text-sm"
                    >
                      <option value="">None</option>
                      {settings.receiptMessages.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="text-xs text-secondary sm:col-span-2">
                  {t(settings.language, 'tendered')}
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={cashGiven}
                      onChange={(e) => setCashGiven(e.target.value)}
                      placeholder={settings.currency}
                      className="w-28 rounded-lg border border-line px-2 py-1.5 text-sm"
                    />
                    {quickTenderAmounts(Number(totals?.totalMinor ?? 0n), settings.currency).map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setCashGiven(minorToInput(BigInt(amt)))}
                        className="btn btn-secondary px-2 py-1 text-xs"
                      >
                        {formatFiat({ minor: BigInt(amt), currency: settings.currency })}
                      </button>
                    ))}
                    {cashChangeNote && <span className="text-xs text-muted">{cashChangeNote}</span>}
                  </div>
                </label>
              </div>
              {totals && (
                <div className="mt-3 rounded-xl border border-line bg-surface p-3" data-totals>
                  <p className="mt-2 text-xs text-muted">
                    {formatFiat({ minor: totals.subtotalMinor, currency: settings.currency })} +{' '}
                    {formatFiat({ minor: totals.taxMinor, currency: settings.currency })} tax
                    {split
                      ? ` · ${splitPercent}% to ${wallets.find((w) => w.id === splitWalletId)?.label ?? '—'}`
                      : ''}
                  </p>
                  {
                    <p className="v2-rate-line">
                      Price used: {validRate ? `${rate} ${settings.currency}` : 'not set'}
                    </p>
                  }
                </div>
              )}

              {/* The bar stays at thumb height on a phone: the shopkeeper never scrolls to find the
              button that takes the money. */}
              <div className={`charge-bar mt-3 flex flex-wrap items-center gap-2 v2-rail`}>
                <a
                  className="v2-review-sale"
                  href="#till"
                  onClick={(event) => {
                    event.preventDefault();
                    document.getElementById('tl-cart')?.scrollIntoView({ block: 'center' });
                  }}
                >
                  Review sale · {cart.reduce((n, line) => n + line.quantity, 0)} items
                </a>
                {
                  <p className="v2-figure">
                    {totals && chargeSats !== null ? (
                      <>
                        <span className="v2-sats">
                          <span className="v2-roll" key={String(chargeSats)}>
                            <Explain id="charge">≈ {chargeLabel}</Explain>
                          </span>
                        </span>
                        <span className="v2-fiat">
                          {formatFiat({
                            minor: totals.roundedTotalMinor,
                            currency: settings.currency,
                          })}
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="v2-sats">{formatCoinAmount(0n, coin)}</span>
                        <span className="v2-fiat">{formatFiat({ minor: totals?.roundedTotalMinor ?? 0n, currency: settings.currency })}</span>
                      </>
                    )}
                  </p>
                }
                {
                  <p className="v2-rate-line">
                    {stale ? 'Price expired' : !validRate ? `${coinName} price not set`
                      : `${rate} ${settings.currency} per ${coinName}${manual ? ' · manual' : ''}`}
                  </p>
                }
                {/* Refused is not the same as absent. A disabled button cannot be reached by a keyboard or
                announced by a screen reader, so the one control that takes the money would simply not
                exist for those users — and the reason it is refused would be invisible to them. It stays
                focusable and says why (D-83). */}
                <button
                  type="button"
                  id="tl-charge"
                  onClick={() => {
                    if (blocked) return;
                    charge();
                  }}
                  aria-disabled={
                    blocked || undefined
                  }
                  aria-describedby={
                    blocked
                      ? 'tl-charge-blocker'
                      : undefined
                  }
                  className={`btn btn-primary flex-1 sm:flex-none v2-charge${
                    blocked ? ' v2-blocked' : ''
                  }`}
                >
                  {settings.assist.rehearsal ? 'Rehearse' : 'Charge'}
                  {totals && chargeSats !== null && (
                    <span className="sr-only"> {chargeLabel}</span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const opened = openCustomerDisplay();
                    setStatus(
                      opened
                        ? 'customer screen opened'
                        : 'your browser blocked the second window — allow pop-ups for slip',
                    );
                  }}
                  className="btn btn-secondary"
                >
                  Customer screen
                </button>
                <span className="text-[11px] text-muted">
                  today on this wallet: <span className="figure">{formatCoinAmount(walletTakings, wallet?.coin)}</span>
                </span>
                {/* A greyed button with no reason is a dead end. Say what is missing, and where. */}
                {(blocked) && (
                  <div className="w-full" id="tl-charge-blocker" data-charge-blocker>
                    {compareStopped ? (
                      <Failure
                        kind="chain"
                        what="The first address slip builds from this wallet does not match the one your wallet shows for address 0/0."
                        safe="Nothing was taken and nothing was sent. slip is watch-only, so a wrong match cannot move money — it can only mislabel a payment."
                        next="Open Setup, Wallets, and check that the wallet you added is the one you meant. There is no skip."
                      />
                    ) : !payee || statusOf(payee) !== 'ready' ? (
                      <Failure
                        kind="wallet"
                        what="No wallet is attached to this till, so slip has no address to show a customer."
                        safe="Nothing was taken. With no wallet there is nothing to pay and nothing to lose."
                        next="Open Setup, then Wallets, and paste a public wallet code — an xpub, a descriptor or a Lightning address."
                      />
                    ) : (
                      <p className="text-xs text-warn">
                        {stale ? 'Price expired. Refresh or type a price in Tools.'
                          : custom.trim() && parseFiatSafe(custom, settings.currency) === null
                            ? `Check the custom amount in ${settings.currency}.`
                            : !cart.length && !custom.trim() ? 'Add an item or type an amount first.'
                              : !validRate ? `Set what one ${coinName} is worth first. Open Tools to enter a checked price.`
                                : 'Check the sale total. It must be positive.'}
                      </p>
                    )}
                  </div>
                )}
              </div>
              {status && (
                <p className="v2-sale-status mt-2 text-base text-ink" role="status">
                  {status}
                </p>
              )}
            </div>
          </div>

          <AmountPad
            key={settings.currency}
            currency={settings.currency}
            open={padOpen}
            onClose={() => setPadOpen(false)}
            onAmount={(raw) => {
              setCustom(raw);
              setStatus('amount added — check it, then charge');
            }}
          />
          {optionPick && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Options for ${optionPick.name}`}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
              data-options-dialog
            >
              <div className="w-full max-w-sm rounded-2xl border border-line bg-card p-4 shadow-2xl">
                <p className="eyebrow">Options</p>
                <h3 className="mt-1 font-serif text-lg">{optionPick.name}</h3>
                <div className="mt-3 space-y-1">
                  {(optionPick.options ?? []).map((opt) => (
                    <label
                      key={opt.name}
                      className="flex items-center gap-2 rounded-lg border border-line px-2 py-1.5 text-sm"
                    >
                      <input
                        type="checkbox"
                        checked={!!optionChoice[opt.name]}
                        onChange={(e) =>
                          setOptionChoice((c) => ({ ...c, [opt.name]: e.target.checked }))
                        }
                      />
                      <span className="flex-1">{opt.name}</span>
                      <span className="figure text-xs text-muted">
                        {opt.deltaMinor > 0n
                          ? `+${
                              optionPick.priceCurrency === 'SATS'
                                ? formatSats(opt.deltaMinor)
                                : formatFiat({ minor: opt.deltaMinor, currency: settings.currency })
                            }`
                          : 'no charge'}
                      </span>
                    </label>
                  ))}
                </div>
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    className="btn btn-secondary text-xs"
                    onClick={() => setOptionPick(null)}
                  >
                    {t(settings.language, 'cancel')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary text-xs"
                    data-options-add
                    onClick={confirmOptions}
                  >
                    Add to sale
                  </button>
                </div>
              </div>
            </div>
          )}

          {agePrompt && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Check ID"
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
              data-age-dialog
            >
              <div className="w-full max-w-sm rounded-2xl border border-line bg-card p-4 shadow-2xl">
                <p className="eyebrow">Age check</p>
                <h3 className="mt-1 font-serif text-lg">{agePrompt.item.name}</h3>
                <p className="mt-2 text-sm text-secondary">
                  Check the customer's ID and confirm they are old enough. slip does not store ID
                  details — only that the check was done on this sale.
                </p>
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    className="btn btn-secondary text-xs"
                    onClick={() => setAgePrompt(null)}
                  >
                    {t(settings.language, 'cancel')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary text-xs"
                    data-age-confirm
                    onClick={confirmAge}
                  >
                    ID checked — add
                  </button>
                </div>
              </div>
            </div>
          )}

          {editLineKey && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Edit line"
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
              data-line-editor
            >
              <div className="w-full max-w-sm rounded-2xl border border-line bg-card p-4 shadow-2xl">
                <p className="eyebrow">{t(settings.language, 'discount')} · {t(settings.language, 'note')}</p>
                <h3 className="mt-1 font-serif text-lg">
                  {cart.find((l) => l.key === editLineKey)?.item.name ?? 'Line'}
                </h3>
                <label className="mt-3 block text-xs text-muted">
                  {t(settings.language, 'note')}
                  <input
                    type="text"
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                    maxLength={90}
                    placeholder="no onions"
                    className="mt-1 w-full rounded-lg border border-line bg-bg p-2 text-sm"
                  />
                </label>
                <label className="mt-3 block text-xs text-muted">
                  New price (leave empty for the menu price)
                  <input
                    type="text"
                    inputMode="decimal"
                    value={editPreviewPrice}
                    onChange={(e) => setEditPreviewPrice(e.target.value)}
                    placeholder={settings.currency}
                    className="mt-1 w-full rounded-lg border border-line bg-bg p-2 text-sm"
                  />
                </label>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <label className="text-xs text-muted">
                    {t(settings.language, 'discount')} %
                    <input
                      type="text"
                      inputMode="numeric"
                      value={editPercent}
                      onChange={(e) => {
                        setEditPercent(e.target.value);
                        setEditFixed('');
                      }}
                      className="mt-1 w-full rounded-lg border border-line bg-bg p-2 text-sm"
                    />
                  </label>
                  <label className="text-xs text-muted">
                    or fixed {settings.currency}
                    <input
                      type="text"
                      inputMode="decimal"
                      value={editFixed}
                      onChange={(e) => {
                        setEditFixed(e.target.value);
                        setEditPercent('');
                      }}
                      className="mt-1 w-full rounded-lg border border-line bg-bg p-2 text-sm"
                    />
                  </label>
                </div>
                {settings.discountPresets.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {settings.discountPresets.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        className="btn btn-secondary px-2 py-1 text-xs"
                        onClick={() => presetDiscount(BigInt(Math.round(p.bps)))}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                )}
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    className="btn btn-secondary text-xs"
                    onClick={() => setEditLineKey(null)}
                  >
                    {t(settings.language, 'cancel')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary text-xs"
                    data-line-save
                    onClick={() => {
                      const needsApproval =
                        !!settings.managerPinHash &&
                        !!settings.managerPinSalt &&
                        (editPreviewPrice.trim() !== '' ||
                          editPercent.trim() !== '' ||
                          editFixed.trim() !== '');
                      if (needsApproval) withManager('Apply a discount or new price', saveLineEdit);
                      else saveLineEdit();
                    }}
                  >
                    {t(settings.language, 'save')}
                  </button>
                </div>
              </div>
            </div>
          )}

          <ManagerGate
            open={!!managerAction}
            salt={settings.managerPinSalt}
            hash={settings.managerPinHash}
            title={managerTitle}
            onCancel={() => setManagerAction(null)}
            onOk={() => {
              const run = managerAction;
              setManagerAction(null);
              run?.();
            }}
          />
        </>
      )}
    </section>
  );
}

/**
 * A printed receipt is paper, and paper is ink. This builds a white sheet with black text in its
 * own window instead of calling window.print() on the dark till, which would either waste a
 * cartridge or come out unreadable.
 */
function printReceipt(
  invoice: Invoice,
  proof: ReceiptProof | null,
  shopName: string,
  footer: string,
  page: 'roll' | 'a4' = 'roll',
): void {
  const esc = (s: string) =>
    s.replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c]!);
  const at = (invoice.confirmedAt ?? invoice.createdAt).slice(0, 16).replace('T', ' ');
  const status =
    invoice.note === 'rehearsal'
      ? 'REHEARSAL — nothing was charged'
      : invoice.manual
        ? 'Marked paid by you'
        : 'Paid — seen on chain';
  const overpaid = overpaidBy(invoice.amountAtoms, invoice.receivedAtoms);
  const observed = invoice.manual
    ? 'slip did not observe a payment. This is a record of what you marked.'
    : invoice.note === 'rehearsal'
      ? 'This is a rehearsal. Nothing was charged.'
      : 'slip observed this payment at the address above.';
  const body = `<h1>${esc(shopName || 'slip')}</h1>
<div class="when">${esc(at)} UTC</div>
<div class="big">${formatSats(invoice.amountAtoms)}</div>
<div class="fiat">${esc(formatFiat({ minor: invoice.amountMinor, currency: invoice.currency }))}</div>
<div class="status ${invoice.manual || invoice.note === 'rehearsal' ? 'status-manual' : ''}">${esc(status)}</div>
<table>
  <tr><td>Receipt</td><td>${esc(invoice.receiptNumber ?? invoice.id)}</td></tr>
  <tr><td>Address</td><td><code>${esc(invoice.address)}</code></td></tr>
  <tr><td>Index</td><td>${invoice.index === null ? 'fixed address' : `#${invoice.index}`}</td></tr>
  ${overpaid > 0n ? `<tr><td>Received</td><td>${esc(formatSats(invoice.receivedAtoms ?? 0n))} — ${esc(formatSats(overpaid))} more than asked</td></tr>` : ''}
</table>
<p class="note">${observed}</p>
${proof ? `<p class="note">Proof</p><code>${esc(formatProof(proof))}</code>` : ''}
<div class="foot">${esc(footer || 'Thank you')}<br>slip · watch-only · no keys, no server</div>`;
  const html =
    page === 'a4'
      ? `<!doctype html><title>receipt ${esc(invoice.id)}</title>
<style>
  @page { size: A4; margin: 18mm }
  html, body { margin: 0; background: #fff; color: #000 }
  body { font: 16px/1.45 Palatino, Georgia, serif }
  .page { width: 174mm; margin: 0 auto; padding-top: 8mm }
  .rule { border-top: 3px solid #000; border-bottom: 1px solid #000; height: 4px; margin: 0 0 14px }
  h1 { font-size: 36px; font-weight: 500; line-height: 1.1; margin: 0 }
  .when { margin-top: 6px; font: 14px/1.4 ui-monospace, Menlo, monospace }
  .big { margin: 22px 0 0; font-size: 52px; font-weight: 700; letter-spacing: -0.03em; line-height: 1 }
  .fiat { margin: 6px 0 14px; font-size: 20px }
  .status { display: inline-block; border: 2px solid #000; padding: 6px 10px; font: 700 16px/1.2 ui-monospace, Menlo, monospace }
  .status-manual { border-style: dashed }
  table { width: 100%; margin-top: 22px; border-collapse: collapse; font: 15px/1.45 ui-monospace, Menlo, monospace }
  td { padding: 8px 0; border-bottom: 1px solid #000; vertical-align: top }
  td:first-child { width: 32mm }
  code { font-size: 14px; word-break: break-all }
  .note { margin: 16px 0 0 }
  .foot { margin-top: 28px; padding-top: 10px; border-top: 1px solid #000; font: 13px/1.45 ui-monospace, Menlo, monospace }
</style>
<div class="page"><div class="rule"></div>${body}</div>`
      : `<!doctype html><title>receipt ${esc(invoice.id)}</title>
<style>
  @page { size: 80mm auto; margin: 4mm }
  body { width: 72mm; font: 16px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace; color: #000; background: #fff; margin: 0 }
  .tear { height: 10px; margin: 0 0 8px; background: radial-gradient(circle at 8px 0, #fff 7px, #000 7.5px) 0 0 / 16px 10px repeat-x }
  h1 { font: 22px/1.2 Palatino, Georgia, serif; margin: 0 0 4px }
  .when { }
  .big { font-size: 28px; font-weight: 700; margin: 6px 0 }
  .fiat { }
  hr, .rule { border: 0 }
  table { width: 100%; border-collapse: collapse }
  td { padding: 4px 0; vertical-align: baseline; border-bottom: 1px dotted #000 }
  td:last-child { text-align: right }
  code { font-size: 14px; word-break: break-all }
  .status { display: inline-block; margin-top: 8px; border: 2px solid #000; padding: 4px 8px; font-weight: 700; font-size: 16px }
  .status-manual { border-style: dashed }
  .note { }
  .foot { margin-top: 8px; border-top: 1px dotted #000; padding-top: 8px }
</style>
<div class="tear" aria-hidden="true"></div>${body}`;
  openPrintable(
    html,
    page === 'a4' ? 'slip-receipt-a4' : 'slip-receipt',
    page === 'a4' ? 'width=840,height=1120' : 'width=380,height=620',
  );
}

function parseFiatSafe(text: string, currency: string): bigint | null {
  try {
    return parseFiat(text, currency).minor;
  } catch {
    return null;
  }
}

function describeDiscount(
  d: { kind: 'percent'; bps: bigint } | { kind: 'fixed'; minor: bigint },
  currency: string,
): string {
  return d.kind === 'percent'
    ? `${Number(d.bps) / 100}%`
    : formatFiat({ minor: d.minor, currency });
}
