/**
 * The last seven encrypted backups kept on this device.
 *
 * The same ciphertext that downloads is stored here, never the passphrase. The ring is a
 * convenience for "I made backups but lost the files"; it does not replace keeping a copy
 * somewhere else, and a wiped phone still loses both.
 */

export interface BackupRingEntry {
  readonly at: string;
  readonly filename: string;
  readonly bytes: number;
  readonly text: string;
}

const KEY = 'slip.backups.ring.v1';
const CAP = 7;

type Store = { getItem(key: string): string | null; setItem(key: string, value: string): void };

export function readBackupRing(store: Store): BackupRingEntry[] {
  try {
    const raw = store.getItem(KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (e): e is BackupRingEntry =>
          Boolean(e) &&
          typeof (e as BackupRingEntry).at === 'string' &&
          typeof (e as BackupRingEntry).text === 'string',
      )
      .slice(0, CAP);
  } catch {
    return [];
  }
}

/** Keep the newest encrypted envelope (7 max). Returns how many older ones were dropped. */
export function rememberBackup(store: Store, text: string): { kept: number; dropped: number } {
  const at = new Date().toISOString();
  const filename = `slip-backup-${at.slice(0, 10)}.slip`;
  const existing = readBackupRing(store).filter((e) => e.text !== text);
  const next: BackupRingEntry[] = [{ at, filename, bytes: text.length, text }, ...existing].slice(0, CAP);
  store.setItem(KEY, JSON.stringify(next));
  return { kept: next.length, dropped: Math.max(0, existing.length + 1 - CAP) };
}
