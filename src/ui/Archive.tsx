/**
 * Old-day archive: pack days before a cutoff into one encrypted file, then optionally trim them
 * from the live books. Restoring merges an archive back without touching today's records.
 *
 * The trim button only unlocks after the archive file has been saved in this sitting, because
 * slip has no server copy — the file on your disk is the only copy.
 */
import { useMemo, useState } from 'react';
import { store as appStore } from '../core/storage';
import { createLedger } from '../core/ledger';
import { createBackup, restoreBackup, passphraseStrength } from '../core/backup';
import { buildArchive, trimLedger, restoreArchive, type ArchiveSummary } from '../core/archive';
import { loadSettings } from '../core/settings';
import { logAudit } from '../core/audit';

function daysAgoIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

export default function Archive() {
  const ledger = useMemo(() => createLedger(appStore()), []);
  const { settings } = loadSettings(appStore());
  const [cutoff, setCutoff] = useState(() => daysAgoIso(30));
  const [passphrase, setPassphrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ kind: 'ok' | 'warn' | 'bad'; text: string } | null>(null);
  const [version, setVersion] = useState(0);
  const [savedFor, setSavedFor] = useState<string | null>(null);
  const [preview, setPreview] = useState<ArchiveSummary | null>(null);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);

  const data = ledger.load();
  const oldInvoices = data.invoices.filter((i) => i.createdAt.slice(0, 10) < cutoff);
  const oldIds = new Set(oldInvoices.map((i) => i.id));
  const oldRefunds = data.refunds.filter((r) => oldIds.has(r.invoiceId));
  const oldClosures = (data.closures ?? []).filter((c) => c.date < cutoff);

  async function makeArchive() {
    if (busy) return;
    const verdict = passphraseStrength(passphrase);
    if (!verdict.ok) {
      setNote({ kind: 'warn', text: verdict.reason ?? 'choose a passphrase first' });
      return;
    }
    setBusy(true);
    try {
      const result = buildArchive(ledger.load(), cutoff);
      if (result.summary.invoices === 0) {
        setNote({ kind: 'warn', text: `No complete records older than ${cutoff} to archive.` });
        setBusy(false);
        return;
      }
      const text = await createBackup(result.state, passphrase);
      const blob = new Blob([text], { type: 'application/json' });
      const filename = `slip-archive-${cutoff}.sliparchive`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      setPreview(result.summary);
      setSavedFor(cutoff);
      setVersion((v) => v + 1);
      logAudit(
        appStore(),
        'archive',
        `Saved an archive of ${result.summary.invoices} record(s) older than ${cutoff}.`,
      );
      setNote({
        kind: 'ok',
        text: `Archive file ${filename} saved (${(text.length / 1024).toFixed(1)} KB, encrypted). Keep it safe — it still needs the passphrase. You can trim these days from this device now.`,
      });
    } catch (e) {
      setNote({ kind: 'bad', text: e instanceof Error ? e.message : 'Could not make the archive.' });
    } finally {
      setBusy(false);
    }
  }

  async function trimNow() {
    if (savedFor !== cutoff) {
      setNote({ kind: 'warn', text: 'Save the archive file for this cutoff date first.' });
      return;
    }
    if (oldInvoices.length === 0) {
      setNote({ kind: 'warn', text: 'Nothing older than that cutoff is left on this device.' });
      return;
    }
    await ledger.transaction((draft) => {
      draft.save(trimLedger(draft.load(), cutoff));
    });
    setVersion((v) => v + 1);
    logAudit(
      appStore(),
      'archive',
      `Trimmed ${oldInvoices.length} record(s) older than ${cutoff} from the live books.`,
    );
    setNote({
      kind: 'ok',
      text: `Trimmed ${oldInvoices.length} record(s). The encrypted archive file is the only copy — restoring it merges them back.`,
    });
  }

  async function restoreFromFile() {
    if (!restoreFile) {
      setNote({ kind: 'warn', text: 'Choose a .sliparchive file first.' });
      return;
    }
    const verdict = passphraseStrength(passphrase);
    if (!verdict.ok) {
      setNote({ kind: 'warn', text: verdict.reason ?? 'enter the archive passphrase first' });
      return;
    }
    setBusy(true);
    try {
      const opened = await restoreBackup(await restoreFile.text(), passphrase);
      if (!opened.ok) {
        setNote({ kind: 'bad', text: opened.error });
        return;
      }
      const result = restoreArchive(ledger.load(), opened.state);
      await ledger.transaction((draft) => {
        draft.save(result.ledger);
      });
      setVersion((v) => v + 1);
      logAudit(
        appStore(),
        'archive',
        `Restored an archive: added ${result.addedInvoices} record(s) and ${result.addedRefunds} refund(s).`,
      );
      setNote({
        kind: 'ok',
        text: `Restored: added ${result.addedInvoices} record(s) and ${result.addedRefunds} refund(s). Existing records were left alone.`,
      });
      setRestoreFile(null);
    } catch (e) {
      setNote({ kind: 'bad', text: e instanceof Error ? e.message : 'Could not restore that archive.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-6 panel" data-panel="archive">
      <h2 className="font-serif text-xl">Old days on this device</h2>
      <p className="mt-1 text-sm text-secondary">
        Over time the books on this device grow. Pack days older than a date you choose into one
        encrypted <code>.sliparchive</code> file, then trim them from this device. Restoring merges
        an archive back in — it never deletes or replaces anything already here.
      </p>
      <p className="mt-2 text-xs text-muted">
        Nothing is deleted until the archive file is saved first. Keep the passphrase with the file;
        without it, the archive cannot be opened. No server copy exists.
      </p>

      <label className="mt-3 block text-xs text-muted">
        Keep days from (archive anything before this date)
        <input
          type="date"
          value={cutoff}
          onChange={(e) => setCutoff(e.target.value)}
          className="mt-1 block w-44 rounded-lg border border-line bg-bg p-2 text-sm"
          data-archive-cutoff
        />
      </label>
      <p className="mt-2 text-xs" data-archive-count>
        {version >= 0 && (
          <>
            {oldInvoices.length} record(s) older than {cutoff || 'that date'} · {oldRefunds.length}{' '}
            refund(s) · {oldClosures.length} closed day(s)
            {preview && (
              <>
                {' '}
                · last saved archive: {preview.invoices} record(s), {preview.refunds} refund(s)
              </>
            )}
          </>
        )}
      </p>

      <label className="mt-3 block text-xs text-muted">
        Archive passphrase
        <input
          type="password"
          value={passphrase}
          onChange={(e) => setPassphrase(e.target.value)}
          autoComplete="new-password"
          placeholder="same strength rule as a backup"
          className="mt-1 block w-64 rounded-lg border border-line bg-bg p-2 text-sm"
        />
      </label>
      {passphrase && passphraseStrength(passphrase) && (
        <p
          className={`mt-1 text-[11px]${
            passphraseStrength(passphrase).ok ? ' text-good' : ' text-warn'
          }`}
        >
          {passphraseStrength(passphrase).ok
            ? 'passphrase is usable'
            : passphraseStrength(passphrase).reason}
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          className="btn btn-primary text-xs"
          data-archive-make
          disabled={busy}
          onClick={() => void makeArchive()}
        >
          {busy ? 'Working…' : 'Save archive file'}
        </button>
        <button
          type="button"
          className="btn btn-secondary text-xs"
          data-archive-trim
          disabled={busy || savedFor !== cutoff}
          onClick={() => void trimNow()}
        >
          Trim archived days from this device
        </button>
      </div>
      {savedFor !== cutoff && (
        <p className="mt-1 text-[11px] text-muted">
          Trim unlocks after you save an archive file for {cutoff || 'this cutoff date'}.
        </p>
      )}

      <div className="mt-4 border-t border-line pt-3">
        <h3 className="text-sm font-semibold">Restore an archive</h3>
        <p className="mt-1 text-xs text-muted">
          Choose a <code>.sliparchive</code> file and enter the passphrase used when it was saved.
          Records already on this device are kept; only missing ones are added.
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            type="file"
            accept=".sliparchive,.slip,.json,application/json"
            data-archive-restore-file
            onChange={(e) => setRestoreFile(e.target.files?.[0] ?? null)}
            className="text-xs"
          />
          <button
            type="button"
            className="btn btn-secondary text-xs"
            data-archive-restore
            disabled={busy || !restoreFile}
            onClick={() => void restoreFromFile()}
          >
            Restore archive
          </button>
        </div>
      </div>

      {note && (
        <p
          className={`mt-3 text-sm ${
            note.kind === 'ok' ? 'text-good' : note.kind === 'warn' ? 'text-warn' : 'text-bad'
          }`}
          role="status"
          data-archive-note
        >
          {note.text}
        </p>
      )}
      <p className="mt-2 text-[11px] text-muted">
        Shop currency: {settings.currency}. Amounts in archives stay as they were recorded.
      </p>
    </section>
  );
}
