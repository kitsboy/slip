/**
 * What goes into a backup file, in one place.
 *
 * This existed only inside `Backup.tsx` and it forgot `slip.settings.v1` — while the page above it
 * promised "your wallets, settings and staff log, in one file". A merchant who restored on a new
 * phone got their counters and books back and silently lost their currency, tax rate and text size.
 * Nothing could catch it: the crypto layer round-tripped whatever it was handed, and the UI was the
 * only place the list was written. So the list lives here, it is pure, and a test can read it.
 */
import { createRepository, type CounterAccount } from './accounts';
import type { KeyValueStore } from './storage';
import { LEDGER_KEY } from './ledger';
import { loadSettings, SETTINGS_KEY, type ShopSettings } from './settings';
import type { ShiftLog } from './shifts';

export interface BackupState {
  accounts: CounterAccount[];
  activeAccountId: string | null;
  /** The till PIN hash. Without it a restore leaves the device unprotected and looks fine. */
  pinHash: string | null;
  shifts: ShiftLog;
  /**
   * The books. Without these a restored device has wallets but no history — and the history
   * is what a merchant is actually trying not to lose.
   */
  ledger?: unknown;
  /**
   * Shop settings: currency, tax rate, receipt wording, text size, sound. Absent in files written
   * before settings were included, which a restore must report rather than paper over.
   */
  settings?: ShopSettings;
  /** Unsaved raw records sealed inside the encrypted file for recovery. */
  recoveryWrites?: Record<string, string | null>;
  recoverySale?: unknown;
  app: 'slip';
  savedAt: string;
}

export interface BackupExtras {
  shifts: ShiftLog;
  recoverySale: unknown | null;
  recoveryWrites: Record<string, string | null>;
  /** Injected so a test can pin the timestamp. */
  savedAt?: string;
}

export function assembleBackupState(view: KeyValueStore, extras: BackupExtras): BackupState {
  const repo = createRepository(view);
  const env = repo.load();
  const rawLedger = view.getItem(LEDGER_KEY);
  const hasSettings = view.getItem(SETTINGS_KEY) !== null;

  return {
    accounts: env.accounts,
    activeAccountId: env.activeAccountId,
    pinHash: env.pinHash,
    shifts: extras.shifts,
    // Stored in the same wire shape the app already writes: strings for every amount,
    // so an 8-decimal sat total cannot lose precision on the way into the file.
    ...(rawLedger ? { ledger: JSON.parse(rawLedger) } : {}),
    // Sanitised on the way in — a hand-edited store must not smuggle junk into every restore.
    ...(hasSettings ? { settings: loadSettings(view).settings } : {}),
    app: 'slip' as const,
    savedAt: extras.savedAt ?? new Date().toISOString(),
    ...(extras.recoverySale !== null ? { recoverySale: extras.recoverySale } : {}),
    ...(Object.keys(extras.recoveryWrites).length ? { recoveryWrites: extras.recoveryWrites } : {}),
  };
}
