import { c0, c4, c5, c11, c15, c17, c18, c22, c32, c36, c39, c43, c45 } from './classes';
/**
 * Settings — the shop's own numbers, editable after setup.
 *
 * These were write-once in the wizard, which is wrong: a tax rate changes, a shop
 * renames, a receipt footer gets a phone number. Saving goes through the same sanitiser
 * the wizard uses, and the corrections it makes are shown to the merchant rather than
 * applied silently.
 *
 * The wipe lives here too, because "start over" is a settings-shaped action — and it is
 * written into the shift log *before* the data goes, so a wiped device cannot look virgin.
 */

import { useEffect,useState } from 'react';
import { CURRENCIES } from '../core/currencies';
import { LIVE_CURRENCIES, PUBLIC_PRICE_SOURCES } from '../core/providers/market';
import { escposTestSlip, escposTestText } from '../core/escpos';
import { sendEscposBytes, usbSerialSupported } from '../core/escpos-serial';
import {
  ASSIST_GROUPS,
  ASSIST_LABELS,
  loadSettings,
  sanitizeSettings,
  saveSettings,
  type AssistOptions,
} from '../core/settings';
import { printCounterCard } from './counterCard';
import { buildLabel } from '../core/buildinfo';
import { createRepository, STORAGE_KEY } from '../core/accounts';
import { SETTINGS_KEY } from '../core/settings';
import { store as appStore, replaceShiftLog, replaceLedger } from '../core/storage';
import { createLedger } from '../core/ledger';
import { itemsToCsv, parseItemsCsv } from '../core/catalog-csv';
import { logAudit } from '../core/audit';
import { isCashierMode, setCashierMode } from '../core/roles';
import { parseSettingsExport, settingsExportText } from '../core/settings-export';
import { escapePrintHtml as escapeForPrint, priceListHtml, shelfLabelsHtml } from '../core/price-list';
import { escposAlignment } from '../core/escpos';
import { bluetoothSupported, sendEscposBluetooth } from '../core/escpos-bluetooth';
import { openPrintable } from './print';
import { persistState, recheckPersistence } from '../core/persist';
import {
  hashPin,
  LOCK_CHOICES,
  LOCK_NOW_EVENT,
  newSalt,
  sanitizePin,
  verifyPin,
} from '../core/lock';

// Automatic prices can be quoted for these; anything else is typed by hand. KWD and VND have
// no free automatic quote, so they are offered for manual pricing only.
const COMMON = [...LIVE_CURRENCIES, 'KWD', 'VND'];

const PERSIST_LABEL: Record<'kept' | 'not-guaranteed' | 'unknown', string> = {
  kept: 'kept',
  'not-guaranteed': 'not guaranteed',
  unknown: 'unknown',
};

export default function Settings() {
  const store = appStore();
  const loaded = loadSettings(store);

  const [businessName, setBusinessName] = useState(loaded.settings.businessName);
  const [currency, setCurrency] = useState(loaded.settings.currency);
  const [taxPercent, setTaxPercent] = useState(String(loaded.settings.taxBps / 100));
  const [taxInclusive, setTaxInclusive] = useState(loaded.settings.taxInclusive);
  const [codePage, setCodePage] = useState(
    loaded.settings.escposCodePage === 0 ? 0 : loaded.settings.escposCodePage === 2 ? 2 : 16,
  );
  const [favourites, setFavourites] = useState<string[]>([...loaded.settings.favouriteItemIds]);
  const [appendCsv, setAppendCsv] = useState(false);
  const [logoData, setLogoData] = useState(loaded.settings.logoDataUrl);
  const [backupReminder, setBackupReminder] = useState(loaded.settings.backupReminder);
  const [logoNote, setLogoNote] = useState<string | null>(null);
  const [extrasNote, setExtrasNote] = useState<string | null>(null);
  const [cashier, setCashier] = useState(isCashierMode());
  const [rolePin, setRolePin] = useState('');
  const [roleNote, setRoleNote] = useState<string | null>(null);
  const [receiptFooter, setReceiptFooter] = useState(loaded.settings.receiptFooter);
  const [explorerUrl, setExplorerUrl] = useState(loaded.settings.explorerUrl);
  const [rateEndpoint, setRateEndpoint] = useState(loaded.settings.rateEndpoint);
  const [rateCoin,setRateCoin]=useState<'btc'|'ltc'>(loaded.settings.rateCoin??'btc');
  const [autoRate, setAutoRate] = useState(store.getItem(SETTINGS_KEY)?loaded.settings.autoRate:true);
  useEffect(()=>{
    const sync=()=>setAutoRate(loadSettings(appStore()).settings.autoRate);
    window.addEventListener('slip:settings-changed',sync);
    return ()=>window.removeEventListener('slip:settings-changed',sync);
  },[]);
  const [printWhenPaid, setPrintWhenPaid] = useState(loaded.settings.printWhenPaid);
  const [escposColumns, setEscposColumns] = useState(
    loaded.settings.escposColumns === 48 ? 48 : loaded.settings.escposColumns === 24 ? 24 : 32,
  );
  const [escposAsciiOnly, setEscposAsciiOnly] = useState(loaded.settings.escposAsciiOnly);
  const [escposCut, setEscposCut] = useState(loaded.settings.escposCut);
  const [escposCopies, setEscposCopies] = useState(loaded.settings.escposCopies === 2 ? 2 : 1);
  const [escposDrawer, setEscposDrawer] = useState(loaded.settings.escposDrawer);
  const [usbPrintWhenPaid, setUsbPrintWhenPaid] = useState(loaded.settings.usbPrintWhenPaid);
  const [printerNote, setPrinterNote] = useState<string | null>(null);
  const [staff, setStaff] = useState<{ name: string; walletId: string }[]>([
    ...loaded.settings.staff,
  ]);
  const [assist, setAssist] = useState<AssistOptions>({ ...loaded.settings.assist });
  const [signature, setSignature] = useState(loaded.settings.signature);
  const [textSize, setTextSize] = useState<'normal' | 'large'>(loaded.settings.textSize);
  const [density, setDensity] = useState<'comfortable' | 'compact'>(loaded.settings.density);
  const [newStaff, setNewStaff] = useState('');
  const [newStaffWallet, setNewStaffWallet] = useState('');
  const wallets = createRepository(store).load().accounts;
  const [note, setNote] = useState<{ kind: 'ok' | 'warn' | 'bad'; text: string } | null>(
    loaded.warnings.length > 0 ? { kind: 'warn', text: loaded.warnings.join(' · ') } : null,
  );
  const [confirmWipe, setConfirmWipe] = useState('');
  const [pinSalt, setPinSalt] = useState<string | null>(loaded.settings.pinSalt);
  const [pinHash, setPinHash] = useState<string | null>(loaded.settings.pinHash);
  const [lockAfter, setLockAfter] = useState(loaded.settings.lockAfterMinutes);
  const [pinNew, setPinNew] = useState('');
  const [pinConfirmField, setPinConfirmField] = useState('');
  const [pinCurrent, setPinCurrent] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [persist, setPersist] = useState(() => persistState(appStore()));
  const [csvText, setCsvText] = useState('');
  const [csvNote, setCsvNote] = useState<string | null>(null);
  const [menuVersion, setMenuVersion] = useState(0);
  function exportMenuCsv() {
    const items = createLedger(store).load().items;
    const csv = itemsToCsv(items);
    setCsvText(csv);
    setCsvNote(`Exported ${items.length} item${items.length === 1 ? '' : 's'}. Copy this table or edit it below.`);
  }
  async function importMenuCsv() {
    const parsed = parseItemsCsv(csvText);
    if (parsed.errors.length > 0) {
      setCsvNote(`Line ${parsed.errors[0]!.line}: ${parsed.errors[0]!.text}`);
      return;
    }
    if (parsed.items.length === 0) {
      setCsvNote('No item rows found.');
      return;
    }
    const ledger = createLedger(store);
    const stamp = Date.now();
    await ledger.transaction((draft) => {
      const existing = appendCsv ? draft.load().items : [];
      const next = parsed.items.map((item, index) => ({
        ...item,
        id: `csv-${stamp}-${index}`,
        sort: existing.length + index,
        active: item.active !== false,
      }));
      draft.replaceItems([...existing, ...next]);
    });
    setCsvNote(
      `Imported ${parsed.items.length} item${parsed.items.length === 1 ? '' : 's'}${appendCsv ? ' and kept the old menu' : '. The menu on Sell is replaced'}.`,
    );
    setMenuVersion((v) => v + 1);
    window.dispatchEvent(new Event('slip:data-changed'));
  }

  function save(
    pin: { pinSalt?: string | null; pinHash?: string | null; lockAfterMinutes?: number } = {},
  ) {
    if (isCashierMode()) {
      setNote({ kind: 'warn', text: 'Cashier mode is on. Leave it with the owner PIN before changing settings.' });
      return;
    }
    const { settings, warnings } = sanitizeSettings({
      businessName,
      currency,
      taxBps: Math.round(Number(taxPercent || '0') * 100),
      taxInclusive,
      escposCodePage: codePage,
      favouriteItemIds: favourites,
      logoDataUrl: logoData,
      backupReminder,
      tipPresetsBps: loaded.settings.tipPresetsBps,
      receiptFooter,
      explorerUrl,
      rateEndpoint,rateCoin,
      autoRate,
      printWhenPaid,
      escposColumns,
      escposAsciiOnly,
      escposCut,
      escposCopies,
      escposDrawer,
      usbPrintWhenPaid,
      staff,
      assist,
      signature,
      textSize,
      density,
      language: 'en',
      onboardedAt: loaded.settings.onboardedAt ?? new Date().toISOString(),
      pinSalt: pin.pinSalt !== undefined ? pin.pinSalt : pinSalt,
      pinHash: pin.pinHash !== undefined ? pin.pinHash : pinHash,
      lockAfterMinutes: pin.lockAfterMinutes !== undefined ? pin.lockAfterMinutes : lockAfter,
    });

    saveSettings(store, settings);
    logAudit(store, 'settings', `Saved settings${settings.businessName ? ` for ${settings.businessName}` : ''}.`);
    // Other panels read settings once at mount; without this a merchant would have to reload the
    // page to feel a switch they just flicked.
    window.dispatchEvent(new Event('slip:settings-changed'));
    setBusinessName(settings.businessName);
    setTaxPercent(String(settings.taxBps / 100));
    setNote(
      warnings.length > 0
        ? { kind: 'warn', text: `saved, with corrections: ${warnings.join(' · ')}` }
        : { kind: 'ok', text: 'saved' },
    );
  }

  async function setThePin() {
    const clean = sanitizePin(pinNew);
    if (!clean) {
      setNote({ kind: 'bad', text: 'A PIN is 4 to 8 digits.' });
      return;
    }
    if (clean !== pinConfirmField.replace(/\s+/g, '')) {
      setNote({ kind: 'bad', text: 'The two PINs do not match.' });
      return;
    }
    setPinBusy(true);
    const salt = newSalt();
    const hash = await hashPin(clean, salt);
    setPinSalt(salt);
    setPinHash(hash);
    save({ pinSalt: salt, pinHash: hash });
    setPinBusy(false);
    setPinNew('');
    setPinConfirmField('');
    setNote({
      kind: 'ok',
      text: `PIN set. The till locks itself ${lockAfter === 0 ? 'when you press Lock now' : `after ${lockAfter} quiet minutes`} — and every time the page is opened.`,
    });
  }

  async function removeThePin() {
    if (!pinSalt || !pinHash) return;
    setPinBusy(true);
    const ok = await verifyPin(pinCurrent, pinSalt, pinHash);
    setPinBusy(false);
    if (!ok) {
      setNote({ kind: 'bad', text: 'That is not the current PIN.' });
      return;
    }
    setPinSalt(null);
    setPinHash(null);
    setPinCurrent('');
    save({ pinSalt: null, pinHash: null });
    setNote({ kind: 'ok', text: 'PIN removed. The till opens to anyone who picks it up.' });
  }

  async function wipe() {
    if (confirmWipe.trim().toUpperCase() !== 'WIPE') {
      setNote({ kind: 'bad', text: 'type WIPE to confirm — this cannot be undone' });
      return;
    }
    try {
      // A confirmed reset must also replace an interrupted shift witness. An ordinary
      // append would reject that witness before the owner could reach recovery.
      await replaceShiftLog(null);
      await replaceLedger(null);
      store.removeItem(STORAGE_KEY);
      store.removeItem(SETTINGS_KEY);
      window.location.reload();
    } catch (error) {
      setNote({ kind: 'bad', text: error instanceof Error ? error.message : 'Could not clear this device. Keep your backup and try again.' });
    }
  }

  // Has anything been changed since the last save? A settings page that looks saved when it is
  // not is a page that loses a merchant's shop name without telling them.
  const dirty =
    JSON.stringify(
      sanitizeSettings({
        businessName,
        currency,
        taxBps: Math.round(Number(taxPercent || '0') * 100),
        taxInclusive,
        escposCodePage: codePage,
        favouriteItemIds: favourites,
        logoDataUrl: logoData,
        backupReminder,
        tipPresetsBps: loaded.settings.tipPresetsBps,
        receiptFooter,
        explorerUrl,
        rateEndpoint,rateCoin,
        autoRate,
        staff,
        assist,
        signature,
        textSize,
        density,
        language: 'en',
        onboardedAt: loaded.settings.onboardedAt,
      }).settings,
    ) !== JSON.stringify(loaded.settings);

  const testOptions = {
    columns: escposColumns,
    asciiOnly: escposAsciiOnly,
    cut: escposCut,
    copies: escposCopies,
    codePage,
  };
  const buildTestSlip = () => escposTestSlip({ ...loaded.settings, businessName }, testOptions);

  function saveTestSlip() {
    const bytes = buildTestSlip();
    const url = URL.createObjectURL(new Blob([bytes as unknown as BlobPart], { type: 'application/octet-stream' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'slip-escpos-test.bin';
    a.click();
    URL.revokeObjectURL(url);
    setPrinterNote('Test slip saved. Send it to the printer raw, or connect it over USB and use Print test slip.');
  }

  async function printTestSlipUsb() {
    if (!usbSerialSupported()) {
      setPrinterNote('This browser cannot open a USB printer. Save the test slip and send it raw instead.');
      return;
    }
    try {
      await sendEscposBytes(buildTestSlip());
      setPrinterNote('Test slip sent over USB. Check the paper.');
    } catch (e) {
      setPrinterNote(e instanceof Error ? `USB printing stopped: ${e.message}` : 'USB printing stopped.');
    }
  }

  const usbPrinting = usbSerialSupported();

  async function toggleCashierMode() {
    if (pinSalt && pinHash) {
      const ok = await verifyPin(rolePin, pinSalt, pinHash);
      if (!ok) {
        setRoleNote('That PIN did not match. The role stays as it is.');
        return;
      }
    }
    const next = !cashier;
    setCashierMode(next);
    setCashier(next);
    setRolePin('');
    setRoleNote(next ? 'Cashier mode is on in this tab.' : 'Owner mode is back.');
    logAudit(store, 'role', next ? 'Switched the counter to cashier mode.' : 'Switched the counter back to owner mode.');
  }

  return (
    <section className="mt-6 panel" data-panel="settings" id="settings">
      <p className="eyebrow">Your shop</p>
      <h2 className="panel-title mt-1">Settings</h2>
      <div className="mt-2 rounded-lg border border-line p-3 text-xs" data-cashier-mode>
        <p className="text-muted">
          {cashier
            ? 'Cashier mode is on: selling and refunds work, Settings and closing the day are closed. Leaving needs the owner PIN.'
            : 'Owner mode. Switch the counter to cashier mode while someone else is on the till.'}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {pinSalt && pinHash ? (
            <label className="text-[11px] text-muted" htmlFor="st-role-pin">
              Till PIN
              <input
                id="st-role-pin"
                type="password"
                inputMode="numeric"
                value={rolePin}
                onChange={(e) => setRolePin(e.target.value)}
                className="ml-1 w-24 rounded border border-line bg-transparent px-1 py-0.5"
                data-role-pin
              />
            </label>
          ) : null}
          <button type="button" className="btn btn-secondary text-xs" onClick={() => void toggleCashierMode()} data-role-toggle>
            {cashier ? 'Back to owner mode' : 'Switch to cashier mode'}
          </button>
        </div>
        {roleNote && (
          <p className="mt-1 text-[11px] text-muted" role="status" data-role-note>
            {roleNote}
          </p>
        )}
        <p className="mt-1 text-[11px] text-muted">
          A session flag in this tab, not an account: closing the tab forgets it, and it stops a
          busy hand rather than a determined one.
        </p>
      </div>

      {/* Two choices that matter more than they look: the screen is read at arm's length, often by
          tired eyes, and a POS that only fits young eyesight gets zoomed and then looks broken. */}
      <div className={c32} data-display>
        <label className="block" htmlFor="st-size">
          <span className="eyebrow">Text size</span>
          <select
            id="st-size"
            value={textSize}
            onChange={(e) => setTextSize(e.target.value === 'large' ? 'large' : 'normal')}
            className={c4}
          >
            <option value="normal">Normal</option>
            <option value="large">Larger — easier across the counter</option>
          </select>
        </label>
        <label className="block" htmlFor="st-density">
          <span className="eyebrow">Spacing</span>
          <select
            id="st-density"
            value={density}
            onChange={(e) => setDensity(e.target.value === 'compact' ? 'compact' : 'comfortable')}
            className={c4}
          >
            <option value="comfortable">Comfortable</option>
            <option value="compact">Compact — more of the day on screen</option>
          </select>
        </label>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2" data-logo-settings>
        <label className="block text-xs text-muted" htmlFor="st-logo">
          <span className="eyebrow">Shop logo</span>
          <input
            id="st-logo"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="mt-1 block w-full text-xs"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              if (file.size > 28000) {
                setLogoNote('That image is too large. Pick one under 28 KB — a simple black mark works best.');
                return;
              }
              const reader = new FileReader();
              reader.onload = () => {
                const url = typeof reader.result === 'string' ? reader.result : '';
                if (!/^data:image\/(png|jpeg|webp);base64,/.test(url) || url.length > 40000) {
                  setLogoNote('Only PNG, JPEG or WebP under 28 KB can be printed.');
                  return;
                }
                setLogoData(url);
                setLogoNote('Logo loaded. Save settings to print it on thermal slips and A4 day sheets.');
              };
              reader.readAsDataURL(file);
            }}
          />
        </label>
        <div className="flex flex-col justify-end gap-1">
          {logoData && (
            <img src={logoData} alt="Shop logo preview" className="h-12 w-auto max-w-[180px] object-contain" />
          )}
          <div className="flex flex-wrap gap-2">
            {logoData && (
              <button
                type="button"
                className="chip"
                onClick={() => {
                  setLogoData('');
                  setLogoNote('Logo removed. Save settings to apply.');
                }}
              >
                Remove logo
              </button>
            )}
            <label className="flex items-center gap-1 text-[11px] text-muted" htmlFor="st-backup-reminder">
              <input
                id="st-backup-reminder"
                type="checkbox"
                checked={backupReminder}
                onChange={(e) => setBackupReminder(e.target.checked)}
              />
              Remind me at day close if no backup was made in 24 h
            </label>
          </div>
          {logoNote && (
            <p className="text-[11px] text-muted" role="status" data-logo-note>
              {logoNote}
            </p>
          )}
          <p className="text-[11px] text-muted">
            Printed in black only, up to 256 dots wide. A simple dark mark reads best.
          </p>
        </div>
      </div>

      <hr className="divider my-4" />
      <details className="text-xs" data-paper-extras>
        <summary className="cursor-pointer font-medium">Paper, shop extras and settings file</summary>
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            className="chip"
            data-print-price-list
            onClick={() => {
              const items = createLedger(store).load().items;
              if (!openPrintable(priceListHtml(items, loaded.settings), 'slip-price-list', 'width=900,height=1200')) {
                setExtrasNote('Your browser blocked the price list window. Allow pop-ups for slip and try again.');
              }
            }}
          >
            Print price list
          </button>
          <button
            type="button"
            className="chip"
            data-print-shelf-labels
            onClick={() => {
              const items = createLedger(store).load().items;
              if (!openPrintable(shelfLabelsHtml(items, loaded.settings), 'slip-shelf-labels', 'width=900,height=1200')) {
                setExtrasNote('Your browser blocked the shelf labels window. Allow pop-ups for slip and try again.');
              }
            }}
          >
            Print shelf labels
          </button>
          <button
            type="button"
            className="chip"
            data-save-alignment
            onClick={() => {
              const bytes = escposAlignment(loaded.settings.escposColumns);
              const url = URL.createObjectURL(new Blob([bytes as unknown as BlobPart], { type: 'application/octet-stream' }));
              const a = document.createElement('a');
              a.href = url;
              a.download = 'slip-alignment-test.bin';
              a.click();
              URL.revokeObjectURL(url);
              setExtrasNote('Alignment sheet saved for a thermal printer — not a sale.');
            }}
          >
            Save alignment test
          </button>
          <button
            type="button"
            className="chip"
            data-print-sign
            onClick={() => {
              const name = escapeForPrint(businessName || 'this shop');
              const html = `<!doctype html><html><head><meta charset="utf-8"><title>Shop sign</title><style>
@page { size: A4; margin: 18mm } body { font: 15px/1.5 system-ui, sans-serif; color: #000; background: #fff; margin: 0; text-align: center }
.card { border: 3px solid #000; padding: 28mm 12mm; margin-bottom: 12mm } h1 { font-size: 46px; margin: 0 0 8px } p { font-size: 20px; margin: 6px 0 }
.open { font-size: 72px; font-weight: 800; letter-spacing: .04em } .cut { border-top: 2px dashed #000; margin: 10mm 0 }
</style></head><body>
${logoData ? `<img src="${logoData}" alt="" style="height:64px;max-width:220px;object-fit:contain">` : ''}
<div class="card"><h1>${name}</h1><div class="open">OPEN</div><p>Bitcoin and Lightning welcome here</p><p>Ask for the price in your currency — you pay exactly what the screen shows.</p></div>
<div class="cut"></div>
${logoData ? `<img src="${logoData}" alt="" style="height:52px;max-width:180px;object-fit:contain">` : ''}
<div class="card"><h1>${name}</h1><div class="open">CLOSED</div><p>Back soon.</p></div>
</body></html>`;
              if (!openPrintable(html, 'slip-shop-sign', 'width=900,height=1200')) {
                setExtrasNote('Your browser blocked the sign window. Allow pop-ups for slip and try again.');
              }
            }}
          >
            Print open / closed sign
          </button>
          <button
            type="button"
            className="chip"
            data-print-standee
            onClick={() => {
              const name = escapeForPrint(businessName || 'this shop');
              const html = `<!doctype html><html><head><meta charset="utf-8"><title>Pay here</title><style>
@page { size: A4; margin: 16mm } body { font: 16px/1.5 system-ui, sans-serif; color: #000; background: #fff; margin: 0; text-align: center }
.box { border: 2px solid #000; padding: 18mm 10mm } h1 { font-size: 34px; margin: 0 0 6px } .big { font-size: 60px; font-weight: 800; margin: 10px 0 } p { margin: 6px 0 }
</style></head><body>${logoData ? `<img src="${logoData}" alt="" style="height:64px;max-width:220px;object-fit:contain;margin-bottom:8px">` : ''}<div class="box"><h1>${name}</h1><div class="big">PAY HERE</div><p>Bitcoin · Lightning · on-chain</p><p>The price is shown on the till screen. You pay straight into the shop's own wallet.</p><p>No account, no email, no app needed.</p></div></body></html>`;
              if (!openPrintable(html, 'slip-standee', 'width=900,height=1200')) {
                setExtrasNote('Your browser blocked the standee window. Allow pop-ups for slip and try again.');
              }
            }}
          >
            Print QR standee (place for till QR)
          </button>
          <button
            type="button"
            className="chip"
            data-print-stamps
            onClick={() => {
              const name = escapeForPrint(businessName || 'this shop');
              const stamps = Array.from({ length: 10 }, () => '<span class="stamp"></span>').join('');
              const html = `<!doctype html><html><head><meta charset="utf-8"><title>Stamp cards</title><style>
@page { size: A4; margin: 14mm } body { font: 14px/1.4 system-ui, sans-serif; color: #000; background: #fff; margin: 0 }
.card { border: 1px solid #000; padding: 8mm; margin-bottom: 8mm; page-break-inside: avoid } h1 { font-size: 20px; margin: 0 0 4px }
.stamps { display: grid; grid-template-columns: repeat(5, 1fr); gap: 5mm; margin: 6mm 0 } .stamp { border: 1.5px solid #000; border-radius: 50%; aspect-ratio: 1 }
p { margin: 3px 0 } .small { font-size: 12px }
</style></head><body>${[1, 2, 3].map(() => `<div class="card"><h1>${name} · stamp card</h1><p class="small">Ten visits, one on the house — the shop decides the free item. Keep this paper card.</p><div class="stamps">${stamps}</div><p class="small">A paper card, not an account. No phone number, no tracking.</p></div>`).join('')}</body></html>`;
              if (!openPrintable(html, 'slip-stamp-cards', 'width=900,height=1200')) {
                setExtrasNote('Your browser blocked the stamp card window. Allow pop-ups for slip and try again.');
              }
            }}
          >
            Print paper stamp cards
          </button>
          {bluetoothSupported() && (
            <button
              type="button"
              className="chip"
              data-bt-test
              onClick={() => {
                void (async () => {
                  try {
                    setExtrasNote('Choose the Bluetooth printer in the browser picker…');
                    const nameSent = await sendEscposBluetooth(escposTestSlip({ ...loaded.settings, businessName }, testOptions));
                    setExtrasNote(`Test slip sent to ${nameSent}. Check the paper.`);
                  } catch (e) {
                    setExtrasNote(e instanceof Error ? `Bluetooth printing stopped: ${e.message}` : 'Bluetooth printing stopped.');
                  }
                })();
              }}
            >
              Send test slip over Bluetooth
            </button>
          )}
          <button
            type="button"
            className="chip"
            data-settings-export
            onClick={() => {
              const url = URL.createObjectURL(new Blob([settingsExportText(loaded.settings)], { type: 'application/json' }));
              const a = document.createElement('a');
              a.href = url;
              a.download = 'slip-settings.json';
              a.click();
              URL.revokeObjectURL(url);
              setExtrasNote('Settings file saved. It contains shop settings only — no wallet keys, PIN or books.');
            }}
          >
            Save settings file
          </button>
          <label className="chip cursor-pointer" htmlFor="st-settings-import">
            Load a settings file
            <input
              id="st-settings-import"
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                void file.text().then((text) => {
                  const parsed = parseSettingsExport(text);
                  if (!parsed.ok) {
                    setExtrasNote(parsed.error);
                    return;
                  }
                  saveSettings(appStore(), parsed.settings);
                  logAudit(appStore(), 'settings', 'Loaded shop settings from a settings file.');
                  setExtrasNote('Settings file loaded. Close and reopen Settings to see every field refreshed.');
                });
              }}
            />
          </label>
        </div>
        {extrasNote && (
          <p className="mt-1 text-[11px] text-muted" role="status" data-extras-note>
            {extrasNote}
          </p>
        )}
        <p className="mt-2 text-[11px] text-muted">
          Network printer bridge: run <code>node scripts/print-bridge.mjs --printer 192.168.1.50 --token &lt;a-secret&gt;</code>{' '}
          on a computer in the shop, then POST raw slip bytes to it with <code>Authorization: Bearer</code>. The
          bridge is optional and never stores what it prints.
        </p>
      </details>

      <hr className="divider my-4" />
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="block" htmlFor="st-name">
          <span className="eyebrow">Shop name</span>
          <input
            id="st-name"
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
            className={c4}
          />
        </label>
        <label className="block" htmlFor="st-currency">
          <span className="eyebrow">Currency</span>
          <select
            id="st-currency"
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            className={c4}
          >
            {COMMON.map((c) => (
              <option key={c} value={c}>
                {c} — {CURRENCIES[c]?.name}
              </option>
            ))}
          </select>
        </label>
        {currency!==loaded.settings.currency && <p className="text-sm text-warn">Review menu and parked prices before selling. Changing currency does not exchange shop prices. Old receipts keep their currency.</p>}
        <label className="block" htmlFor="st-tax">
          <span className="eyebrow">Tax %</span>
          <input
            id="st-tax"
            value={taxPercent}
            onChange={(e) => setTaxPercent(e.target.value.replace(/[^\d.]/g, ''))}
            inputMode="decimal"
            className={c5}
          />
        </label>
        <label className="flex items-center gap-2 text-xs text-muted" htmlFor="st-tax-inclusive">
          <input
            id="st-tax-inclusive"
            type="checkbox"
            checked={taxInclusive}
            onChange={(e) => setTaxInclusive(e.target.checked)}
          />
          Tax is already included in my prices
        </label>
        <label className="block" htmlFor="st-footer">
          <span className="eyebrow">Receipt footer</span>
          <input
            id="st-footer"
            value={receiptFooter}
            onChange={(e) => setReceiptFooter(e.target.value)}
            placeholder="Thanks — see you tomorrow"
            className={c4}
          />
        </label>
      </div>

      <label className="mt-3 block" htmlFor="st-explorer">
        <span className="eyebrow">
          Who checks the network for us (leave empty for the free public one)
        </span>
        <input
          id="st-explorer"
          value={explorerUrl}
          onChange={(e) => setExplorerUrl(e.target.value)}
          spellCheck={false}
          placeholder="https://mempool.space/api — or your own https://node.local/api"
          className={c36}
        />
      </label>
      <p className={c39}>
        A public explorer learns which addresses you ask about, and your IP. Point this at your own
        Esplora / electrs and it learns nothing. slip never sends anything else.
      </p>

      <div className={c11}>
        <label className="block" htmlFor="st-rate-endpoint">
          <span className="eyebrow">Custom price URL (optional, one coin; ignored in demo)</span>
          <input
            id="st-rate-endpoint"
            value={rateEndpoint}
            onChange={(e) => setRateEndpoint(e.target.value)}
            spellCheck={false}
            placeholder="https://mempool.space/api/v1/prices"
            className={c36}
          />
        </label>
        {rateEndpoint.trim() && <label className="block">This custom feed prices<select className={c4} value={rateCoin} onChange={e=>setRateCoin(e.target.value==='ltc'?'ltc':'btc')}><option value="btc">BTC only</option><option value="ltc">LTC only</option></select></label>}
        <label className="mt-4 flex items-start gap-2 text-xs" htmlFor="st-auto-rate">
          <input
            id="st-auto-rate"
            type="checkbox"
            checked={autoRate}
            onChange={(e) => setAutoRate(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            Fetch the rate for me
            <span className="mt-0.5 block text-[11px] text-muted">
              Checks every minute. {PUBLIC_PRICE_SOURCES.length} public price services — each seeing
              your IP, not your wallet. Quotes expire after three minutes. A custom feed replaces
              public feeds.
            </span>
          </span>
        </label>
        <label className="mt-4 flex items-start gap-2 text-xs" htmlFor="st-print-when-paid">
          <input
            id="st-print-when-paid"
            type="checkbox"
            checked={printWhenPaid}
            onChange={(e) => setPrintWhenPaid(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            Print the receipt when a payment is seen
            <span className="mt-0.5 block text-[11px] text-muted">
              Off by default — it spends paper. Chrome started with{' '}
              <code className="font-mono text-[11px]">--kiosk-printing</code> prints with no dialog,
              which is how a thermal till is meant to work. Every other browser shows its print
              dialog, and that is the browser&apos;s rule, not slip&apos;s. A rehearsal never prints.
            </span>
            <details className="mt-1 text-[11px] text-muted" data-escpos-guide>
              <summary className="cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">Which thermal printers? (model guide)</summary>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                <li>
                  Epson TM-T20III / TM-T88VI — 58 mm, 32 columns, partial cut, CP1252 page 16: the
                  defaults.
                </li>
                <li>
                  Generic POS-58 / 58 mm clones — same defaults; if accents print as garbage, turn
                  on ASCII-only (see the thermal printer guide in the repo).
                </li>
                <li>
                  Star TSP100 / TSP143 — switch the printer to ESC/POS emulation first; Star Line
                  Mode does not understand these bytes.
                </li>
                <li>
                  80 mm printers — 48 columns at Font A; the same bytes work once columns is set.
                </li>
                <li>
                  No driver needed for raw mode; CUPS raw queue, or <code>nc</code> to port 9100.
                  Chrome or Edge on a desktop can send the test slip over a USB cable directly;
                  otherwise save the file and send it with <code>lp</code> or <code>nc</code>.
                </li>
                <li>
                  Use <strong>Test a thermal printer</strong> below before the first sale — a test
                  slip says TEST SLIP — no sale, so it can never be mistaken for a receipt.
                </li>
              </ul>
            </details>
          </span>
        </label>
        <details className="mt-3 rounded-lg border border-line p-2" data-escpos-test>
          <summary className="cursor-pointer rounded text-xs font-medium text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
            Test a thermal printer
          </summary>
          <p className={c39}>
            Prints the same control bytes a receipt uses, labelled TEST SLIP — no sale. Pick the
            width and page to match your printer, check the preview, then save or send it.
          </p>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <label className="text-[11px] text-muted" htmlFor="st-escpos-columns">
              Paper
              <select
                id="st-escpos-columns"
                value={escposColumns}
                onChange={(e) =>
                  setEscposColumns(e.target.value === '48' ? 48 : e.target.value === '24' ? 24 : 32)
                }
                className="mt-0.5 block rounded-lg border border-line bg-card px-2 py-1 text-xs text-ink"
              >
                <option value={24}>24 columns · small slip</option>
                <option value={32}>32 columns · 58 mm</option>
                <option value={48}>48 columns · 80 mm</option>
              </select>
            </label>
            <label className="flex items-center gap-1 text-[11px] text-muted" htmlFor="st-escpos-ascii">
              <input
                id="st-escpos-ascii"
                type="checkbox"
                checked={escposAsciiOnly}
                onChange={(e) => setEscposAsciiOnly(e.target.checked)}
              />
              ASCII only
            </label>
            <label className="flex items-center gap-1 text-[11px] text-muted" htmlFor="st-escpos-cut">
              <input
                id="st-escpos-cut"
                type="checkbox"
                checked={escposCut}
                onChange={(e) => setEscposCut(e.target.checked)}
              />
              Cut after
            </label>
            <label className="flex items-center gap-1 text-[11px] text-muted" htmlFor="st-escpos-copies">
              <input
                id="st-escpos-copies"
                type="checkbox"
                checked={escposCopies === 2}
                onChange={(e) => setEscposCopies(e.target.checked ? 2 : 1)}
              />
              Two copies
            </label>
            <label className="flex items-center gap-1 text-[11px] text-muted" htmlFor="st-escpos-codepage">
              <select
                id="st-escpos-codepage"
                value={codePage}
                onChange={(e) => setCodePage(Number(e.target.value))}
                className="rounded border border-line bg-transparent px-1 py-0.5 text-[11px]"
              >
                <option value={16}>WPC1252</option>
                <option value={0}>CP437</option>
                <option value={2}>CP850</option>
              </select>
              Page</label>
            <label className="flex items-center gap-1 text-[11px] text-muted" htmlFor="st-escpos-drawer">
              <input
                id="st-escpos-drawer"
                type="checkbox"
                checked={escposDrawer}
                onChange={(e) => setEscposDrawer(e.target.checked)}
              />
              Kick the cash drawer
            </label>
            <label className="flex items-center gap-1 text-[11px] text-muted" htmlFor="st-usb-print-when-paid">
              <input
                id="st-usb-print-when-paid"
                type="checkbox"
                checked={usbPrintWhenPaid}
                onChange={(e) => setUsbPrintWhenPaid(e.target.checked)}
              />
              Print paid sales on USB by itself
            </label>
            <button
              type="button"
              onClick={saveTestSlip}
              className="rounded-lg border border-line px-3 py-1.5 text-xs text-muted hover:text-ink"
            >
              Save test slip
            </button>
            {usbPrinting && (
              <button
                type="button"
                onClick={() => void printTestSlipUsb()}
                className="rounded-lg border border-accent px-3 py-1.5 text-xs text-accent"
              >
                Print test slip over USB
              </button>
            )}
          </div>
          <pre
            className="mt-2 overflow-x-auto rounded-lg border border-line bg-bg/60 p-2 font-mono text-[10px] leading-4 text-muted"
            data-escpos-preview
            aria-label="Test slip preview"
          >
            {escposTestText({ ...loaded.settings, businessName }, testOptions)}
          </pre>
          {printerNote && (
            <p className={c39} data-printer-note role="status">
              {printerNote}
            </p>
          )}
        </details>
      </div>

      <div className="mt-3 rounded-lg border border-line p-2">
        <span className="eyebrow">Staff tip jars</span>
        <p className={c39}>
          A named person can take tips into their own wallet. Only public wallet material is stored
          — slip still cannot spend a sat.
        </p>
        {staff.length > 0 && (
          <ul className="mt-2 space-y-1">
            {staff.map((s) => (
              <li key={s.walletId} className="flex items-center gap-2 text-[11px]">
                <span className="flex-1">
                  {s.name} →{' '}
                  {wallets.find((w) => w.id === s.walletId)?.label ??
                    'a wallet that no longer exists'}
                </span>
                <button
                  type="button"
                  onClick={() => setStaff((cur) => cur.filter((x) => x.walletId !== s.walletId))}
                  className="rounded border border-line px-2 text-xs text-muted"
                >
                  remove
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className="block" htmlFor="st-staff-name">
            <span className="eyebrow">Name</span>
            <input
              id="st-staff-name"
              value={newStaff}
              onChange={(e) => setNewStaff(e.target.value)}
              placeholder="Ana"
              className="mt-1 w-32 rounded-lg border border-line bg-bg p-2 text-xs outline-none focus:border-accent"
            />
          </label>
          <label className="block" htmlFor="st-staff-wallet">
            <span className="eyebrow">Their wallet</span>
            <select
              id="st-staff-wallet"
              value={newStaffWallet}
              onChange={(e) => setNewStaffWallet(e.target.value)}
              className="mt-1 rounded-lg border border-line bg-bg p-2 text-xs outline-none focus:border-accent"
            >
              <option value="">— choose —</option>
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => {
              if (newStaff.trim().length < 2 || !newStaffWallet) return;
              setStaff((cur) => [
                ...cur.filter((x) => x.walletId !== newStaffWallet),
                { name: newStaff.trim().slice(0, 40), walletId: newStaffWallet },
              ]);
              setNewStaff('');
              setNewStaffWallet('');
            }}
            className={c18}
          >
            add
          </button>
          <span className="text-[11px] text-muted">remember to press Save settings</span>
        </div>
      </div>

      <label className="mt-3 block" htmlFor="st-signature">
        <span className="eyebrow">Credit on payment labels (empty = say nothing)</span>
        <input
          id="st-signature"
          value={signature}
          onChange={(e) => setSignature(e.target.value)}
          placeholder="giveabit.io"
          className={c36}
        />
        <span className="mt-1 block text-[11px] text-muted">
          Rides on the BIP-21 label a customer’s wallet already shows — never a logo across the
          till.
        </span>
      </label>

      <div className="mt-4 rounded-lg border border-line p-2" data-panel="assist">
        <span className="eyebrow">Assistance</span>
        <p className={c39}>
          Every switch here adds words or widgets to the screen. A busy counter can turn them all
          off; a first week can leave them on. Nothing here changes what slip does with money.
        </p>
        {ASSIST_GROUPS.map((group) => (
          <div key={group.id} className="mt-3" data-assist-group={group.id}>
            <div className="flex flex-wrap items-baseline gap-2">
              <h4 className={c22}>
                {group.label}
              </h4>
              <span className="text-[11px] text-muted/80">{group.why}</span>
            </div>
            <ul className="mt-1 space-y-2">
              {group.keys.map((key) => (
                <li key={key} className="flex items-start gap-2">
                  <input
                    id={`as-${key}`}
                    type="checkbox"
                    checked={assist[key]}
                    onChange={(e) => setAssist((cur) => ({ ...cur, [key]: e.target.checked }))}
                    className="mt-0.5"
                  />
                  <label htmlFor={`as-${key}`} className="text-xs">
                    {ASSIST_LABELS[key].title}
                    <span className="mt-0.5 block text-[11px] leading-relaxed text-muted">
                      {ASSIST_LABELS[key].why}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <div className={c45}>
          <button
            type="button"
            onClick={() => {
              const ok = printCounterCard({ shopName: businessName, version: buildLabel() });
              if (!ok) setNote({ kind: 'warn', text: 'allow pop-ups to print the counter card' });
            }}
            className={c43}
          >
            print the counter card
          </button>
          <span className="text-[11px] text-muted">
            One A4 sheet of the rules, for the wall behind the till.
          </span>
        </div>
      </div>

      <div className={c17}>
        <button
          type="button"
          onClick={() => save()}
          className={`rounded-lg border border-accent px-3 py-2 text-xs font-semibold text-accent ${dirty ? 'ring-2 ring-accent/40' : ''}`}
        >
          Save settings
        </button>
        {dirty && (
          <span className="text-xs text-warn" data-unsaved>
            unsaved changes
          </span>
        )}
      </div>

      {note && (
        <p
          role="status"
          className={`mt-3 rounded-lg border p-2 text-xs ${
            note.kind === 'ok'
              ? 'border-good text-good'
              : note.kind === 'warn'
                ? 'border-warn text-warn'
                : 'border-bad text-bad'
          }`}
        >
          {note.text}
        </p>
      )}

      <hr className="divider my-5" />

      <div data-till-lock>
        <p className="eyebrow">Till lock</p>
        <p className={c0}>
          A PIN keeps a passer-by out of the day's takings when the phone is left on the counter. It
          is <span className="text-ink">not encryption</span> — the books live in this browser, and
          anyone with the device and its own tools can read them. Forgotten PIN? Restore your backup
          file on a fresh device.
        </p>

        {pinHash ? (
          <div className={c32}>
            <label className="block" htmlFor="st-lock-after">
              <span className="eyebrow">Lock the till</span>
              <select
                id="st-lock-after"
                value={lockAfter}
                onChange={(e) => {
                  const minutes = Number(e.target.value);
                  setLockAfter(minutes);
                  save({ lockAfterMinutes: minutes });
                  setNote({
                    kind: 'ok',
                    text: `the till will lock ${minutes === 0 ? 'only when you press Lock now' : `after ${minutes} quiet minutes`}`,
                  });
                }}
                className={c4}
              >
                {LOCK_CHOICES.map((c) => (
                  <option key={c.minutes} value={c.minutes}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex flex-wrap items-end gap-2">
              <button
                type="button"
                onClick={() => window.dispatchEvent(new Event(LOCK_NOW_EVENT))}
                className="btn btn-secondary"
                id="st-lock-now"
              >
                Lock now
              </button>
              <span className="text-[11px] text-muted">the PIN is asked for at once</span>
            </div>
            <label className="block sm:col-span-2" htmlFor="st-pin-current">
              <span className="eyebrow">Current PIN, to change or remove it</span>
              <div className="mt-1 flex flex-wrap gap-2">
                <input
                  id="st-pin-current"
                  value={pinCurrent}
                  onChange={(e) => setPinCurrent(e.target.value.replace(/[^\d]/g, '').slice(0, 8))}
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  className="w-28 rounded-lg border border-line bg-bg p-2 font-mono text-sm outline-none focus:border-accent"
                />
                <button
                  type="button"
                  onClick={() => void removeThePin()}
                  aria-disabled={pinBusy || undefined}
                  className="btn btn-secondary"
                  id="st-pin-remove"
                >
                  Remove the PIN
                </button>
              </div>
            </label>
          </div>
        ) : (
          <p className="mt-2 text-xs text-muted">
            No PIN yet. The till opens to anyone who picks it up.
          </p>
        )}

        <div className={c11}>
          <label className="block" htmlFor="st-pin-new">
            <span className="eyebrow">{pinHash ? 'New PIN' : 'Set a PIN'}</span>
            <input
              id="st-pin-new"
              value={pinNew}
              onChange={(e) => setPinNew(e.target.value.replace(/[^\d]/g, '').slice(0, 8))}
              type="password"
              inputMode="numeric"
              autoComplete="off"
              placeholder="4 to 8 digits"
              className={c5}
            />
          </label>
          <label className="block" htmlFor="st-pin-confirm">
            <span className="eyebrow">Once more</span>
            <input
              id="st-pin-confirm"
              value={pinConfirmField}
              onChange={(e) => setPinConfirmField(e.target.value.replace(/[^\d]/g, '').slice(0, 8))}
              type="password"
              inputMode="numeric"
              autoComplete="off"
              placeholder="the same digits"
              className={c5}
            />
          </label>
        </div>
        <button
          type="button"
          onClick={() => void setThePin()}
          aria-disabled={pinBusy || undefined}
          className="btn btn-secondary mt-2"
          id="st-pin-save"
        >
          {pinBusy ? 'Working…' : pinHash ? 'Replace the PIN' : 'Set the PIN'}
        </button>
      </div>

      <hr className="divider my-5" />

      <div data-persist-status>
        <p className="eyebrow">Keeping the books on this device</p>
        <p className={c0}>
          Browsers drop a site's data when the phone is short of space — iOS is the keenest — so
          slip asks the browser to keep this shop. The answer is{' '}
          <span className="text-ink">{PERSIST_LABEL[persist?.answer ?? 'unknown']}</span>
          {persist?.answer === 'kept' && (
            <>
              . That is a promise, not a lock: browsers can still evict in an emergency, and it
              means nothing on another device. Your{' '}
              <span className="text-ink">.slip backup file</span> is the only copy that outlives
              this one.
            </>
          )}
          {persist?.answer === 'not-guaranteed' && (
            <>
              . The store is not confirmed safe — take a{' '}
              <a className="underline" href="#backup">
                backup
              </a>{' '}
              today, not when a browser evicts it.
            </>
          )}
          {persist?.answer === 'unknown' && (
            <>
              . This browser does not say (or private mode answered nothing). Rely on a{' '}
              <a className="underline" href="#backup">
                backup
              </a>{' '}
              regardless.
            </>
          )}
        </p>
        <button
          type="button"
          onClick={async () => {
            setPersist(await recheckPersistence(appStore()));
            window.dispatchEvent(new Event('slip:data-changed'));
          }}
          className={c15}
          id="st-persist-recheck"
        >
          Ask again
        </button>
      </div>

      <hr className="divider my-5" />

      <details className="mb-4" data-menu-csv>
        <summary className="cursor-pointer text-xs text-muted">Menu table — export or import items as CSV</summary>
        <p className="mt-2 text-[11px] text-muted">
          Columns: name, price, category, emoji, tax_percent, currency (FIAT or SATS). Price 12.50 means
          twelve dollars and fifty cents; for SATS write whole sats. Importing replaces the whole menu.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" onClick={exportMenuCsv} className="btn btn-secondary text-xs">
            Export my menu as CSV
          </button>
          <button type="button" onClick={() => void importMenuCsv()} className="btn btn-primary text-xs" data-menu-import>
            Import this menu
          </button>
          <label className="flex items-center gap-1 text-[11px] text-muted" htmlFor="st-menu-append">
            <input
              id="st-menu-append"
              type="checkbox"
              checked={appendCsv}
              onChange={(e) => setAppendCsv(e.target.checked)}
            />
            Add to the existing menu instead of replacing it
          </label>
        </div>
        <label className="mt-2 block text-[11px] text-muted" htmlFor="st-menu-csv">
          Menu CSV
          <textarea
            id="st-menu-csv"
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            rows={4}
            placeholder="name,price,category,emoji,tax_percent,currency"
            className="mt-1 w-full rounded-lg border border-line bg-bg p-2 font-mono text-xs outline-none focus:border-accent"
            data-menu-csv-text
          />
        </label>
        {csvNote && (
          <p className="mt-1 text-[11px] text-muted" role="status" data-menu-csv-note>
            {csvNote}
          </p>
        )}
        <div className="mt-2" data-favourite-picker key={menuVersion}>
          <p className="text-[11px] text-muted">
            Pin up to 8 items as Favourites at the top of Sell (save settings after ticking):
          </p>
          <div className="mt-1 flex flex-wrap gap-2">
            {createLedger(store)
              .load()
              .items.filter((item) => item.active !== false)
              .map((item) => {
                const on = favourites.includes(item.id);
                return (
                  <label key={item.id} className="flex items-center gap-1 text-[11px] text-muted">
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={!on && favourites.length >= 8}
                      onChange={(e) =>
                        setFavourites((prev) =>
                          e.target.checked
                            ? prev.length < 8
                              ? [...prev, item.id]
                              : prev
                            : prev.filter((id) => id !== item.id),
                        )
                      }
                    />
                    {item.emoji ? `${item.emoji} ` : ''}
                    {item.name}
                  </label>
                );
              })}
          </div>
        </div>
      </details>

      <hr className="divider my-5" />

      <p className="eyebrow">Danger zone</p>
      <p className={c0}>
        Wiping removes every counter, the PIN hash and the shift log from{' '}
        <span className="text-ink">this device</span>. It cannot touch your money, because slip
        never had any — but if you have no backup, the counter list is gone for good.
      </p>
      <div className={c45}>
        <input
          value={confirmWipe}
          onChange={(e) => setConfirmWipe(e.target.value)}
          placeholder="type WIPE"
          aria-label="Type WIPE to confirm erasing local data"
          className="w-32 rounded-lg border border-line bg-bg p-2 font-mono text-xs uppercase outline-none focus:border-bad"
        />
        <button
          type="button"
          onClick={() => void wipe()}
          disabled={confirmWipe.trim().toUpperCase() !== 'WIPE'}
          className="btn btn-danger"
        >
          Wipe this device
        </button>
        <a href="#settings" className="text-[11px] text-muted underline hover:text-ink">
          back to top
        </a>
      </div>
      {confirmWipe.trim().toUpperCase() !== 'WIPE' && (
        <p className="mt-1 text-xs text-warn" role="status" data-blocker>
          Type WIPE to confirm. The button stays grey until then.
        </p>
      )}
    </section>
  );
}
