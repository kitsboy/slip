import { useState } from 'react';
import { verifyPin } from '../core/lock';

/**
 * A small modal that asks for the manager PIN before a protected action.
 * Only rendered when a manager PIN is set and the action needs approval.
 */
export default function ManagerGate({
  open,
  salt,
  hash,
  title,
  onOk,
  onCancel,
}: {
  open: boolean;
  salt: string | null;
  hash: string | null;
  title: string;
  onOk: () => void;
  onCancel: () => void;
}) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  async function check() {
    if (!salt || !hash) {
      onOk();
      return;
    }
    setBusy(true);
    const ok = await verifyPin(pin, salt, hash);
    setBusy(false);
    if (!ok) {
      setError('That is not the manager PIN.');
      setPin('');
      return;
    }
    setPin('');
    setError(null);
    onOk();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
    >
      <div className="w-full max-w-sm rounded-2xl border border-line bg-card p-4 shadow-2xl">
        <p className="eyebrow">Manager approval</p>
        <h3 className="mt-1 font-serif text-lg">{title}</h3>
        <label className="mt-3 block text-xs text-muted" htmlFor="manager-gate-pin">
          Manager PIN
          <input
            id="manager-gate-pin"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            value={pin}
            onChange={(e) => {
              setPin(e.target.value.replace(/[^\d]/g, '').slice(0, 8));
              setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void check();
              if (e.key === 'Escape') onCancel();
            }}
            className="mt-1 w-full rounded-lg border border-line bg-bg p-2 font-mono text-sm outline-none focus:border-accent"
          />
        </label>
        {error && (
          <p className="mt-2 text-xs text-bad" role="alert">
            {error}
          </p>
        )}
        <div className="mt-3 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setPin('');
              setError(null);
              onCancel();
            }}
            className="btn btn-secondary text-xs"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void check()}
            aria-disabled={busy || pin.length < 4 || undefined}
            className="rounded-lg border border-accent px-3 py-2 text-xs font-semibold text-accent"
          >
            {busy ? 'Checking…' : 'Approve'}
          </button>
        </div>
      </div>
    </div>
  );
}
