import { c0, c1, c3, c4, c6, c7, c15, c19, c24, c26, c36, c38 } from './classes';
/**
 * Sales history and the day close.
 *
 * This is the screen an accountant asks for: every completed sale for a date, split by rail,
 * with refunds subtracted and the manual confirmations stated separately from what slip actually
 * observed. It prints as plain text and exports as CSV, because both outlive a web page.
 *
 * The refund form lives here rather than on the receipt for one reason: a refund is usually
 * decided minutes or days later, and the receipt is gone by then.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { resolveInvoice, sameInvoice, type Invoice } from '../core/orders';
import ConfirmButton from './ConfirmButton';
import { priceText, readReceipt } from '../core/digital-receipt';
import { sequenceDay } from '../core/day-sequence';
import {
  adoptDay,
  describeAdopt,
  describeMerge,
  exportDay,
  mergeDayBundles,
  readDayBundle,
} from '../core/handoff';
import { closeDay, dayFingerprint, unresolved, unclosedDays } from '../core/day-close';
import { createLedger, fromWire } from '../core/ledger';
import { createRepository } from '../core/accounts';
import { closeReport, dayClose, daysWithSales, grossPrices, salesCsv, type SaleRow } from '../core/history';
import { findSales } from '../core/findsale';
import {
  METHOD_LABEL,
  checkRefund,
  makeRefund,
  refundedSoFar,
  suggestedLineRefundAtoms,
  type RefundMethod,
} from '../core/refunds';
import { refundRequest } from '../core/refund';
import { rangeClose, rangeCsv, rollUpMonths, summaryCsv } from '../core/report-range';
import { loadSettings } from '../core/settings';
import { escposReceipt, escposSummary } from '../core/escpos';
import { floatVarianceMinor, formatMinorMoney, parseMoneyToMinor, readFloat, saveFloat, addFloatMovement, floatMovementNetMinor, denominationsFor, countCashMinor, nextDate, fiatDecimals } from '../core/float';
import { bestSellers, busyHours, journalCsv, refundsByReason } from '../core/reports';
import { sendEscposBytes, usbSerialSupported } from '../core/escpos-serial';
import { lastBackupAt } from '../core/backup';
import { formatCoinAmount } from '../core/money';
import { ScanField } from './Scan';
import { escapeHtml, openPrintable } from './print';
import Sheet from './Sheet';
import InfoVideo from './InfoVideo';
import Blocker from './Blocker';
import { store as appStore } from '../core/storage';
import { logAudit, readAudit } from '../core/audit';
import { isDayLocked, lockDay, lockDaysBefore, unlockDay } from '../core/day-lock';
import { verifyPin } from '../core/lock';
import { isCashierMode } from '../core/roles';
import { readBackupRing } from '../core/backup-ring';

const COIN_WORD = { btc: 'Bitcoin', ltc: 'Litecoin' } as const;

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Plain number for "how long since the last `.slip` file". Hours < 1 read as "today". */
function backupNudgeText(at: string | null): string {
  if (!at) return 'never — take one now';
  const then = new Date(at).getTime();
  if (Number.isNaN(then)) return 'today';
  const hours = (Date.now() - then) / 3_600_000;
  if (hours < 1) return 'today';
  const days = Math.floor(hours / 24);
  if (days < 1) return 'today';
  return `${days} ${days === 1 ? 'day' : 'days'} ago`;
}

export default function History() {
  const ledger = useMemo(() => createLedger(appStore()), []);
  const settings = loadSettings(appStore()).settings;
  const [thermalNote, setThermalNote] = useState<string | null>(null);
  /** A drawer sheet for the day close: same numbers as the A4, in 24/32/48 columns. */
  function dayThermalBytes(title = 'DAY CLOSE') {
    const lines: string[] = [`Day: ${date}`, `Sales: ${close.count}`];
    for (const c of close.coins) {
      const t = close.byCoin[c];
      lines.push(`${c.toUpperCase()} net: ${formatCoinAmount(t.netAtoms, c)}`);
      lines.push(`  seen on chain: ${formatCoinAmount(t.observedAtoms, c)}`);
      lines.push(`  marked by you: ${formatCoinAmount(t.manualAtoms, c)}`);
      lines.push(`  refunded: ${formatCoinAmount(t.refundedAtoms, c)}`);
    }
    lines.push(`Cancelled (not takings): ${close.cancelledCount}`);
    return escposSummary(settings, `${title} — ${date}`, lines, {
      columns: settings.escposColumns,
      asciiOnly: settings.escposAsciiOnly,
      cut: settings.escposCut,
    });
  }
  function saveDayThermal() {
    if (close.count === 0) return;
    const bytes = dayThermalBytes();
    const url = URL.createObjectURL(new Blob([bytes as unknown as BlobPart], { type: 'application/octet-stream' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `slip-day-close-${date}.bin`;
    a.click();
    URL.revokeObjectURL(url);
    setThermalNote('Day close saved for a thermal printer — not a receipt.');
  }
  function saveXReport() {
    if (close.count === 0) return;
    const bytes = dayThermalBytes('MID-DAY X');
    const url = URL.createObjectURL(new Blob([bytes as unknown as BlobPart], { type: 'application/octet-stream' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `slip-x-report-${date}.bin`;
    a.click();
    URL.revokeObjectURL(url);
    setThermalNote('Mid-day X report saved for a thermal printer — not a receipt.');
  }
  async function printDayThermal() {
    if (close.count === 0) return;
    if (!usbSerialSupported()) {
      setThermalNote('This browser cannot open a USB printer. Save the thermal summary instead.');
      return;
    }
    try {
      await sendEscposBytes(dayThermalBytes());
      setThermalNote('Day close sent over USB. Check the paper.');
    } catch (e) {
      setThermalNote(e instanceof Error ? `USB printing stopped: ${e.message}` : 'USB printing stopped.');
    }
  }

  const [version, setVersion] = useState(0);
  const todayIso = today();
  const [date, setDate] = useState(todayIso);
  const savedFloat = readFloat(appStore(), date);
  const [floatOpening, setFloatOpening] = useState(
    typeof savedFloat.openingMinor === 'number' ? formatMinorMoney(savedFloat.openingMinor, settings.currency) : '',
  );
  const [floatCounted, setFloatCounted] = useState(
    typeof savedFloat.countedMinor === 'number' ? formatMinorMoney(savedFloat.countedMinor, settings.currency) : '',
  );
  const [floatExpected, setFloatExpected] = useState(
    typeof savedFloat.expectedMinor === 'number' ? formatMinorMoney(savedFloat.expectedMinor, settings.currency) : '',
  );
  const [floatNote, setFloatNote] = useState<string | null>(null);
  const [cashCounts, setCashCounts] = useState<Record<string, string>>({});
  const [floatVersion, setFloatVersion] = useState(0);
  const [payKind, setPayKind] = useState<'pay-in' | 'pay-out'>('pay-in');
  const [payAmount, setPayAmount] = useState('');
  const [payReason, setPayReason] = useState('');
  const [dayLocked, setDayLocked] = useState(() => isDayLocked(appStore(), todayIso));
  const [unlockPin, setUnlockPin] = useState('');
  const [lockNote, setLockNote] = useState<string | null>(null);
  const [auditVersion, setAuditVersion] = useState(0);
  useEffect(() => {
    setDayLocked(isDayLocked(appStore(), date));
    setUnlockPin('');
    setLockNote(null);
    const f = readFloat(appStore(), date);
    setFloatOpening(typeof f.openingMinor === 'number' ? formatMinorMoney(f.openingMinor, settings.currency) : '');
    setFloatExpected(typeof f.expectedMinor === 'number' ? formatMinorMoney(f.expectedMinor, settings.currency) : '');
    setFloatCounted(typeof f.countedMinor === 'number' ? formatMinorMoney(f.countedMinor, settings.currency) : '');
    setFloatNote(null);
    setCashCounts({});
    setPayAmount('');
    setPayReason('');
  }, [date, settings.currency]);
  function lockThisDay() {
    lockDay(appStore(), date);
    setDayLocked(true);
    logAudit(appStore(), 'day-lock', `Locked the day ${date} after closing.`);
    setAuditVersion((v) => v + 1);
    setLockNote(`Day ${date} locked. Unlock it before changing anything on that day.`);
  }
  async function unlockThisDay() {
    if (settings.pinHash && settings.pinSalt) {
      const ok = await verifyPin(unlockPin, settings.pinSalt, settings.pinHash);
      if (!ok) {
        setLockNote('That PIN did not match. The day stays locked.');
        return;
      }
    }
    unlockDay(appStore(), date);
    setDayLocked(false);
    setUnlockPin('');
    logAudit(appStore(), 'day-unlock', `Unlocked the day ${date}.`);
    setAuditVersion((v) => v + 1);
    setLockNote(`Day ${date} unlocked.`);
  }
  /** What the last handoff did, in the merchant's words. Empty until they use it. */
  const [handoffNote, setHandoffNote] = useState('');
  /** The range the merchant wants a report for; starts as the day they are looking at. */
  const [rangeFrom, setRangeFrom] = useState(date);
  const [rangeTo, setRangeTo] = useState(date);
  const [rangeNote, setRangeNote] = useState('');
  /** Where the customer asked for their money. slip cannot know it, so the merchant supplies it. */
  const [refundAddr, setRefundAddr] = useState('');
  const [find, setFind] = useState('');
  const [exported, setExported] = useState('');
  const [reviewed, setReviewed] = useState('');
  const [backupConfirmed, setBackupConfirmed] = useState('');

  // The reconciliation sweep can complete a sale while this panel is open; without this the
  // day close would quietly show the numbers from before the sweep.
  useEffect(() => {
    const onChanged = () => setVersion((v) => v + 1);
    window.addEventListener('slip:data-changed', onChanged);
    return () => window.removeEventListener('slip:data-changed', onChanged);
  }, []);

  const data = ledger.load();
  const fingerprint = dayFingerprint(data, date);
  const unfinished = unresolved(data, date);
  const previous = unclosedDays(data, todayIso)[0];
  const isClosed = data.closures?.some((c) => c.date === date && c.fingerprint === fingerprint);
  let backupCurrent = false;
  try {
    const raw = appStore().getItem('slip.backup-books.v1');
    if (raw) backupCurrent = dayFingerprint(fromWire(JSON.parse(raw)), date) === fingerprint;
  } catch {
    /* invalid or unavailable backup evidence is not success */
  }
  const canClose =
    unfinished.length === 0 &&
    exported === fingerprint &&
    reviewed === fingerprint &&
    backupCurrent &&
    backupConfirmed === fingerprint;
  async function confirmClose() {
    if (isCashierMode()) {
      setNote({ kind: 'warn', text: 'Cashier mode is on. The owner switches back in Settings before closing the day.' });
      return;
    }
    try {
      await ledger.transaction((draft) => {
        const latest = draft.load();
        closeDay(latest, date, {
          fingerprint,
          report: exported === fingerprint,
          reviewed: reviewed === fingerprint,
          backup: backupCurrent && backupConfirmed === fingerprint,
        });
        draft.save(latest);
      });
      setVersion((v) => v + 1);
    } catch (e) {
      setNote({ kind: 'bad', text: e instanceof Error ? e.message : 'Day could not be closed' });
    }
  }
  async function resolveSale(captured: Invoice, action: 'cancel' | 'manual') {
    try {
      await ledger.transaction(draft => {
        const live = draft.load().invoices.find(i => i.id === captured.id);
        if (!live || !sameInvoice(live, captured)) throw new Error('Sale changed. Review the latest Books before resolving.');
        const next = resolveInvoice(live, action);
        draft.touchInvoice(live.id, { status: next.status, manual: next.manual, confirmedAt: next.confirmedAt });
      });
      setVersion(v => v + 1);
      window.dispatchEvent(new Event('slip:data-changed'));
    } catch(e) { setNote({kind:'bad',text:e instanceof Error ? e.message : 'Could not resolve sale'}); }
  }
  const days = useMemo(() => {
    const list = daysWithSales(data.invoices);
    return list.includes(date) ? list : [date, ...list];
  }, [data.invoices, date]);

  // Which chain each wallet takes, so the books never add Litecoin atoms to Bitcoin atoms.
  const coinOf = useCallback(
    (walletId: string) =>
      createRepository(appStore())
        .load()
        .accounts.find((a) => a.id === walletId)?.coin ?? 'btc',
    [],
  );
  const close = useMemo(
    () => dayClose(data.invoices, data.refunds, date, coinOf),
    [data, date, coinOf],
  );
  /** The selected range is only computed when the merchant opens the summary — a year of quiet days costs nothing until asked for. */
  const [showSummary, setShowSummary] = useState(false);
  let rangeReport: ReturnType<typeof rangeClose> | null = null;
  if (showSummary) {
    try {
      rangeReport = rangeClose(data.invoices, data.refunds, rangeFrom, rangeTo, coinOf);
    } catch {
      rangeReport = null;
    }
  }
  const mixed = close.coins.length > 1;
  /**
   * "Sale 14 of the day" — derived from the records the day already holds, never stored, so the
   * roll, the sheet and the CSV cannot disagree about which sale is which. A missing receipt is
   * then a missing number, not a quiet gap.
   */
  const sequence = useMemo(() => {
    const byId = new Map<string, number | null>();
    const seq = sequenceDay(
      close.rows.map((r) => ({ id: r.id, createdAt: r.at })),
      date,
    );
    for (const row of seq.rows) byId.set(row.id, row.ordinal);
    return { ordinalOf: (id: string) => byId.get(id) ?? null, total: seq.total };
  }, [close.rows, date]);
  const prices = useMemo(() => grossPrices(close.rows), [close.rows]);
  /** A day with two coins gets two numbers, never one blended sentence. */
  const perCoin = (pick: (t: (typeof close.byCoin)['btc']) => bigint) =>
    close.coins.map((c) => formatCoinAmount(pick(close.byCoin[c]), c)).join(' + ');

  // The search runs over the day's rows, so a match keeps the day's totals beside it.
  const visibleRows = useMemo(() => {
    if (find.trim().length < 2) return close.rows;
    const matched = new Set(findSales(data.invoices, find, 40).map((m) => m.invoice.id));
    const rows = close.rows.filter((r) => matched.has(r.id));
    return rows.length > 0 ? rows : close.rows;
  }, [find, close.rows, data.invoices]);

  // Sales that were started on this day and walked away from. Kept separate from the
  // takings: they were never paid, so they never join the day's total.
  const cancelledRows = useMemo(
    () =>
      data.invoices
        .filter((i) => i.status === 'cancelled' && i.createdAt.slice(0, 10) === date)
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0)),
    [data.invoices, date],
  );

  const [refunding, setRefunding] = useState<SaleRow | null>(null);
  const [refundLines, setRefundLines] = useState<number[]>([]);
  const [atoms, setAtoms] = useState('');
  const [method, setMethod] = useState<RefundMethod>('onchain-sent');
  const [reason, setReason] = useState('');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState<{ kind: 'ok' | 'warn' | 'bad'; text: string } | null>(null);

  // The backup nudge. The `.slip` file is the only recovery for a lost phone or a forgotten
  // PIN, so the day close says how old it is (or that it has never been taken) out loud.
  const [backupAt, setBackupAt] = useState<string | null>(() => lastBackupAt(appStore()));
  useEffect(() => {
    const onChanged = () => setBackupAt(lastBackupAt(appStore()));
    window.addEventListener('slip:data-changed', onChanged);
    return () => window.removeEventListener('slip:data-changed', onChanged);
  }, []);

  const invoiceFor = (row: SaleRow) => data.invoices.find((i) => i.id === row.id)!;

  function startRefund(row: SaleRow) {
    if (isDayLocked(appStore(), row.at.slice(0, 10))) {
      setNote({ kind: 'warn', text: `The day ${row.at.slice(0, 10)} is locked. Unlock it before recording a refund.` });
      return;
    }
    const remaining = invoiceFor(row).amountAtoms - refundedSoFar(data.refunds, row.id);
    setRefundAddr('');
    setRefunding(row);
    setRefundLines([]);
    setAtoms(remaining.toString());
    setMethod('onchain-sent');
    setReason('');
    setReference('');
    setNote(null);
  }

  async function saveRefund() {
    if (!refunding) return;
    if (isDayLocked(appStore(), refunding.at.slice(0, 10))) {
      setNote({ kind: 'warn', text: `The day ${refunding.at.slice(0, 10)} is locked. Unlock it before recording a refund.` });
      return;
    }
    const invoice = invoiceFor(refunding);
    let value: bigint;
    try {
      value = BigInt(atoms.trim());
    } catch {
      setNote({ kind: 'bad', text: 'type a whole number of sats' });
      return;
    }
    const check = checkRefund(invoice, data.refunds, value);
    if (!check.ok) {
      setNote({ kind: 'bad', text: check.reason ?? 'that refund is not possible' });
      return;
    }
    if (reason.trim().length < 3) {
      setNote({ kind: 'bad', text: 'give a reason — your future self will want it' });
      return;
    }
    const refund = makeRefund({
      invoice,
      atoms: value,
      method,
      reason,
      reference,
      ...(refundLines.length > 0 ? { lineIndexes: refundLines } : {}),
    });
    try {
      await ledger.transaction((draft) => {
        const live = draft.load();
        const sale = live.invoices.find((i) => i.id === invoice.id);
        if (!sale) throw new Error('Sale no longer exists.');
        const latest = checkRefund(sale, live.refunds, value);
        if (!latest.ok) throw new Error(latest.reason ?? 'Refund changed in another tab.');
        draft.addRefund(refund);
      });
    } catch (e) {
      setNote({ kind: 'bad', text: e instanceof Error ? e.message : 'Refund was not recorded' });
      return;
    }
    setVersion((v) => v + 1);
    logAudit(
      appStore(),
      'refund',
      `Recorded a refund of ${value} sats for sale ${refunding.receiptNumber} (${METHOD_LABEL[method]}): ${reason.trim()}.`,
    );
    setAuditVersion((v) => v + 1);
    setRefunding(null);
    setNote({
      kind: 'ok',
      text: `refund recorded: ${value} sats (${METHOD_LABEL[method]}). slip did not move any money — this is a record.`,
    });
  }

  const csv = salesCsv([
      ...close.rows,
      ...cancelledRows.map((i) => ({
        id: i.id,
        receiptNumber: i.receiptNumber,
        status: 'cancelled',
        coin: coinOf(i.walletId),
        at: i.createdAt,
        walletLabel: i.walletLabel,
        rail: 'other' as const,
        atoms: 0n,
        refundedAtoms: 0n,
        netAtoms: 0n,
        manual: false,
        note: 'Cancelled — not taken',
        receivedAtoms: null,
        overpaidAtoms: 0n,
      })),
    ]);
  /** Hand this day's sales to another phone as a file a human carries. Not a sync: one direction. */
  function handOffDay() {
    const bundle = exportDay(data, date, settings.businessName || 'this counter');
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `slip-day-${date}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setHandoffNote(
      `Handed off ${bundle.wire.invoices.length} sale${bundle.wire.invoices.length === 1 ? '' : 's'} for ${date}. The other phone adopts it, and both then number the day the same.`,
    );
  }

  async function adoptDayFile(files: File[]) {
    if (files.length === 0) return;
    try {
      const bundles: ReturnType<typeof readDayBundle>[] = [];
      for (const file of files) bundles.push(readDayBundle(await file.text()));
      let said = '';
      await ledger.transaction((draft) => {
        const single = bundles.length === 1 ? bundles[0] : undefined;
        if (single) {
          const result = adoptDay(draft.load(), single);
          draft.save(result.ledger);
          said = describeAdopt(result, single.device);
          return;
        }
        const merged = mergeDayBundles(draft.load(), bundles);
        draft.save(merged.ledger);
        said = describeMerge(merged);
      });
      setVersion((v) => v + 1);
      window.dispatchEvent(new Event('slip:data-changed'));
      setHandoffNote(
        `${said} ${files.length > 1 ? `${files.length} till files merged. ` : ''}Nothing from this phone was overwritten.`,
      );
      logAudit(
        appStore(),
        'merge',
        `Adopted ${files.length} day file${files.length === 1 ? '' : 's'} into the books: ${said}`,
      );
      setAuditVersion((v) => v + 1);
    } catch (e) {
      setHandoffNote(e instanceof Error ? e.message : 'that file could not be read');
    }
  }

  /** One row per month per coin — the summary a bookkeeper asks for before the detail. */
  function downloadSummaryCsv() {
    try {
      const report = rangeClose(data.invoices, data.refunds, rangeFrom, rangeTo, coinOf);
      const blob = new Blob([summaryCsv(report)], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `slip-summary-${rangeFrom}-to-${rangeTo}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      const months = rollUpMonths(report).length;
      setRangeNote(
        `summary downloaded: ${months} month${months === 1 ? '' : 's'}, one row per month and coin. Totals are exact atoms.`,
      );
    } catch (e) {
      setRangeNote(e instanceof Error ? e.message : 'that range could not be read');
    }
  }

  /** Yesterday, this month, last month, this year — the UTC day keys the books already use. */
  function rangePreset(kind: 'yesterday' | 'month' | 'last' | 'year') {
    const y = Number(todayIso.slice(0, 4));
    const m = Number(todayIso.slice(5, 7));
    if (kind === 'yesterday') {
      const day = new Date(`${todayIso}T00:00:00Z`);
      day.setUTCDate(day.getUTCDate() - 1);
      const key = day.toISOString().slice(0, 10);
      setRangeFrom(key);
      setRangeTo(key);
    } else if (kind === 'month') {
      setRangeFrom(`${todayIso.slice(0, 7)}-01`);
      setRangeTo(todayIso);
    } else if (kind === 'year') {
      setRangeFrom(`${y}-01-01`);
      setRangeTo(todayIso);
    } else {
      const first = new Date(Date.UTC(y, m - 2, 1));
      const last = new Date(Date.UTC(y, m - 1, 0));
      setRangeFrom(first.toISOString().slice(0, 10));
      setRangeTo(last.toISOString().slice(0, 10));
    }
    setRangeNote('');
  }

  /** A range report: the days between two dates, silent days included, one CSV. */
  function downloadRangeCsv() {
    try {
      const report = rangeClose(data.invoices, data.refunds, rangeFrom, rangeTo, coinOf);
      const blob = new Blob([rangeCsv(report)], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `slip-range-${rangeFrom}-to-${rangeTo}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      setRangeNote(
        `${report.count} sale${report.count === 1 ? '' : 's'} across ${report.days.length} day${report.days.length === 1 ? '' : 's'}` +
          (report.silentDays.length
            ? `, including ${report.silentDays.length} day${report.silentDays.length === 1 ? '' : 's'} with no sales — a silent day is in the file, not missing from it.`
            : '.'),
      );
    } catch (e) {
      setRangeNote(e instanceof Error ? e.message : 'that range could not be read');
    }
  }

  function downloadCsv() {
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `slip-sales-${date}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setExported(fingerprint);
    const readProse = (node: HTMLElement) => {
      const copy = node.cloneNode(true) as HTMLElement;
      copy.querySelectorAll('button, select, label').forEach((el) => el.remove());
      copy.querySelectorAll('.chip').forEach((el) => el.insertAdjacentText('afterend', ' '));
      const lines: string[] = [];
      const walk = (el: HTMLElement) => {
        const hasText = [...el.childNodes].some(
          (child) =>
            child.nodeType === Node.TEXT_NODE && (child.textContent ?? '').trim().length > 0,
        );
        if (hasText || el.children.length === 0) {
          const line = el.innerText.replace(/\s+/g, ' ').trim();
          if (line) lines.push(line);
          return;
        }
        for (const child of el.children) walk(child as HTMLElement);
      };
      walk(copy);
      return lines.join('\n');
    };
    const bits = [
      document.querySelector('[data-today-line]'),
      document.querySelector('[data-books-observed]'),
      ...document.querySelectorAll('[data-sale-row]'),
    ]
      .filter((node): node is HTMLElement => node instanceof HTMLElement)
      .map((node) => readProse(node))
      .filter((bit) => bit.length > 0);
    const words = bits
      .join('\n\n')
      .replace(/[ \t]+\n/g, '\n')
      .trim();
    const html =
      `<!doctype html><title>Books</title>` +
      '<style>body{background:#fff;color:#000;font:16px/1.45 ui-monospace,monospace;margin:16px}pre{white-space:pre-wrap;margin:0}</style>' +
      `<pre>${escapeHtml(words)}</pre>`;
    openPrintable(html, 'slip-books');
  }

  function printClose(page: 'roll' | 'a4' = 'roll') {
    const report = closeReport(close, settings.businessName);
    const rows = report.lines
      .map((line) => {
        const cut = line.indexOf(': ');
        if (cut > 0 && cut < 28) {
          return `<div class="row"><span>${escapeHtml(line.slice(0, cut))}</span><span>${escapeHtml(line.slice(cut + 2))}</span></div>`;
        }
        return `<p>${escapeHtml(line)}</p>`;
      })
      .join('');
    if (page === 'a4') {
      // A till roll is 80mm wide: on a sheet of A4 that is a thin strip down the left edge, which is
      // what a shopkeeper got when they printed a busy day to keep or to hand to an accountant. This is
      // the same report set for the paper it is going on, with the same numbers and the same words —
      // nothing is rounded or dropped, and the mixed-coin sentence stays exactly as the roll prints it.
      // Two sources, each good at one thing: the totals come from the same line list the roll prints,
      // so the two sheets can never disagree; the sale rows come from the structured day close, so the
      // columns are real columns instead of padded text that shifts when a rail name is longer.
      const isSaleLine = (line: string) => /^\d{2}:\d{2}\s/.test(line);
      const totals = report.lines
        .filter((line) => line.trim().length > 0 && !isSaleLine(line))
        .map((line) => {
          const cut = line.indexOf(': ');
          if (cut > 0 && cut < 28) {
            return `<tr><th>${escapeHtml(line.slice(0, cut))}</th><td>${escapeHtml(line.slice(cut + 2))}</td></tr>`;
          }
          return `<tr class="word"><td colspan="2">${escapeHtml(line)}</td></tr>`;
        })
        .join('');
      const sales = close.rows
        .map(
          (r) =>
            `<tr class="sale"><td class="c0">${escapeHtml(r.at.slice(11, 16))}</td>` +
            `<td class="c1">${escapeHtml(r.receiptNumber ?? r.id)}</td>` +
            `<td class="c2">${escapeHtml(formatCoinAmount(r.netAtoms, r.coin))}` +
            (r.price ? `<br><small>Asked: ${escapeHtml(priceText(r.price, r.coin))}</small>` : '') + '</td>' +
            `<td class="c3">${escapeHtml(r.rail)}</td>` +
            `<td class="c4">${
              sequence.ordinalOf(r.id) === null
                ? ''
                : `sale ${sequence.ordinalOf(r.id)} of ${sequence.total}`
            }</td></tr>`,
        )
        .join('');
      const html =
        `<!doctype html><title>${escapeHtml(report.title)}</title>` +
        `<style>
  @page { size: A4; margin: 14mm }
  html, body { margin: 0; background: #fff; color: #000 }
  body { font: 16px/1.45 Palatino, Georgia, serif }
  .page { width: 182mm; margin: 0 auto; padding-top: 2mm }
  .rule { border-top: 3px solid #000; border-bottom: 1px solid #000; height: 4px; margin: 0 0 16px }
  h1 { font-size: 34px; font-weight: 500; line-height: 1.1; margin: 0 }
  .sub { margin-top: 6px; font: 14px/1.4 ui-monospace, Menlo, monospace }
  table { width: 100%; margin-top: 14px; border-collapse: collapse; font: 14px/1.4 ui-monospace, Menlo, monospace }
  /* A busy day runs to a second page. A row must not be cut in half at the break, and the footer must
     not sit alone on a page of its own. */
  tr, .foot { break-inside: avoid }
  th { width: 46mm; text-align: left; font-weight: 400; padding: 5px 0; border-bottom: 1px solid #000; vertical-align: top }
  td { padding: 5px 0; border-bottom: 1px solid #000; text-align: right; font-weight: 700; vertical-align: top }
  tr.word th, tr.word td { border-bottom: 0 }
  tr.word td { text-align: left; font-weight: 400; padding: 2px 0; font-family: Palatino, Georgia, serif; font-size: 14px }
  tr.sale td { padding: 2px 0; border-bottom: 1px dotted #999; font-weight: 400; text-align: left; white-space: nowrap }
  tr.sale td.c0 { width: 16mm; color: #333 }
  tr.sale td.c1 { width: 40mm }
  tr.sale td.c2 { text-align: right; font-weight: 700 }
  tr.sale td.c3 { width: 30mm; text-align: right }
  table.sales { margin-top: 14px; table-layout: fixed }
  tr.sale td.c0 { width: 16mm }
  tr.sale td.c1 { width: auto }
  tr.sale td.c2 { width: 36mm }
  tr.sale td.c3 { width: 28mm }
  tr.head td { font-size: 12px; text-transform: uppercase; letter-spacing: 0.06em; border-bottom: 1px solid #000; padding-bottom: 4px; text-align: left; font-weight: 700 }
  tr.head td.c2, tr.head td.c3 { text-align: right }
  .foot { margin-top: 22px; padding-top: 10px; border-top: 1px solid #000; font: 13px/1.5 ui-monospace, Menlo, monospace }
  .foot p { margin: 0 }
</style>
<div class="page"><div class="rule"></div>${settings.logoDataUrl ? `<img src="${settings.logoDataUrl}" alt="" style="height:52px;width:auto;max-width:220px;object-fit:contain;display:block;margin:0 0 8px">` : ''}<h1>${escapeHtml(settings.businessName || 'slip')}</h1>
<div class="sub">${escapeHtml(report.title)}</div>
<table>${totals}</table>${close.rows.length ? `<table class="sales"><tr class="head"><td class="c0">Time</td><td class="c1">Invoice</td><td class="c2">Net</td><td class="c3">Rail</td><td class="c4">Count</td></tr>${sales}</table>` : ''}
<div class="foot"><p>Nothing here was rounded. A manual confirmation counts only because you said so.</p>
<p>slip · watch-only · no keys, no server</p></div></div>`;
      if (!openPrintable(html, 'slip-close-a4', 'width=900,height=1200')) {
        setNote({ kind: 'warn', text: 'allow pop-ups to print the day close' });
      }
      return;
    }
    const html =
      `<!doctype html><title>${escapeHtml(report.title)}</title>` +
      '<style>@page{size:80mm auto;margin:4mm}body{width:72mm;font:12px/1.45 ui-monospace,monospace;color:#000;background:#fff;margin:0}' +
      '.row{display:flex;justify-content:space-between;gap:8px;border-bottom:1px dotted #000;padding:3px 0}' +
      '.row span:last-child{font-weight:700}p{margin:6px 0}</style>' +
      rows;
    if (!openPrintable(html, 'slip-close')) {
      setNote({ kind: 'warn', text: 'allow pop-ups to print the day close' });
    }
  }

  return (
    <section
      className={`mt-6 panel v2-books`}
      data-version={version}
      data-panel="history"
      data-close-count={close.count}
      data-close-net={close.netAtoms.toString()}
      data-close-refunded={close.refundedAtoms.toString()}
      data-close-observed={close.observedAtoms.toString()}
      data-close-manual={close.manualAtoms.toString()}
      data-rail-onchain={close.byRail.onchain.toString()}
      data-rail-lightning={close.byRail.lightning.toString()}
      data-rail-manual={close.byRail.manual.toString()}
    >
      <p className="eyebrow">History &amp; day close</p>
      <nav aria-label="Books day" className="mt-3 flex flex-wrap items-end gap-2">
        <label className="block" htmlFor="hs-date">
          <span className="eyebrow">Day</span>
          <select
            id="hs-date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={c4}
          >
            {days.slice(0, 60).map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn btn-secondary" onClick={() => setDate(todayIso)}>Today</button>
      </nav>
      <div className="flex items-center gap-2">
        <h2 className="panel-title mt-1">What you rang up</h2>
        <InfoVideo
          src="videos/04-books.mp4"
          poster="videos/04-books.jpg"
          title="The books and the day close"
          seconds={13}
        />
      </div>
      <p className={c0}>
        Completed sales only. Refunds are subtracted, and the sheet always states how much a human
        confirmed rather than slip observed.
      </p>

      {/* The day's line before its detail: the number a shopkeeper came for, and what it is made of. */}
      <div
        className={`mt-3 rounded-xl border border-line bg-surface p-3 v2-slip v2-slip-tear`}
        data-today-line
        data-books-sheet
        data-cancelled-count={close.cancelledCount}
        data-cancelled-atoms={close.cancelledAtoms.toString()}
      >
        <div className={c19}>
          <p className="eyebrow">{date === todayIso ? 'Today' : 'That day'}</p>
          <p className="text-[11px] text-muted">
            {close.count === 0
              ? 'Nothing taken'
              : `${close.count} ${close.count === 1 ? 'sale' : 'sales'}${close.manualAtoms > 0n ? ` · ${perCoin((t) => t.manualAtoms)} confirmed by you` : ' · all seen by slip'}`}
          </p>
        </div>
        {mixed ? (
          // Two chains in one day: two numbers, each named, and the sentence that says why there is
          // no single one. Atoms of Litecoin and atoms of Bitcoin are different money.
          <div data-books-mixed className="mt-1">
            {close.coins.map((coin) => (
              <p key={coin} className="mt-1 flex flex-wrap items-baseline gap-2">
                <span className="eyebrow w-16 shrink-0">{COIN_WORD[coin]}</span>
                <span className="figure text-[1.6rem] font-bold leading-none tabular-nums">
                  {formatCoinAmount(close.byCoin[coin].netAtoms, coin)}
                </span>
              </p>
            ))}
            <p className={c24}>
              This day has two coins, so it has two totals. They are never added together — a
              Litecoin litoshi is not a Bitcoin satoshi, and one number for both would be true of
              neither.
            </p>
          </div>
        ) : (
          <p className="figure v2-engrave mt-1 text-[2rem] font-bold leading-none tabular-nums">
            {formatCoinAmount(close.netAtoms, close.coins[0] ?? 'btc')}
          </p>
        )}
        {prices && <p className={c24}>Asked before refunds: {prices}</p>}
        {<span className="v2-rule v2-rule-tight" aria-hidden />}
        {close.cancelledCount > 0 && (
          <p className="mt-1 text-xs text-muted" data-cancelled>
            {close.cancelledCount} {close.cancelledCount === 1 ? 'sale was' : 'sales were'} started
            and cancelled — {perCoin((t) => t.cancelledAtoms)} was never taken
          </p>
        )}
        {close.count > 0 &&
          close.coins.map((coin) => {
            const t = close.byCoin[coin];
            return (
              <p key={coin} className="mt-1 text-xs text-muted" data-books-coin={coin}>
                {mixed ? `${COIN_WORD[coin]}: ` : ''}
                {formatCoinAmount(t.byRail.onchain, coin)} on-chain ·{' '}
                {formatCoinAmount(t.byRail.lightning, coin)} Lightning ·{' '}
                {formatCoinAmount(t.byRail.manual, coin)} marked by hand
                {t.refundedAtoms > 0n
                  ? ` · ${formatCoinAmount(t.refundedAtoms, coin)} refunded`
                  : ''}
              </p>
            );
          })}
        {close.count === 0 && close.cancelledCount > 0 && (
          <p className="mt-3 text-sm text-ink" data-empty-drawer>
            Nothing was taken. The drawer is empty. Cancelled lines are listed below, and they are
            not in this total.
          </p>
        )}
        {close.count === 0 && close.cancelledCount === 0 && (
          <p className="mt-3 text-sm text-ink">
            No sales on this day yet. Ring one up on Sell, and it lands here.
          </p>
        )}
        {date !== todayIso && (
          <button
            type="button"
            className={c15}
            onClick={() => setDate(todayIso)}
          >
            Show today
          </button>
        )}
      </div>

      <label className="mt-3 block" htmlFor="hs-find" data-panel="findsale">
        <span className="eyebrow">Find a sale</span>
        <input
          id="hs-find"
          value={find}
          onChange={(e) => setFind(e.target.value)}
          placeholder="amount, address ending, time, invoice…"
          className={c4}
        />
        <span className="mt-1 block text-[11px] text-muted">
          A customer comes back with a receipt and no invoice number: type what they remember.
        </span>
      </label>
      {previous && (
        <p className="mt-3 text-warn" data-unclosed-day>
          Not closed:{' '}
          <button type="button" className="underline" onClick={() => setDate(previous)}>
            Open Books for {previous}
          </button>
          . Late changes reopen a previously closed day.
        </p>
      )}
      <div className="mt-3 border border-line rounded-lg p-3" data-day-checklist>
        <h3>Day close checklist — {date}</h3>
        <p role="status">
          {isClosed
            ? 'Day explicitly closed. New records or changes reopen it.'
            : `${unfinished.length} unresolved payments. Resolve or explicitly cancel them before closing.`}
        </p>
        {unfinished.map((i) => (
          <div key={i.id} className="mt-2" data-unresolved-sale>
            <p>{i.receiptNumber ?? i.id}: {i.status}. Received: {(i.receivedAtoms === null || i.receivedAtoms === undefined) ? 'not checked' : i.receivedAtoms.toString() + ' atoms'}.</p>
            <p>Check the wallet first. Partial money is real money; marking paid records the full sale as manually accepted, not observed.</p>
            <ConfirmButton label="Accept as manually paid" confirmLabel="I checked and accept this sale as paid" onConfirm={() => void resolveSale(i, 'manual')} className="btn btn-secondary" />
            {!['seen', 'confirmed'].includes(i.status) && (i.receivedAtoms ?? 0n) === 0n && <ConfirmButton label="Cancel unpaid sale" confirmLabel="I checked the wallet: nothing received" onConfirm={() => void resolveSale(i, 'cancel')} className="btn btn-secondary" />}
          </div>
        ))}
        <label className="block mt-2">
          <input
            type="checkbox"
            checked={reviewed === fingerprint}
            onChange={(e) => setReviewed(e.target.checked ? fingerprint : '')}
          />{' '}
          I reviewed the per-coin totals above
        </label>
        <p className="mt-2">
          {exported === fingerprint
            ? 'Current report download requested. Confirm it finished.'
            : 'Download the current CSV report below.'}
        </p>
        <label className="block mt-2">
          <input
            type="checkbox"
            checked={backupConfirmed === fingerprint}
            onChange={(e) =>
              setBackupConfirmed(e.target.checked && backupCurrent ? fingerprint : '')
            }
          />{' '}
          I checked that a current encrypted backup finished downloading
        </label>
        <div className="mt-3 border border-line rounded-lg p-3" data-float-box>
          {(() => {
            const short = data.invoices.filter(
              (i) =>
                i.createdAt.slice(0, 10) === date &&
                i.status === 'complete' &&
                i.stockShort &&
                i.stockShort.length > 0,
            );
            if (short.length === 0) return null;
            return (
              <p className="mb-3 rounded-lg border border-line p-2 text-xs text-bad" data-below-stock>
                Below stock on {date}: {short.map((i) => `${i.receiptNumber ?? i.id} (${(i.stockShort ?? []).join(', ')})`).join('; ')}. The sales completed; the shelf count was driven below zero.
              </p>
            );
          })()}
          <h4 className="text-sm font-semibold">Cash float desk — {date}</h4>
          <p className="text-xs text-muted">
            Optional. Write down what was in the drawer at open, then count it at close. slip does the subtraction and
            keeps the note on this device; it never counts coins for you.
          </p>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            <label className="block text-xs text-muted" htmlFor="float-opening">
              Opening float ({settings.currency})
              <input
                id="float-opening"
                className="input mt-1 w-full"
                inputMode="decimal"
                value={floatOpening}
                onChange={(e) => setFloatOpening(e.target.value)}
                placeholder="0.00"
              />
            </label>
            <label className="block text-xs text-muted" htmlFor="float-expected">
              Expected cash ({settings.currency})
              <input
                id="float-expected"
                className="input mt-1 w-full"
                inputMode="decimal"
                value={floatExpected}
                onChange={(e) => setFloatExpected(e.target.value)}
                placeholder="optional"
              />
            </label>
            <label className="block text-xs text-muted" htmlFor="float-counted">
              Counted cash ({settings.currency})
              <input
                id="float-counted"
                className="input mt-1 w-full"
                inputMode="decimal"
                value={floatCounted}
                onChange={(e) => setFloatCounted(e.target.value)}
                placeholder="0.00"
              />
            </label>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="chip"
              data-save-float
              onClick={() => {
                const parseOr = (text: string) => {
                  if (text.trim() === '') return undefined;
                  const minor = parseMoneyToMinor(text, settings.currency);
                  return minor === null ? null : minor;
                };
                const opening = parseOr(floatOpening);
                const expected = parseOr(floatExpected);
                const counted = parseOr(floatCounted);
                if (opening === null || expected === null || counted === null) {
                  setFloatNote(
                    `Use a plain amount with a dot and at most ${fiatDecimals(settings.currency)} decimal(s).`,
                  );
                  return;
                }
                const current = readFloat(appStore(), date);
                const entry = {
                  ...current,
                  ...(opening !== undefined ? { openingMinor: opening } : {}),
                  ...(expected !== undefined ? { expectedMinor: expected } : {}),
                  ...(counted !== undefined ? { countedMinor: counted } : {}),
                };
                saveFloat(appStore(), date, entry);
                const variance = floatVarianceMinor(entry);
                setFloatNote(
                  variance === null
                    ? 'Float note saved on this device.'
                    : variance === 0
                      ? 'Saved. Counted cash matches expected exactly.'
                      : `Saved. Counted is ${variance > 0 ? 'over' : 'short'} by ${settings.currency} ${formatMinorMoney(Math.abs(variance), settings.currency)}.`,
                );
              }}
            >
              Save float note
            </button>
            {floatNote && (
              <span className="text-xs text-muted" role="status" data-float-note>
                {floatNote}
              </span>
            )}
          </div>
          <details className="mt-2 text-xs" data-cash-count>
            <summary className="cursor-pointer text-muted">
              Count notes and coins by denomination
            </summary>
            {(() => {
              const denoms = denominationsFor(settings.currency);
              if (denoms.length === 0) {
                return (
                  <p className="mt-2 text-xs text-muted" data-cash-count-unlisted>
                    Notes and coins are not listed for {settings.currency}. Type the counted cash above.
                  </p>
                );
              }
              return (
                <div className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2">
                  {denoms.map((value) => (
                    <label key={value} className="flex items-center justify-between gap-2 text-[11px] text-muted">
                      <span>
                        {settings.currency} {formatMinorMoney(value, settings.currency)}
                      </span>
                      <input
                        type="number"
                        min={0}
                        inputMode="numeric"
                        value={cashCounts[String(value)] ?? ''}
                        onChange={(e) => {
                          const next = e.target.value.replace(/[^\d]/g, '');
                          setCashCounts((prev) => ({ ...prev, [String(value)]: next }));
                        }}
                        className="input w-24 shrink-0 text-center"
                        data-denom={value}
                      />
                    </label>
                  ))}
                </div>
              );
            })()}
            <p className="mt-2 text-xs" data-cash-count-total>
              Count adds up to{' '}
              <span className="figure">
                {settings.currency} {formatMinorMoney(countCashMinor(cashCounts, settings.currency), settings.currency)}
              </span>
            </p>
            <div className="mt-1 flex flex-wrap gap-2">
              <button
                type="button"
                className="chip"
                data-use-cash-count
                onClick={() => {
                  const total = countCashMinor(cashCounts, settings.currency);
                  setFloatCounted(formatMinorMoney(total, settings.currency));
                  setFloatNote(
                    `Counted total ${settings.currency} ${formatMinorMoney(total, settings.currency)} copied into Counted cash — save it to keep it.`,
                  );
                }}
              >
                Use this count as counted cash
              </button>
              <button
                type="button"
                className="chip"
                data-clear-cash-count
                onClick={() => setCashCounts({})}
              >
                Clear the count
              </button>
            </div>
          </details>
          {(() => {
            const counted = readFloat(appStore(), date).countedMinor;
            if (typeof counted !== 'number') return null;
            const tomorrow = nextDate(date);
            return (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs" data-carry-over>
                <button
                  type="button"
                  className="chip"
                  data-carry-float
                  onClick={() => {
                    const next = readFloat(appStore(), tomorrow);
                    if (typeof next.openingMinor === 'number') {
                      setFloatNote(`${tomorrow} already has an opening float of ${settings.currency} ${formatMinorMoney(next.openingMinor, settings.currency)} — left unchanged.`);
                      return;
                    }
                    saveFloat(appStore(), tomorrow, { ...next, openingMinor: counted });
                    setFloatVersion((v) => v + 1);
                    setFloatNote(`Opening float for ${tomorrow} set to ${settings.currency} ${formatMinorMoney(counted, settings.currency)}. Day ${date} was not changed.`);
                    logAudit(appStore(), 'float', `Carried ${settings.currency} ${formatMinorMoney(counted, settings.currency)} counted on ${date} to ${tomorrow}'s opening float.`);
                  }}
                >
                  Use today's counted cash as {tomorrow}'s opening float
                </button>
                <span className="text-muted">
                  One tap. An already-set opening float is never overwritten.
                </span>
              </div>
            );
          })()}

          <div className="mt-3 border-t border-line pt-3" data-payinout>
            <h5 className="text-xs font-semibold">Pay in / pay out — {date}</h5>
            <p className="text-xs text-muted">
              Money moved in or out of the drawer during the day (a cash drop, petty change). Kept on
              this device with the float note. Nothing is sent anywhere.
            </p>
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <label className="text-xs text-muted">
                Type
                <select
                  className="input mt-1 block"
                  value={payKind}
                  onChange={(e) => setPayKind(e.target.value === 'pay-out' ? 'pay-out' : 'pay-in')}
                >
                  <option value="pay-in">Pay in (to drawer)</option>
                  <option value="pay-out">Pay out (from drawer)</option>
                </select>
              </label>
              <label className="text-xs text-muted">
                Amount ({settings.currency})
                <input
                  className="input mt-1 w-24"
                  inputMode="decimal"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  placeholder="0.00"
                />
              </label>
              <label className="text-xs text-muted">
                Reason
                <input
                  className="input mt-1 w-40"
                  value={payReason}
                  onChange={(e) => setPayReason(e.target.value)}
                  maxLength={80}
                  placeholder="change run"
                />
              </label>
              <button
                type="button"
                className="chip"
                data-add-movement
                onClick={() => {
                  const minor = parseMoneyToMinor(payAmount, settings.currency);
                  if (minor === null || minor <= 0) {
                    setFloatNote('Enter a pay in/out amount with a dot and no other symbols.');
                    return;
                  }
                  if (!payReason.trim()) {
                    setFloatNote('Give the pay in/out a short reason.');
                    return;
                  }
                  addFloatMovement(appStore(), date, {
                    kind: payKind,
                    amountMinor: minor,
                    reason: payReason,
                  });
                  setPayAmount('');
                  setPayReason('');
                  setFloatVersion((v) => v + 1);
                  setFloatNote(
                    payKind === 'pay-in'
                      ? `Pay in recorded: ${settings.currency} ${formatMinorMoney(minor, settings.currency)}.`
                      : `Pay out recorded: ${settings.currency} ${formatMinorMoney(minor, settings.currency)}.`,
                  );
                }}
              >
                Record movement
              </button>
            </div>
            {(() => {
              const entry = readFloat(appStore(), date);
              const moves = entry.movements ?? [];
              const net = floatMovementNetMinor(entry);
              return (
                <div className="mt-2 text-xs" data-movement-list key={floatVersion}>
                  {moves.length === 0 ? (
                    <p className="text-muted">No pay ins or pay outs recorded for {date}.</p>
                  ) : (
                    <>
                      <ul className="space-y-0.5">
                        {moves.map((m) => (
                          <li key={m.id} className="flex justify-between gap-2">
                            <span>
                              {m.kind === 'pay-in' ? 'In' : 'Out'} · {m.reason || 'no reason'}
                            </span>
                            <span className="figure">
                              {m.kind === 'pay-in' ? '+' : '−'}
                              {settings.currency} {formatMinorMoney(m.amountMinor, settings.currency)}
                            </span>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-1 text-muted">
                        Net movement: {net >= 0 ? '+' : '−'}
                        {settings.currency} {formatMinorMoney(Math.abs(net), settings.currency)}
                      </p>
                    </>
                  )}
                </div>
              );
            })()}
          </div>
        </div>

        {!backupCurrent && <p>Make a fresh backup of these records before confirming it.</p>}
        {(() => {
          if (!settings.backupReminder) return null;
          const newest = readBackupRing(appStore())[0]?.at;
          const old = !newest || Date.now() - new Date(newest).getTime() > 24 * 60 * 60 * 1000;
          if (!old) return null;
          return (
            <p className="text-xs text-muted" role="status" data-backup-reminder>
              No new encrypted backup on this device in the last 24 hours. Back up now keeps a copy in the backup ring.
            </p>
          );
        })()}
        <p>
          Export and backup completion are confirmed by you, not verified by the browser.{' '}
          <a className="underline" href="#backup">
            Back up now
          </a>
        </p>
        <button
          type="button"
          className="btn btn-secondary mt-2"
          aria-disabled={!canClose}
          onClick={() => {
            if (canClose) void confirmClose();
          }}
        >
          Confirm day closed
        </button>
        {!canClose && (
          <p>
            Resolve every payment, review totals, request the current report and confirm a
            downloaded backup first.
          </p>
        )}
      </div>
      <div className={`mt-3 grid gap-2 sm:grid-cols-4 v2-leaders`} data-books-totals>

        {[
          ['Sales', String(close.count)],
          ['Net', perCoin((t) => t.netAtoms)],
          ['Refunded', perCoin((t) => t.refundedAtoms)],
        ].map(([k, v]) => (
          <div key={k} className={c7}>
            <span className="eyebrow">{k}</span>
            <p className="figure mt-0.5 text-xs">{v}</p>
          </div>
        ))}
      </div>

      <details className="mt-3 rounded-lg border border-line p-3" data-seller-reports>
        <summary className="cursor-pointer text-sm font-semibold">
          What sold on {date} — best sellers and busy hours
        </summary>
        {(() => {
          const dayInvoices = data.invoices.filter(
            (i) => i.createdAt.slice(0, 10) === date && i.note !== 'rehearsal',
          );
          const sellers = bestSellers(dayInvoices);
          const hours = busyHours(dayInvoices);
          if (sellers.length === 0) {
            return <p className="mt-2 text-xs text-muted">No completed sales on {date}.</p>;
          }
          return (
            <div className="mt-2 grid gap-4 sm:grid-cols-2">
              <div>
                <h5 className="text-xs font-semibold">Best sellers</h5>
                <ul className="mt-1 space-y-0.5 text-xs">
                  {sellers.map((s) => (
                    <li key={s.name} className="flex justify-between gap-2">
                      <span>
                        {s.name} <span className="text-muted">×{s.quantity}</span>
                      </span>
                      <span className="figure">
                        {formatCoinAmount(s.atoms, 'btc')}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h5 className="text-xs font-semibold">Busy hours</h5>
                <ul className="mt-1 space-y-0.5 text-xs">
                  {hours.map((h) => (
                    <li key={h.hour} className="flex justify-between gap-2">
                      <span>{String(h.hour).padStart(2, '0')}:00</span>
                      <span className="figure">
                        {h.sales} {h.sales === 1 ? 'sale' : 'sales'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              {(() => {
                const dayRefunds = data.refunds.filter((r) => r.at.slice(0, 10) === date);
                if (dayRefunds.length === 0) {
                  return (
                    <p className="text-xs text-muted sm:col-span-2" data-refund-reasons>
                      No recorded refunds on {date}.
                    </p>
                  );
                }
                const coins = new Map<'btc' | 'ltc', typeof dayRefunds>();
                for (const r of dayRefunds) {
                  const inv = data.invoices.find((i) => i.id === r.invoiceId);
                  const coin: 'btc' | 'ltc' = inv && coinOf(inv.walletId) === 'ltc' ? 'ltc' : 'btc';
                  coins.set(coin, [...(coins.get(coin) ?? []), r]);
                }
                return (
                  <div className="sm:col-span-2" data-refund-reasons>
                    <h5 className="text-xs font-semibold">Refunds by reason — {date}</h5>
                    {[...coins.entries()].map(([coin, list]) => (
                      <ul key={coin} className="mt-1 space-y-0.5 text-xs">
                        {refundsByReason(list).map((r) => (
                          <li key={r.reason} className="flex justify-between gap-2">
                            <span>{r.reason}</span>
                            <span className="figure">{formatCoinAmount(r.atoms, coin)}</span>
                          </li>
                        ))}
                      </ul>
                    ))}
                  </div>
                );
              })()}
            </div>
          );
        })()}
      </details>

      <div className={`mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4 v2-leaders`} data-books-rails>
        {(
          [
            ['on-chain', perCoin(t => t.byRail.onchain)],
            ['lightning', perCoin(t => t.byRail.lightning)],
            ['manual', perCoin(t => t.byRail.manual)],
            ['other', perCoin(t => t.byRail.other)],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className={c7}>
            <span className="eyebrow">{k}</span>
            <p className="figure mt-0.5 text-[11px]">{v}</p>
          </div>
        ))}
      </div>

      <p className={c6} data-books-observed>
        Observed by slip: <span className="figure">{perCoin((t) => t.observedAtoms)}</span> ·
        confirmed by a human: <span className="figure">{perCoin((t) => t.manualAtoms)}</span>
      </p>

      <details className="mt-3" data-export-preview><summary>Preview accounting export &amp; column guide</summary>
        <p>Exact CSV for the selected UTC day, identical to the download. Filters on the screen do not filter this export. Completed and manual sales are included; cancelled rows have zero amounts and status cancelled. Waiting, short and expired requests are excluded, not takings.</p>
        <p>Reconcile each coin separately with your own wallet, refunds and manual records. Never add BTC and LTC atoms together. Manual yes is a human assertion, not an observed payment. Recorded refunds do not prove money was sent. Overpayments are notes; totals use the asked amount. This is not a tax calculation or an accountant integration.</p>
        <dl>{[
          ['invoice','Local sale identifier'],['date_time_utc','Sale creation time in UTC, not settlement time'],['wallet','Local wallet label'],['coin','btc or ltc; keep separate'],['rail','onchain, lightning, manual or other; cancelled uses other'],['atoms','Asked amount in smallest coin units; cancelled zero'],['refunded_atoms','Recorded refunds, capped at ask'],['net_atoms','Ask minus recorded refunds; cancelled zero'],['amount','Formatted net coin amount, not fiat'],['overpaid_atoms','Observed excess above tolerance, not added to takings'],['manual','yes means human-confirmed; no is not itself payment proof'],['note','Local sale note; cancelled says not taken'],['receipt_number','Daily receipt number or sale identifier fallback'],['status','complete or cancelled'],['day','The shop day this sale belongs to, in local time'],['day_ordinal','Sale 14 of 14: position within that day, derived from the books and never stored. Blank only when two records are indistinguishable']
        ].map(([name,meaning]) => <div key={name}><dt><strong>{name}</strong></dt><dd>{meaning}</dd></div>)}</dl>
        <p>Spreadsheet formula-like cells are prefixed with an apostrophe; commas, quotes and newlines use CSV escaping. Import text as text; do not enable formulas from untrusted data.</p>
        <label>Exact CSV preview<textarea readOnly value={csv} rows={8} className="w-full font-mono" data-csv-preview /></label>
      </details>
      <fieldset className="mt-3 flex flex-wrap gap-2">
        <legend>Reports &amp; exports — {date}</legend>
        <button
          type="button"
          onClick={() => {
            if (data.invoices.every((i) => i.createdAt.slice(0, 10) !== date)) return;
            downloadCsv();
          }}
          aria-disabled={data.invoices.every((i) => i.createdAt.slice(0, 10) !== date) || undefined}
          className="btn btn-secondary"
        >
          download CSV
        </button>
        <button
          type="button"
          onClick={() => {
            if (close.count === 0) return;
            printClose();
          }}
          aria-disabled={close.count === 0 || undefined}
          className={`btn btn-primary px-3 py-2 text-xs v2-close${close.count === 0 ? ' v2-blocked' : ''}`}
        >
          Close the day
        </button>
        <button
          type="button"
          onClick={() => {
            if (close.count === 0) return;
            printClose('a4');
          }}
          aria-disabled={close.count === 0 || undefined}
          className={`rounded-lg border border-line px-3 py-2 text-xs text-muted hover:text-ink${close.count === 0 ? ' v2-blocked' : ''}`}
        >
          Print on A4
        </button>
        <button
          type="button"
          onClick={saveDayThermal}
          aria-disabled={close.count === 0 || undefined}
          className={`rounded-lg border border-line px-3 py-2 text-xs text-muted hover:text-ink${close.count === 0 ? ' v2-blocked' : ''}`}
        >
          Save thermal summary
        </button>
        <button
          type="button"
          onClick={saveXReport}
          aria-disabled={close.count === 0 || undefined}
          className={`rounded-lg border border-line px-3 py-2 text-xs text-muted hover:text-ink${close.count === 0 ? ' v2-blocked' : ''}`}
          data-x-report
        >
          Save mid-day X report
        </button>
        <button
          type="button"
          onClick={() => {
            const dayInvoices = data.invoices.filter((i) => i.createdAt.slice(0, 10) === date);
            const dayRefunds = data.refunds.filter((r) => r.at.slice(0, 10) === date);
            const csv = journalCsv(dayInvoices, dayRefunds, coinOf, data.invoices);
            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `slip-journal-${date}.csv`;
            a.click();
            URL.revokeObjectURL(url);
          }}
          aria-disabled={close.count === 0 || undefined}
          className={`rounded-lg border border-line px-3 py-2 text-xs text-muted hover:text-ink${close.count === 0 ? ' v2-blocked' : ''}`}
          data-journal-csv
        >
          Journal CSV (double-entry)
        </button>
        {usbSerialSupported() && (
          <button
            type="button"
            onClick={() => void printDayThermal()}
            aria-disabled={close.count === 0 || undefined}
            className={`rounded-lg border border-line px-3 py-2 text-xs text-muted hover:text-ink${close.count === 0 ? ' v2-blocked' : ''}`}
          >
            Print day close on thermal
          </button>
        )}
        {thermalNote && (
          <p className="w-full text-xs text-muted" role="status" data-thermal-note>
            {thermalNote}
          </p>
        )}
        <div className="mt-2 flex w-full flex-wrap items-center gap-2" data-day-lock-row>
          {dayLocked ? (
            <>
              <span className="text-xs" data-day-locked>
                This day is locked.
              </span>
              {settings.pinHash && settings.pinSalt ? (
                <label className="text-[11px] text-muted" htmlFor="hs-unlock-pin">
                  Till PIN
                  <input
                    id="hs-unlock-pin"
                    type="password"
                    inputMode="numeric"
                    value={unlockPin}
                    onChange={(e) => setUnlockPin(e.target.value)}
                    className="ml-1 w-24 rounded border border-line bg-transparent px-1 py-0.5"
                    data-day-unlock-pin
                  />
                </label>
              ) : null}
              <button
                type="button"
                className="rounded-lg border border-line px-3 py-1.5 text-xs text-muted hover:text-ink"
                onClick={() => void unlockThisDay()}
                data-day-unlock
              >
                Unlock this day
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="rounded-lg border border-line px-3 py-1.5 text-xs text-muted hover:text-ink"
                onClick={lockThisDay}
                data-day-lock
              >
                Lock this day
              </button>
              <button
                type="button"
                className="rounded-lg border border-line px-3 py-1.5 text-xs text-muted hover:text-ink"
                data-day-lock-before
                onClick={() => {
                  const n = lockDaysBefore(appStore(), date, days);
                  setDayLocked(isDayLocked(appStore(), date));
                  logAudit(appStore(), 'day-lock', `Locked ${n} earlier day${n === 1 ? '' : 's'} before ${date}.`);
                  setAuditVersion((v) => v + 1);
                  setLockNote(
                    n > 0
                      ? `Locked ${n} earlier day${n === 1 ? '' : 's'} before ${date}.`
                      : `Every earlier day with sales was already locked.`,
                  );
                }}
              >
                Lock every earlier day
              </button>
              <span className="text-[11px] text-muted">
                A curtain, not a vault: it stops rushed edits to a counted day.
              </span>
            </>
          )}
          {lockNote && (
            <span className="w-full text-xs text-muted" role="status" data-day-lock-note>
              {lockNote}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={handOffDay}
          aria-disabled={close.count === 0 || undefined}
          className={`rounded-lg border border-line px-3 py-2 text-xs text-muted hover:text-ink${close.count === 0 ? ' v2-blocked' : ''}`}
        >
          Hand this day to another phone
        </button>
        <label className="flex items-center gap-1 rounded-lg border border-line px-3 py-2 text-xs text-muted">
          From
          <input
            type="date"
            value={rangeFrom}
            max={rangeTo}
            onChange={(e) => {
              setRangeFrom(e.target.value);
              setRangeNote('');
            }}
            className="bg-transparent text-ink"
            data-range-from
          />
        </label>
        <label className="flex items-center gap-1 rounded-lg border border-line px-3 py-2 text-xs text-muted">
          To
          <input
            type="date"
            value={rangeTo}
            min={rangeFrom}
            onChange={(e) => {
              setRangeTo(e.target.value);
              setRangeNote('');
            }}
            className="bg-transparent text-ink"
            data-range-to
          />
        </label>
        <button
          type="button"
          onClick={() => rangePreset('yesterday')}
          className="rounded-full border border-line px-2.5 py-1 text-[11px] text-muted hover:text-ink"
        >
          Yesterday
        </button>
        <button
          type="button"
          onClick={() => rangePreset('month')}
          className="rounded-full border border-line px-2.5 py-1 text-[11px] text-muted hover:text-ink"
        >
          This month
        </button>
        <button
          type="button"
          onClick={() => rangePreset('last')}
          className="rounded-full border border-line px-2.5 py-1 text-[11px] text-muted hover:text-ink"
        >
          Last month
        </button>
        <button
          type="button"
          onClick={() => rangePreset('year')}
          className="rounded-full border border-line px-2.5 py-1 text-[11px] text-muted hover:text-ink"
        >
          This year
        </button>
        <button
          type="button"
          onClick={downloadRangeCsv}
          className="rounded-lg border border-line px-3 py-2 text-xs text-muted hover:text-ink"
        >
          Download this range
        </button>
        <button
          type="button"
          onClick={downloadSummaryCsv}
          className="rounded-lg border border-line px-3 py-2 text-xs text-muted hover:text-ink"
        >
          Summary CSV
        </button>
        <button
          type="button"
          onClick={() => setShowSummary((v) => !v)}
          aria-expanded={showSummary}
          className="rounded-lg border border-line px-3 py-2 text-xs text-muted hover:text-ink"
        >
          {showSummary ? 'Hide range summary' : 'Range summary'}
        </button>
        <label
          className="inline-flex min-h-12 cursor-pointer items-center rounded-lg border border-line px-3 py-2 text-xs text-muted focus-within:ring-2 focus-within:ring-accent hover:text-ink"
          title="Pick one day file or several from the same day — they merge into these books"
        >
          Adopt a day file
          <input
            type="file"
            accept="application/json,.json"
            multiple
            className="sr-only"
            data-adopt-day
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = '';
              if (files.length === 0) return;
              void adoptDayFile(files);
            }}
          />
        </label>
      </fieldset>
      {handoffNote ? (
        <p className="mt-2 text-[11px] text-muted" role="status" data-handoff-note>
          {handoffNote}
        </p>
      ) : null}
      <details className="mt-3 text-[11px] text-muted" data-audit-log>
        <summary className="cursor-pointer">Recent changes on this device</summary>
        <button
          type="button"
          className="chip mt-1"
          data-audit-export
          onClick={() => {
            const rows = [
              ['when', 'kind', 'what'],
              ...readAudit(appStore()).map((entry) => [entry.at, entry.kind, entry.text]),
            ]
              .map((cells) => cells.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
              .join('\n');
            const url = URL.createObjectURL(new Blob([rows], { type: 'text/csv' }));
            const a = document.createElement('a');
            a.href = url;
            a.download = 'slip-activity.csv';
            a.click();
            URL.revokeObjectURL(url);
          }}
        >
          Download activity as CSV
        </button>
        {(() => {
          const entries = readAudit(appStore()).slice(0, 25);
          if (entries.length === 0) {
            return <p className="mt-1">Nothing recorded yet. Refunds, locked days and restores will appear here.</p>;
          }
          return (
            <ul className="mt-1 space-y-1" key={auditVersion}>
              {entries.map((entry, i) => (
                <li key={`${entry.at}-${i}`}>
                  <span className="font-mono">{entry.at.slice(0, 16).replace('T', ' ')}</span> · {entry.text}
                </li>
              ))}
            </ul>
          );
        })()}
        <p className="mt-1">
          A local memory aid, not tamper-proof evidence. The hash-chained shift log in Backups is the
          integrity record.
        </p>
      </details>
      {rangeNote ? (
        <p className="mt-1 text-[11px] text-muted" role="status" data-range-note>
          {rangeNote}
        </p>
      ) : null}
      {showSummary && !rangeReport ? (
        <p className="mt-1 text-[11px] text-bad" role="status">
          That range could not be read — check the dates, oldest first.
        </p>
      ) : null}
      {showSummary && rangeReport
        ? (() => {
            const r = rangeReport;
            return (
              <div className="mt-2 rounded-lg border border-line p-3 text-xs" data-range-summary>
                <p className="text-muted">
                  {r.from} to {r.to} · {r.count} sale{r.count === 1 ? '' : 's'} ·{' '}
                  {r.silentDays.length} quiet day{r.silentDays.length === 1 ? '' : 's'} (kept, not
                  missing) · coins never added together
                </p>
                <table className="mt-2 w-full text-left text-[11px]">
                  <thead className="text-muted">
                    <tr>
                      <th scope="col">Coin</th>
                      <th scope="col">Sales</th>
                      <th scope="col">Net</th>
                      <th scope="col">Refunded</th>
                      <th scope="col">Observed</th>
                      <th scope="col">Human-confirmed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.coins.map((coin) => {
                      const t = r.byCoin[coin];
                      return (
                        <tr key={coin}>
                          <td>{COIN_WORD[coin]}</td>
                          <td>{t.count}</td>
                          <td className="figure">{formatCoinAmount(t.netAtoms, coin)}</td>
                          <td className="figure">{formatCoinAmount(t.refundedAtoms, coin)}</td>
                          <td className="figure">{formatCoinAmount(t.observedAtoms, coin)}</td>
                          <td className="figure">{formatCoinAmount(t.manualAtoms, coin)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {r.days.length > 31 ? (
                  <table className="mt-3 w-full text-left text-[11px]" data-range-months>
                    <thead className="text-muted">
                      <tr>
                        <th scope="col">Month</th>
                        <th scope="col">Coin</th>
                        <th scope="col">Sales</th>
                        <th scope="col">Net</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rollUpMonths(r).flatMap((m) =>
                        m.coins.map((coin) => {
                          const t = m.byCoin[coin];
                          return (
                            <tr key={`${m.month}-${coin}`}>
                              <td>{m.month}</td>
                              <td>{COIN_WORD[coin]}</td>
                              <td>{t.count}</td>
                              <td className="figure">{formatCoinAmount(t.netAtoms, coin)}</td>
                            </tr>
                          );
                        }),
                      )}
                    </tbody>
                  </table>
                ) : null}
              </div>
            );
          })()
        : null}
      <Blocker show={close.count === 0}>
        Nothing sold on this day yet, so there is no sheet to close and no CSV to download.
      </Blocker>

      <p className={c6} data-backup-nudge>
        Last backup: {backupNudgeText(backupAt)} —{' '}
        <a className="underline" href="#backup">
          back up now
        </a>
      </p>

      {note && (
        <p
          className={`mt-2 text-[11px] ${note.kind === 'bad' ? 'text-bad' : note.kind === 'warn' ? 'text-warn' : 'text-muted'}`}
        >
          {note.text}
        </p>
      )}



      {close.count === 0 ? (
        <p className={c38}>
          Nothing sold on {date}. Every sale that completes lands here, and the day closes with a
          digest you can stamp.
        </p>
      ) : (
        <>
          <ul className="mt-3 space-y-1">
            {visibleRows.map((row) => (
              <li key={row.id} className="rounded-lg border border-line p-2" data-sale-row>
                <div className={c19}>
                  <span className="text-xs">
                    {row.at.slice(11, 16)} · {row.walletLabel}
                    {row.note ? ` · ${row.note}` : ''}
                  </span>
                  <span className="figure text-xs">{formatCoinAmount(row.netAtoms, row.coin)}</span>
                </div>
                <p className="mt-0.5 text-[11px] text-muted">
                  <span className="chip mr-1">{row.rail}</span>
                  {sequence.ordinalOf(row.id) !== null
                    ? `sale ${sequence.ordinalOf(row.id)} of ${sequence.total} · `
                    : ''}
                  {row.manual ? 'manual confirmation · ' : ''}
                  {row.refundedAtoms > 0n
                    ? `refunded ${formatCoinAmount(row.refundedAtoms, row.coin)} · `
                    : ''}
                  {row.overpaidAtoms > 0n
                    ? ` · over by ${formatCoinAmount(row.overpaidAtoms, row.coin)}`
                    : ''}
                  {row.receiptNumber ?? row.id}
                  {row.price && ` · Asked: ${priceText(row.price, row.coin)}`}
                  {(() => {
                    const short = data.invoices.find((i) => i.id === row.id)?.stockShort;
                    return short && short.length > 0 ? (
                      <>
                        {' '}
                        <span className="chip v2-badge-bad" data-stock-short>
                          below stock: {short.join(', ')}
                        </span>
                      </>
                    ) : null;
                  })()}
                </p>
                {row.refundedAtoms < row.atoms && (
                  <button
                    type="button"
                    onClick={() => startRefund(row)}
                    className="mt-1 mr-2 rounded border border-line px-2 text-xs text-muted hover:text-ink"
                  >
                    refund
                  </button>
                )}
                <button
                  type="button"
                  data-reprint-slip
                  onClick={() => {
                    const bytes = escposReceipt(row, settings, {
                      columns: settings.escposColumns,
                      asciiOnly: settings.escposAsciiOnly,
                      cut: settings.escposCut,
                      copies: 1,
                      reprint: true,
                      tipLine: true,
                    });
                    const url = URL.createObjectURL(
                      new Blob([bytes as unknown as BlobPart], { type: 'application/octet-stream' }),
                    );
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `slip-reprint-${row.receiptNumber ?? row.id}.bin`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="mt-1 rounded border border-line px-2 text-xs text-muted hover:text-ink"
                >
                  reprint
                </button>
              </li>
            ))}
          </ul>
          <Sheet
            open={refunding !== null}
            onClose={() => setRefunding(null)}
            title="Record a refund"
          >
            <label className="block" htmlFor="rf-atoms">
              <span className="eyebrow">Amount to refund</span>
              <input
                id="rf-atoms"
                value={atoms}
                onChange={(e) => setAtoms(e.target.value)}
                inputMode="numeric"
                className={c36}
              />
            </label>
            {refunding && invoiceFor(refunding).lines.length > 0 && (
              <fieldset className="mt-2 rounded-lg border border-line p-2" data-refund-lines>
                <legend className="px-1 text-xs text-muted">Refund by item (pick what came back)</legend>
                {invoiceFor(refunding).lines.map((line, index) => {
                  const checked = refundLines.includes(index);
                  return (
                    <label key={index} className="flex items-center gap-2 py-0.5 text-xs">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const next = e.target.checked
                            ? [...refundLines, index]
                            : refundLines.filter((i) => i !== index);
                          setRefundLines(next);
                          if (next.length > 0) {
                            const invoice = invoiceFor(refunding);
                            const remaining =
                              invoice.amountAtoms - refundedSoFar(data.refunds, invoice.id);
                            const suggested = suggestedLineRefundAtoms(invoice, data.refunds, next);
                            const clamped = suggested > remaining ? remaining : suggested;
                            setAtoms(clamped.toString());
                          }
                        }}
                      />
                      <span className="flex-1">
                        {line.quantity} × {line.name}
                        {line.options && line.options.length > 0 ? ` (${line.options.join(', ')})` : ''}
                      </span>
                    </label>
                  );
                })}
              </fieldset>
            )}
            <div className={c26}>
              <label className="block" htmlFor="rf-method">
                <span className="eyebrow">How it went back</span>
                <select
                  id="rf-method"
                  value={method}
                  onChange={(e) => setMethod(e.target.value as RefundMethod)}
                  className={c3}
                >
                  {(Object.keys(METHOD_LABEL) as RefundMethod[]).map((m) => (
                    <option key={m} value={m}>
                      {METHOD_LABEL[m]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block" htmlFor="rf-ref">
                <span className="eyebrow">Reference (txid, name)</span>
                <input
                  id="rf-ref"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  className={c1}
                />
              </label>
            </div>
            <label className="mt-2 block" htmlFor="rf-reason">
              <span className="eyebrow">Reason</span>
              <input
                id="rf-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="wrong order"
                className={c3}
              />
            </label>
            <div className="mt-1 flex flex-wrap gap-1.5" data-refund-reasons>
              {['Wrong order', 'Damaged', 'Goodwill', 'Changed mind'].map((chip) => (
                <button
                  key={chip}
                  type="button"
                  className="chip"
                  onClick={() => setReason(chip)}
                >
                  {chip}
                </button>
              ))}
            </div>
            {(() => {
              // The other half of a refund: not the record, the ask. slip has no keys and no customer
              // address, so it can only hand the merchant a link for their own wallet.
              const sale = refunding;
              if (!sale) return null;
              try {
                const request = refundRequest(
                  sale,
                  { businessName: settings.businessName || 'this shop' },
                  refundAddr.trim() ? { address: refundAddr.trim() } : undefined,
                );
                // Never offer a full-balance link for a partial, invalid or non-chain return.
                if (method !== 'onchain-sent') return null;
                if (atoms.trim() !== request.atoms.toString() || !checkRefund(invoiceFor(sale), data.refunds, request.atoms).ok) {
                  return <p className="mt-2 text-sm text-warn" role="status">No wallet link for this amount. For a partial refund, enter the agreed amount in your wallet and check it before sending.</p>;
                }
                return (
                  <div className="mt-2 rounded-lg border border-line p-2" data-refund-request>
                    <p className="text-sm">
                      Ask for {request.amountText} back — memo “{request.memo}”.
                    </p>
                    <label className="mt-1 block text-[11px] text-muted">
                      Customer’s address (optional — slip does not know it)
                      <input
                        value={refundAddr}
                        onChange={(e) => setRefundAddr(e.target.value)}
                        placeholder="bc1… or rltc…"
                        className={c1}
                        data-refund-addr
                      />
                    </label>
                    {request.uri ? (
                      <div className="mt-1 flex items-center gap-2">
                        <code className="truncate text-[11px]" data-refund-uri>
                          {request.uri}
                        </code>
                        <button
                          type="button"
                          className="shrink-0 text-xs underline"
                          onClick={() => void navigator.clipboard?.writeText(request.uri ?? '')}
                        >
                          copy link
                        </button>
                      </div>
                    ) : null}
                    {request.uriNote ? <p className="text-[11px] text-muted">{request.uriNote}</p> : null}
                    <p className="text-[11px] text-muted">{request.instruction}</p>
                  </div>
                );
              } catch (e) {
                return (
                  <p className="mt-2 text-[11px] text-warn" data-refund-refused>
                    {e instanceof Error ? e.message : 'no refund can be asked for'}
                  </p>
                );
              }
            })()}
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={saveRefund} className="btn btn-primary">
                record refund
              </button>
              <button
                type="button"
                onClick={() => setRefunding(null)}
                className="btn btn-secondary"
              >
                cancel
              </button>
            </div>
            <p className="mt-2 text-sm text-warn">
              slip cannot send money anywhere. This records a refund you made yourself.
            </p>
          </Sheet>
        </>
      )}

      {cancelledRows.length > 0 && (
        <div className="mt-3" data-cancelled-list>
          <p className="eyebrow">Cancelled on this day</p>
          <ul className="mt-1 space-y-1">
            {cancelledRows.map((inv) => (
              <li
                key={inv.id}
                className="rounded-lg border border-dashed border-line p-2 opacity-80"
                data-sale-row
                data-cancelled={inv.id}
              >
                <div className={c19}>
                  <span className="text-xs">
                    {inv.createdAt.slice(11, 16)} · {inv.walletLabel}
                    {inv.note ? ` · ${inv.note}` : ''}
                  </span>
                  <span className="figure text-xs line-through opacity-60">
                    {formatCoinAmount(inv.amountAtoms, coinOf(inv.walletId))}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-muted">
                  <span className="chip mr-1">cancelled</span>
                  {inv.receiptNumber ?? inv.id}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}

      <ScanField
        label="Scan a receipt"
        onScan={(text) => {
          setNote({
            kind: 'ok',
            text: `scanned: ${text.slice(0, 60)}${text.length > 60 ? '…' : ''}`,
          });
          let reference = text.split('|')[1];
          try {
            reference = readReceipt(new URL(text).hash)?.reference ?? reference;
          } catch {
            /* legacy paper proof */
          }
          const row = close.rows.find((r) => r.id === reference || r.receiptNumber === reference);
          if (row) startRefund(row);
          else
            setNote({
              kind: 'warn',
              text: 'that receipt is not on this day — pick its date above',
            });
        }}
      />
    </section>
  );
}
