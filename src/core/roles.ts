/**
 * Owner and cashier — a counter-side role switch, not an account system.
 *
 * In cashier mode Settings and day closing are closed; selling and refunds still work.
 * Leaving cashier mode needs the owner PIN when one is set. It is a session flag in this
 * tab: closing the tab forgets it, and anyone with developer tools could flip it. Like the
 * till lock, it stops a busy hand, not a determined one.
 */

const KEY = 'slip.cashier-mode.v1';

type Session = { getItem(key: string): string | null; setItem(key: string, value: string): void };

function session(): Session | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

export function isCashierMode(): boolean {
  try {
    return session()?.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function setCashierMode(on: boolean): void {
  const s = session();
  if (!s) return;
  if (on) s.setItem(KEY, '1');
  else s.setItem(KEY, '0');
}
