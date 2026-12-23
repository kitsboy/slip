/**
 * A plain-words activity record — who changed what, newest first.
 *
 * Append-only, local, capped. It is a memory aid for the owner ("did I already refund that?"),
 * not tamper-proof evidence; anyone with the browser's tools can edit it. The hash-chained
 * shift log stays the integrity record.
 */

export interface AuditEntry {
  readonly at: string;
  readonly kind: string;
  readonly text: string;
}

const KEY = 'slip.audit.v1';
const CAP = 200;

type Store = { getItem(key: string): string | null; setItem(key: string, value: string): void };

export function readAudit(store: Store): AuditEntry[] {
  try {
    const raw = store.getItem(KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (e): e is AuditEntry =>
          Boolean(e) &&
          typeof (e as AuditEntry).at === 'string' &&
          typeof (e as AuditEntry).kind === 'string' &&
          typeof (e as AuditEntry).text === 'string',
      )
      .slice(0, CAP);
  } catch {
    return [];
  }
}

export function logAudit(store: Store, kind: string, text: string): void {
  try {
    const next: AuditEntry[] = [
      { at: new Date().toISOString(), kind, text: text.slice(0, 240) },
      ...readAudit(store),
    ].slice(0, CAP);
    store.setItem(KEY, JSON.stringify(next));
  } catch {
    /* a full browser must not stop a sale or a refund because a note could not be written */
  }
}
