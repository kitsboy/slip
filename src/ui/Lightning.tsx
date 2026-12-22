import { c0, c4, c5, c6, c11, c13, c14 } from './classes';
/**
 * Lightning, the way a café actually takes it: no node, no channel, no credential.
 *
 * The merchant's Lightning address (you@wallet.example) is public, so slip can ask that wallet's
 * own LNURL-pay endpoint for an invoice at the exact amount. If the endpoint offers a `verify`
 * URL, the payment can be watched to settlement — which is the only Lightning "paid" this app
 * will ever show. If it does not, the screen says the payment cannot be auto-checked, because
 * guessing is how a till marks a coffee paid that never was.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useMarketRate } from './useMarketRate';
import { priceSale, SaleRate } from './SaleRate';
import { createLedger } from '../core/ledger';
import {
  fetchPayParams,
  lightningUri,
  parseLightningAddress,
  probeVerify,
  requestInvoice,
  verifyPayment,
} from '../core/providers/lnurl';
import { loadSettings } from '../core/settings';
import { formatFiat, formatSats, parseFiat } from '../core/money';
import { renderQrSvg } from '../core/qr';
import { isDemo, store as appStore } from '../core/storage';

interface Live extends ReturnType<typeof priceSale> {
  readonly address: string;
  readonly pr: string;
  readonly verifyUrl: string | null;
  readonly createdAt: string;
}

export default function Lightning() {
  const settings = loadSettings(appStore()).settings;
  const ledger = useMemo(() => createLedger(appStore()), []);
  // A demo shop has a pretend Lightning address already filled in: one less thing to invent before
  // a visitor can see the whole flow work. It resolves against the simulator, never the internet.
  const [address, setAddress] = useState(() => (isDemo ? 'till@demo.local' : ''));
  const [amount, setAmount] = useState('');
  useEffect(()=>{ setAmount(''); },[settings.currency]);
  const market = useMarketRate('btc', settings);
  const [memo, setMemo] = useState('');
  const [live, setLive] = useState<Live | null>(null);
  const [status, setStatus] = useState<string>('');
  const [settled, setSettled] = useState(false);
  // Whether this wallet's verify link actually answers. 'none' = the service did not offer
  // one; 'ready' = it answered a LUD-21 check before payment; 'broken' = it was offered but
  // did not answer, so the till says "check it in your wallet" instead of waiting forever.
  const [verify, setVerify] = useState<'none' | 'ready' | 'broken'>('none');
  const [verifyDetail, setVerifyDetail] = useState('');
  const failures = useRef(0);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    if (timer.current) window.clearInterval(timer.current);
    if (!live?.verifyUrl || verify !== 'ready' || settled) return;
    let stopped = false;
    timer.current = window.setInterval(async () => {
      if (stopped) return;
      try {
        const r = await verifyPayment(live.verifyUrl!);
        failures.current = 0;
        if (r.settled) {
          await ledger.putInvoice({
            id: `inv_ln_${Date.now().toString(36)}`,
            walletId: `ln:${live.address}`,
            walletLabel: 'Lightning',
            address: live.address,
            index: null,
            amountAtoms: live.sats,
            amountMinor: live.minor,
            currency: live.currency,
            rateMinorPerCoin: live.rateMinorPerCoin,
            rateAt: live.rateAt,
            lines: [],
            createdAt: live.createdAt,
            expiresAt: live.createdAt,
            status: 'complete',
            seenAt: live.createdAt,
            confirmedAt: new Date().toISOString(),
            manual: false,
            note: 'lightning · LNURL-verify',
          });
          setSettled(true);
          setStatus('settled — the wallet confirmed it');
        }
      } catch (e) {
        failures.current += 1;
        if (failures.current >= 2) {
          stopped = true;
          if (timer.current) window.clearInterval(timer.current);
          setVerify('broken');
          setVerifyDetail(e instanceof Error && e.message ? e.message : 'the verifier did not answer');
          setStatus('the wallet’s verify link stopped answering — check the invoice in your wallet; slip cannot auto-confirm this sale');
        } else {
          setStatus(e instanceof Error ? e.message : 'the verifier did not answer');
        }
      }
    }, 5000);
    return () => {
      stopped = true;
      if (timer.current) window.clearInterval(timer.current);
    };
  }, [live, settled, verify, ledger]);

  async function generate() {
    setSettled(false);
    setLive(null);
    setStatus('');
    setVerify('none');
    setVerifyDetail('');
    failures.current = 0;
    if (!parseLightningAddress(address)) {
      setStatus('that is not a Lightning address — it looks like name@wallet.example');
      return;
    }
    try {
      const minor = parseFiat(amount, settings.currency).minor;
      priceSale(market, settings.currency, minor);
      setStatus('asking the wallet for an invoice…');
      const params = await fetchPayParams(address);
      const price = priceSale(market, settings.currency, minor);
      const invoice = await requestInvoice(params, price.sats, memo.trim() ? { comment: memo.trim() } : {});
      // Before showing the code, ask the verify link whether this wallet can actually be
      // checked. A link that was offered but does not answer is caught here, while the
      // merchant still has the customer in front of them, not five minutes later.
      let checked: 'none' | 'ready' | 'broken' = 'none';
      let detail = '';
      if (invoice.verifyUrl) {
        const probe = await probeVerify(invoice.verifyUrl);
        checked = probe.reachable ? 'ready' : 'broken';
        detail = probe.reachable ? '' : probe.detail;
      }
      setVerify(checked);
      setVerifyDetail(detail);
      setLive({
        address,
        pr: invoice.pr,
        verifyUrl: invoice.verifyUrl,
        ...price,
        createdAt: new Date().toISOString(),
      });
      setStatus(
        checked === 'ready'
          ? 'invoice ready — slip will watch it settle'
          : checked === 'broken'
            ? `invoice ready — but this wallet’s verify link did not answer (${detail}). Check the payment in your wallet; slip cannot auto-confirm this sale.`
            : 'invoice ready — this wallet offers no verify URL, so settlement cannot be auto-checked',
      );
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'the wallet did not return an invoice');
    }
  }

  return (
    <section className="mt-6 panel" data-panel="lightning">
      <p className="eyebrow">Lightning</p>
      <h2 className="panel-title mt-1">Take a Lightning payment</h2>
      <p className={c0}>
        Your Lightning address is public, so slip can ask your own wallet for an invoice at the
        exact amount. No node, no channel, no credential — and nothing here can spend.
      </p>

      <div className={c11}>
        <label className="block" htmlFor="ln-addr">
          <span className="eyebrow">Lightning address</span>
          <input
            id="ln-addr"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="shop@getalby.com"
            className={c5}
          />
        </label>
        <label className="block" htmlFor="ln-amt">
          <span className="eyebrow">Amount ({settings.currency})</span>
          <input
            id="ln-amt"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal"
            placeholder={settings.currency === 'JPY' ? '450' : '4.50'}
            className={c5}
          />
        </label>
        <SaleRate id="ln-rate" currency={settings.currency} market={market} auto={settings.autoRate} />
        <label className="block" htmlFor="ln-memo">
          <span className="eyebrow">Note (optional)</span>
          <input
            id="ln-memo"
            value={memo}
            onChange={(e) => setMemo(e.target.value)}
            placeholder="two coffees"
            className={c4}
          />
        </label>
      </div>

      <button
        type="button"
        onClick={() => void generate()}
        className="btn btn-primary mt-2"
      >
        Request invoice
      </button>

      {status && <p className={c6}>{status}</p>}

      {live && (
        <div className={c13}>
          <div
            className="qr-pocket h-48 w-48"
            dangerouslySetInnerHTML={{ __html: renderQrSvg(lightningUri(live.pr), { scale: 5, margin: 2 }) }}
          />
          <div className={c14}>
            <p className="figure text-sm text-ink">{formatSats(live.sats)}</p>
            <p>
              {formatFiat({ minor: live.minor, currency: live.currency })} · to {live.address}
            </p>
            <p>{live.description}</p>
            <p className="mt-1 break-all font-mono text-[11px]">{live.pr.slice(0, 64)}…</p>
            {isDemo && (
              <p className="mt-1 text-[11px] text-warn">
                Pretend invoice — no real wallet can pay this. The demo settles it for you in a few
                seconds so the whole flow can be seen.
              </p>
            )}
            <p
              className={`mt-2 ${settled ? 'text-ok' : 'text-warn'}`}
              data-ln-verify={verify}
            >
              {settled
                ? 'Settled — this payment was confirmed by the wallet itself.'
                : verify === 'ready'
                  ? 'Waiting. slip asks the wallet every 5 seconds; only its answer counts.'
                  : verify === 'broken'
                    ? `This wallet’s verify link did not answer${verifyDetail ? ` (${verifyDetail})` : ''}. Check the payment in your wallet — slip cannot auto-confirm it, so mark the sale by eye and the receipt will say it was manual.`
                    : 'No verify URL from this wallet: mark the sale by eye, and the receipt will say it was manual.'}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
