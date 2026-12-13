import { c4, c5, c10, c19, c20, c21, c22, c23, c24, c26, c31, c33, c34, c35, c37, c44, c45, c46 } from './classes';
/**
 * Counters — one account per till, and the staff hand-off.
 *
 * The product question this answers: "can I hand the device to an employee at the same
 * shop and have the takings land in the right place?" Yes — each counter is its own
 * BIP-85-derived child account (imported as an xpub, never derived here), and handing
 * the till over names who is holding it and which counter it is ringing into.
 *
 * Honest stage: this build takes payments — the till ships. Accounts live on this device only;
 * a hand-off names who is holding the counter and which counter it is ringing into.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ACCOUNT_PURPOSES,
  WALLET_COLOURS,
  colourHex,
  createMemoryStore,
  createRepository,
  purposeLabel,
  statusOf,
  validateAccountInput,
  type CounterAccount,
  type Repository,
} from '../core/accounts';
import { hashPin, isValidPin, validateHandoff, verifyPin } from '../core/pin';
import { createLedger } from '../core/ledger';
import WalletPicker from './WalletPicker';
import { CameraCapture } from './Scan';
import { publicCodeFromScan } from '../core/scanner';
import { buildHandover } from '../core/handover';
import { paymentUri } from '../core/qr';
import { renderQrSvg } from '../core/qr';
import type { Coin, NetworkId } from '../core/network';
import type { ScriptType, SecretKind } from '../core/keys';
import { assertNotSecret, SecretRefused } from '../core/keys';
import { loadSettings } from '../core/settings';
import { fetchAddressActivity, formatAtoms, targetFor } from '../core/providers/esplora';
import type { AccountPurpose, WalletColour } from '../core/accounts';
import { store as appStore } from '../core/storage';
import InfoVideo from './InfoVideo';
import Tech from './Tech';
import AddressText from './AddressText';
import { setCompareStopped } from '../core/compare-stop';

const NETWORKS: Array<{ id: NetworkId; coin: Coin; label: string }> = [
  { id: 'btc-mainnet', coin: 'btc', label: 'Bitcoin' },
  { id: 'btc-signet', coin: 'btc', label: 'Bitcoin Signet' },
  { id: 'btc-testnet4', coin: 'btc', label: 'Bitcoin Testnet4' },
  { id: 'ltc-mainnet', coin: 'ltc', label: 'Litecoin' },
  { id: 'ltc-testnet', coin: 'ltc', label: 'Litecoin Testnet' },
];

const SCRIPTS: Array<{ id: ScriptType; label: string }> = [
  { id: 'p2wpkh', label: 'Native segwit' },
  { id: 'p2sh-p2wpkh', label: 'Nested segwit' },
  { id: 'p2pkh', label: 'Legacy' },
];

/**
 * localStorage is unavailable on `file://` in some browsers and inside hardened
 * WebViews. A till that opens from disk must still work, so fall back to memory and
 * say so in the UI rather than throwing on first render.
 */
const STORAGE_KEY_PROBE = 'slip.storage.probe';
const memoryFallback = createMemoryStore();
let usingMemory = false;

function repo(): Repository {
  try {
    const ls = appStore();
    ls.getItem(STORAGE_KEY_PROBE); // throws when storage is blocked, not when it is empty
    return createRepository(ls);
  } catch {
    usingMemory = true;
    return createRepository(memoryFallback);
  }
}

export function isUsingMemoryStore(): boolean {
  return usingMemory;
}

export default function Counters() {
  const [accounts, setAccounts] = useState<CounterAccount[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [staff, setStaff] = useState<string | null>(null);
  const [pinSet, setPinSet] = useState(false);

  // add-account form
  const [label, setLabel] = useState('');
  const [networkId, setNetworkId] = useState<NetworkId>('btc-mainnet');
  const [scriptType, setScriptType] = useState<ScriptType | 'auto'>('auto');
  const [xpub, setXpub] = useState('');
  const [scanMiss, setScanMiss] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<SecretKind | null>(null);
  const [checked, setChecked] = useState(false);
  const [matchStop, setMatchStop] = useState(false);
  const [colour, setColour] = useState<WalletColour>('orange');
  const [purpose, setPurpose] = useState<AccountPurpose>('till');
  const [note, setNote] = useState('');
  const [balances, setBalances] = useState<Record<string, { text: string; source: string; at: string }>>({});
  const [message, setMessage] = useState<{ kind: 'ok' | 'warn' | 'bad'; text: string } | null>(null);

  // which account's receive QR is open (address 0/0 only — a preview, never an invoice)
  const [qrFor, setQrFor] = useState<string | null>(null);

  // hand-off form
  const [staffInput, setStaffInput] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [newPin, setNewPin] = useState('');

  // Reading and announcing are separate on purpose: a panel that dispatches the change
  // event must not also listen to it, or refresh() calls itself forever.
  const readState = useCallback(() => {
    const r = repo();
    setAccounts(r.load().accounts);
    setActiveId(r.load().activeAccountId);
    setStaff(r.currentStaff());
    setPinSet(Boolean(r.pinHash()));
  }, []);

  const refresh = useCallback(() => {
    readState();
    // Sibling panels (Backup, Settings) read the same store; tell them it moved rather
    // than duplicating state and letting one panel act on a stale list.
    window.dispatchEvent(new Event('slip:data-changed'));
  }, [readState]);

  useEffect(() => {
    readState();
    const onChange = () => readState();
    window.addEventListener('slip:data-changed', onChange);
    return () => window.removeEventListener('slip:data-changed', onChange);
  }, [readState]);

  const coin = useMemo(() => NETWORKS.find((n) => n.id === networkId)?.coin ?? 'btc', [networkId]);

  const validation = useMemo(() => {
    if (!xpub.trim()) return null;
    return validateAccountInput({
      label: label || 'account',
      xpub,
      coin,
      networkId,
      colour,
      purpose,
      note,
      ...(scriptType === 'auto' ? {} : { scriptType }),
    });
  }, [xpub, label, coin, networkId, scriptType, colour, purpose, note]);

  const activeAccount = accounts.find((a) => a.id === activeId) ?? null;

  /**
   * Live balance for one address, from the configured explorer (public by default).
   * It is explicitly ONE address — address 0/0 — not "the wallet", because slip does not
   * scan a whole chain and saying otherwise would be a lie with a number attached.
   */
  async function checkBalance(account: CounterAccount) {
    const { settings } = loadSettings(appStore());
    const target = targetFor(account.networkId, settings.explorerUrl);
    if (!target) {
      setBalances((b) => ({
        ...b,
        [account.id]: { text: 'no explorer', source: 'none configured', at: '—' },
      }));
      return;
    }
    setBalances((b) => ({ ...b, [account.id]: { text: 'checking…', source: '', at: '' } }));
    try {
      const activity = await fetchAddressActivity(target, account.firstAddress);
      setBalances((b) => ({
        ...b,
        [account.id]: {
          text: `${formatAtoms(activity.confirmedBalanceAtoms, account.coin)} · ${activity.receivedAtoms > 0n ? 'used' : 'unused'}`,
          source: target.kind === 'public' ? new URL(target.baseUrl).host : 'your node',
          at: activity.fetchedAt.slice(11, 16),
        },
      }));
    } catch (e) {
      setBalances((b) => ({
        ...b,
        [account.id]: {
          text: e instanceof Error ? e.message : 'lookup failed',
          source: target.kind === 'public' ? new URL(target.baseUrl).host : 'your node',
          at: '—',
        },
      }));
    }
  }

  function addAccount() {
    if (!validation || !validation.ok) return;
    if (!checked) {
      setMessage({
        kind: 'warn',
        text: 'Open your wallet first and compare address 0/0. Tick the box only when it matches.',
      });
      return;
    }
    const r = repo();
    const account = r.addAccount(validation);
    r.acknowledge(account.id);
    void r.recordShift('account-added', account, null, `${account.scriptType} · ${account.networkId}`);
    void r.recordShift('acknowledge', account, null, 'address 0/0 confirmed against the wallet');
    refresh();
    setMessage({
      kind: 'ok',
      text: `${account.label} saved and checked. The first address is on screen in groups of four — check the bold ends.`,
    });
    setLabel('');
    setXpub('');
    setChecked(false);
  }

  async function handOver() {
    if (!activeAccount && accounts.length > 0) {
      // choose the first ready account as the one to hand over
      const ready = accounts.find((a) => statusOf(a) === 'ready');
      if (!ready) {
        setMessage({ kind: 'bad', text: 'No checked account to hand over yet.' });
        return;
      }
    }
    const target = activeAccount ?? accounts.find((a) => statusOf(a) === 'ready') ?? null;
    const verdict = validateHandoff(
      { staffName: staffInput, accountId: target?.id ?? pendingAccountId, ...(pinInput ? { pin: pinInput } : {}) },
      {
        accountExists: Boolean(target),
        accountAcknowledged: target ? statusOf(target) === 'ready' : false,
        currentStaff: staff,
        pinSet,
      },
    );
    if (!verdict.ok) {
      setMessage({ kind: 'bad', text: verdict.reason });
      return;
    }

    const storedHash = repo().pinHash();
    if (storedHash) {
      const ok = await verifyPin(pinInput, storedHash);
      if (!ok) {
        setMessage({ kind: 'bad', text: 'That PIN is not right.' });
        return;
      }
    }

    repo().setHandoff(verdict.accountId, verdict.staffName);
    void repo().recordShift('handoff', target, verdict.staffName, 'till handed over');
    refresh();
    // The next person should not have to guess what is in flight. The note is built from state
    // that already exists — nothing is invented.
    const settings = loadSettings(appStore()).settings;
    if (settings.assist.handoverNote) {
      const ledger = createLedger(appStore());
      const data = ledger.load();
      const today = new Date().toISOString().slice(0, 10);
      const note = buildHandover({
        staffName: staff,
        parkedTabs: (() => {
          try {
            return (JSON.parse(appStore().getItem('slip.tabs.v1') ?? '[]') as unknown[]).length;
          } catch {
            return 0;
          }
        })(),
        openSales: data.invoices.filter((i) => i.status === 'awaiting' || i.status === 'seen').length,
        refundsToday: data.refunds.filter((r) => r.at.startsWith(today)).length,
        takingsToday: data.invoices
          .filter((i) => i.status === 'complete' && i.createdAt.slice(0, 10) === today)
          .reduce((s, i) => s + i.amountAtoms, 0n),
        rateAgeSeconds: null,
      });
      setMessage({ kind: 'ok', text: `Till handed to ${verdict.staffName}. ${note.lines.join(' · ')}` });
    } else {
      setMessage({ kind: 'ok', text: `Till handed to ${verdict.staffName}.` });
    }
    setStaffInput('');
    setPinInput('');
  }

  async function savePin() {
    if (!isValidPin(newPin)) {
      setMessage({ kind: 'bad', text: 'The PIN is 4 to 8 digits.' });
      return;
    }
    repo().setPin(await hashPin(newPin));
    void repo().recordShift('pin-set', null, null, 'till PIN set (hash stored, never the PIN)');
    setNewPin('');
    refresh();
    setMessage({ kind: 'ok', text: 'Till PIN set. Only the hash is stored on this device.' });
  }

  // Which account a fresh hand-off would use (the checked one selected below).
  const [pendingAccountId, setPendingAccountId] = useState<string>('');

  return (
    <section className="mt-6 panel" data-panel="wallets">
      <div className="flex items-center gap-2">
        <h2 className="panel-title">Wallets &amp; staff hand-off</h2>
        <InfoVideo
          src="videos/06-your-counters.mp4"
          poster="videos/06-your-counters.jpg"
          title="Your counters"
          seconds={10}
        />
      </div>
      <p className={c20}>
        Tell slip where your money should land. Your wallet app can give you a public code for
        that — copy it here and slip will watch it. It can see money arrive; it can never move it.
      </p>
      {(
        <ol className="v2-stages">
          <li>1. Name the shop</li>
          <li>2. Add a wallet</li>
          <li>3. Check address 0</li>
        </ol>
      )}
      <p className={c21}>
        One entry per wallet you need to watch — your own, your employer&apos;s, your parents&apos; —
        each with its own colour and label so you can tell them apart at a glance.
      </p>

      <Tech>
        <p className={c21}>
          The code is any of: an <span className="text-ink">xpub</span>, a{' '}
          <span className="text-ink">BIP-380 descriptor</span> (multisig included), a single public
          key, or a plain address. For a <span className="text-ink">BIP-85</span> child account you
          import the child xpub your own signer produced — slip never derives BIP-85 itself, because
          that needs your master key.
        </p>
      </Tech>

      {staff && (
        <p className="mt-3 rounded-lg border border-accent p-3 text-sm">
          Held by <span className="font-semibold text-accent">{staff}</span>
          {activeAccount ? ` · ${activeAccount.label}` : ''}
          <button
            type="button"
            onClick={() => {
              repo().clearHandoff();
              void repo().recordShift('return', activeAccount, staff, 'till returned');
              refresh();
            }}
            className="ml-3 rounded border border-line px-2 text-xs text-muted hover:text-ink"
          >
            return till
          </button>
        </p>
      )}

      {accounts.length === 0 && (
        <p className="mt-3 text-sm text-ink">Next step: paste your public code below. That is how a sale lands in your own wallet.</p>
      )}
        <ul className="mt-4 space-y-2">
          {accounts.map((a) => (
            <li key={a.id} className="rounded-lg border border-line p-3">
              <div className={c19}>
                <span className="flex items-center gap-2 text-sm font-medium">
                  <span
                    aria-hidden
                    className="inline-block h-3 w-3 shrink-0 rounded-full"
                    style={{ backgroundColor: colourHex(a.colour) }}
                  />
                  {a.label}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[11px] uppercase tracking-[0.08em] ${
                    statusOf(a) === 'ready' ? 'border-good text-good' : 'border-warn text-warn'
                  }`}
                >
                  {statusOf(a) === 'ready' ? 'checked' : 'needs your check'}
                </span>
              </div>
              <p className="mt-1 break-all font-mono text-[11px] text-muted">
                <AddressText address={a.firstAddress} />
              </p>
              {(a.source === 'xpub' || a.source === 'descriptor') && (
                <div className={c44}>
                  <div
                    className="v2-pair-qr shrink-0 rounded-xl bg-white p-2"
                    dangerouslySetInnerHTML={{ __html: renderQrSvg(a.xpub, { scale: 4, margin: 4 }) }}
                  />
                  <p className="text-sm text-ink">
                    HD wallet. This is your public code. Each sale gets the next address. Anyone who scans it can see every address. slip cannot spend it.
                  </p>
                </div>
              )}
              <p className="mt-0.5 text-[11px] uppercase tracking-[0.08em] text-muted">
                {WALLET_COLOURS.find((c) => c.id === a.colour)?.label ?? '—'} ·{' '}
                {purposeLabel(a.purpose)} · {a.networkId} · {a.scriptType} · fp {a.fingerprintHex}
              </p>
              {a.note && <p className="mt-0.5 text-[11px] text-muted">{a.note}</p>}
              <div className={c45}>
                <button
                  type="button"
                  onClick={() => void checkBalance(a)}
                  className={c10}
                >
                  check balance
                </button>
                {balances[a.id] && (
                  <span className="text-[11px] text-muted">
                    <span className="figure text-ink">{balances[a.id]!.text}</span> · from{' '}
                    {balances[a.id]!.source} at {balances[a.id]!.at}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setQrFor(qrFor === a.id ? null : a.id)}
                className={c46}
              >
                {qrFor === a.id ? 'hide QR' : 'address 0/0 QR'}
              </button>
              {qrFor === a.id && (
                <div className={c44}>
                  {/* Our own generated SVG — the only markup injected here, and its content
                      is a QR matrix, not merchant text. */}
                  <div
                    className="v2-pair-qr rounded-lg bg-white p-2"
                    dangerouslySetInnerHTML={{
                      __html: renderQrSvg(
                        paymentUri(a.coin === 'ltc' ? 'litecoin' : 'bitcoin', {
                          address: a.firstAddress,
                          label: a.label,
                        }),
                        { scale: 6, margin: 2 },
                      ),
                    }}
                  />
                  <p className="text-[11px] leading-relaxed text-muted">
                    <span className="text-warn">Preview only.</span> These are the first addresses of
                    this counter, not an invoice. A real sale will reserve a fresh index before any
                    QR is shown.
                    <br />
                    <span className="font-mono break-all">
                      <AddressText address={a.firstAddress} />
                    </span>
                  </p>
                </div>
              )}
              {statusOf(a) !== 'ready' && (
                <button
                  type="button"
                  onClick={() => {
                    repo().acknowledge(a.id);
                    void repo().recordShift('acknowledge', a, null, 'address 0/0 confirmed against the wallet');
                    refresh();
                    setMessage({ kind: 'ok', text: `${a.label} marked as checked against your wallet.` });
                  }}
                  className={c46}
                >
                  I compared address 0/0 with my wallet
                </button>
              )}
            </li>
          ))}
        </ul>

      <div className="mt-5 border-t border-line pt-4">
        <h3 className="text-sm font-semibold">Add a wallet</h3>
        <p className="mt-1 text-sm text-ink">
          <strong>1. Name this wallet.</strong> Choose the same network as in your wallet. Leave Script on Auto unless you know the address type.
        </p>
        <div className={c26}>
          <label className="block" htmlFor="ct-label">
            <span className={c22}>Name</span>
            <input
              id="ct-label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Front counter"
              className={c4}
            />
          </label>
          <label className="block" htmlFor="ct-network">
            <span className={c22}>Network</span>
            <select
              id="ct-network"
              value={networkId}
              onChange={(e) => setNetworkId(e.target.value as NetworkId)}
              className={c4}
            >
              {NETWORKS.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block" htmlFor="ct-script">
            <span className={c22}>Script</span>
            <select
              id="ct-script"
              value={scriptType}
              onChange={(e) => setScriptType(e.target.value as ScriptType | 'auto')}
              className={c4}
            >
              <option value="auto">Auto from prefix</option>
              {SCRIPTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className={c26}>
          <label className="block" htmlFor="ct-purpose">
            <span className={c22}>What is it for</span>
            <select
              id="ct-purpose"
              value={purpose}
              onChange={(e) => setPurpose(e.target.value as AccountPurpose)}
              className={c4}
            >
              {ACCOUNT_PURPOSES.map((p2) => (
                <option key={p2.id} value={p2.id}>
                  {p2.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block" htmlFor="ct-note">
            <span className={c22}>Note (optional)</span>
            <input
              id="ct-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="mum's rent account"
              className={c4}
            />
          </label>
        </div>

        <fieldset className="mt-2">
          <legend className={c22}>
            Colour — <span className="text-ink">{WALLET_COLOURS.find((c) => c.id === colour)?.label}</span>
          </legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {WALLET_COLOURS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setColour(c.id)}
                aria-label={`Colour ${c.label}`}
                aria-pressed={colour === c.id}
                title={c.label}
                className={`h-8 w-8 rounded-full border-2 ${colour === c.id ? 'border-ink' : 'border-transparent'}`}
                style={{ backgroundColor: c.hex }}
              />
            ))}
          </div>
        </fieldset>

        {/* The first step of the product, answered by recognition: which app is it, and where does
            that app keep the code. */}
        {accounts.length === 0 && <WalletPicker />}

        <div className="mt-2">
          <label className={c22} htmlFor="ct-xpub">2. Your wallet&apos;s public code</label>
          <p id="ct-export" className="mt-1 text-sm text-ink">
            In your wallet, look for Export → Extended public key. Paste it or scan its QR.
            Never enter recovery words or a private key.
          </p>
          <p id="ct-privacy" className="mt-1 text-xs text-muted">
            Watch-only: slip can show receive addresses but can’t spend. Keep the export private — anyone with it can track this account’s payments.
          </p>
          <textarea
            id="ct-xpub"
            aria-describedby="ct-export ct-privacy"
            value={xpub}
            onChange={(e) => {
              const v = e.target.value;
              // Refuse anything that could spend, and never let it linger in the field or state.
              try {
                assertNotSecret(v);
                setXpub(v);
                setRefusal(null);
              } catch (err) {
                if (err instanceof SecretRefused) {
                  setXpub('');
                  setRefusal(err.kind);
                } else {
                  setXpub(v);
                  setRefusal(null);
                }
              }
            }}
            rows={3}
            spellCheck={false}
            placeholder="zpub6rFR7y4Q2AijB…"
            className={c33}
          />

          <CameraCapture
            label="Scan the zpub"
            onText={(raw) => {
              try {
                assertNotSecret(raw);
              } catch (err) {
                if (err instanceof SecretRefused) {
                  setXpub('');
                  setRefusal(err.kind);
                  setScanMiss(null);
                  return;
                }
              }
              const code = publicCodeFromScan(raw);
              if (!code) {
                setScanMiss('Could not read a wallet export. Paste the full extended public key instead.');
                return;
              }
              setXpub(code);
              setRefusal(null);
              setScanMiss(null);
            }}
          />
          {scanMiss && <p className="mt-1 text-sm text-warn" role="status">{scanMiss}</p>}
        </div>

        {refusal && (
          <p role="alert" className={c31}>
            {refusal === 'seed phrase' ? "That's a recovery phrase." : "That's a private key."}{' '}
            Field cleared. Go back to Export and choose the extended public key, not a backup.
          </p>
        )}

        {validation && !validation.ok && (
          <p className={c34} role="alert">
            {validation.error}
            {!/name/i.test(validation.error) && ' — Check the network and copy the full public code again.'}
          </p>
        )}

        {validation && validation.ok && (
          <div className="mt-2">
            {validation.warnings.map((w) => (
              <p key={w} className={c37}>
                {w}
              </p>
            ))}
            <p className="mt-2 text-sm text-ink">
              <strong>3. Compare every character.</strong>{' '}
              {validation.draft.preview[0]?.path === '0/0'
                ? 'In your wallet’s address list, find the first receive address (0/0). The next unused address may be different.'
                : 'Check this single address against the one in your own wallet. It will be reused for each sale.'}
            </p>
            <ol className="mt-2 space-y-1">
              {validation.draft.preview.slice(0, 3).map((a) => (
                <li key={a.address} className="flex gap-2 rounded border border-line px-2 py-1">
                  <span className="w-10 shrink-0 text-[11px] text-muted">{a.path}</span>
                  <code className="break-all font-mono text-[11px]">
                    <AddressText address={a.address} />
                  </code>
                </li>
              ))}
            </ol>
            <label className="mt-2 flex items-start gap-2 text-xs text-muted">
              <input
                type="checkbox"
                checked={checked}
                onChange={(e) => setChecked(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                I opened my wallet and confirmed {validation.draft.preview[0]?.path === '0/0' ? 'address 0/0' : 'the address'} matches{' '}
                <span className="font-mono text-ink">
                  <AddressText address={validation.draft.firstAddress} />
                </span>
              </span>
            </label>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setCompareStopped(false);
                  setChecked(true);
                  setMatchStop(false);
                }}
              >
                They match
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  setCompareStopped(true);
                  setChecked(false);
                  setMatchStop(true);
                }}
              >
                They don&apos;t match
              </button>
            </div>
            {matchStop && (
              <p className={c35} role="alert" data-compare-stop>
                They don&apos;t match. Sales are blocked. Check the account, network and Script, then compare again.
                Only press They match if every character agrees.
              </p>
            )}
            <button
              type="button"
              onClick={() => {
                if (!checked) return;
                addAccount();
              }}
              aria-disabled={!checked || undefined}
              className={`mt-2 rounded-lg border px-3 py-2 text-xs font-semibold ${
                checked ? 'border-accent text-accent' : 'v2-blocked border-line text-muted'
              }`}
            >
              Save counter
            </button>
            {!checked && !matchStop && (
              <p className="mt-1 text-xs text-warn" role="status" data-blocker>
                Tick the box, or press They match, before saving.
              </p>
            )}
          </div>
        )}
      </div>

      <div className="mt-5 border-t border-line pt-4">
        <h3 className="text-sm font-semibold">Hand the till over</h3>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          <label className="block" htmlFor="ho-account">
            <span className={c22}>Counter</span>
            <select
              id="ho-account"
              value={pendingAccountId}
              onChange={(e) => {
                setPendingAccountId(e.target.value);
                repo().save({ ...repo().load(), activeAccountId: e.target.value || null });
                refresh();
              }}
              className={c4}
            >
              <option value="">choose…</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label} ({statusOf(a)})
                </option>
              ))}
            </select>
          </label>
          <label className="block" htmlFor="ho-staff">
            <span className={c22}>Staff name</span>
            <input
              id="ho-staff"
              value={staffInput}
              onChange={(e) => setStaffInput(e.target.value)}
              placeholder="Ana"
              className={c4}
            />
          </label>
          <label className="block" htmlFor="ho-pin">
            <span className={c22}>Till PIN</span>
            <input
              id="ho-pin"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 8))}
              inputMode="numeric"
              placeholder={pinSet ? '••••' : 'none set'}
              className={c5}
            />
          </label>
        </div>
        <div className={c45}>
          <button
            type="button"
            onClick={() => void handOver()}
            className="rounded-lg border border-accent px-3 py-2 text-xs font-semibold text-accent"
          >
            Hand over
          </button>
          {!pinSet && (
            <>
              <input
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                inputMode="numeric"
                placeholder="set a 4–8 digit PIN"
                aria-label="Set a till PIN"
                className="w-40 rounded-lg border border-line bg-bg p-2 font-mono text-xs outline-none focus:border-accent"
              />
              <button
                type="button"
                onClick={() => void savePin()}
                className={c23}
              >
                Set PIN
              </button>
            </>
          )}
        </div>
        <p className={c24}>
          Only a hash of the PIN is stored, on this device. Handing the till over names who is
          holding it — switching counters without the PIN is refused.
        </p>
      </div>

      {message && (
        <p
          role="status"
          data-testid="counter-message"
          className={`mt-3 rounded-lg border p-2 text-xs ${
            message.kind === 'ok'
              ? 'border-good text-good'
              : message.kind === 'warn'
                ? 'border-warn text-warn'
                : 'border-bad text-bad'
          }`}
        >
          {message.text}
        </p>
      )}
    </section>
  );
}
