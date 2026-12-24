/** Small counter prompts: closing-time nudge and private daily target progress. */

export function localHhMm(now: Date): string {
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

/** True when a closing time is set, the day is past it, and today's books are still open. */
export function closingNudge(closingTime: string, now: Date, closedToday: boolean): boolean {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(closingTime)) return false;
  if (closedToday) return false;
  return localHhMm(now) >= closingTime;
}

export interface TargetProgress {
  readonly targetAtoms: bigint;
  readonly todayAtoms: bigint;
  /** 0–100, clamped for the bar; the raw figure can be read from todayAtoms/targetAtoms. */
  readonly percent: number;
  readonly remainingAtoms: bigint;
  readonly met: boolean;
}

export function dailyTargetProgress(
  todayAtoms: bigint,
  dailyTargetSats: number,
): TargetProgress | null {
  if (!Number.isFinite(dailyTargetSats) || dailyTargetSats <= 0) return null;
  const targetAtoms = BigInt(Math.round(dailyTargetSats));
  const remainingAtoms = targetAtoms > todayAtoms ? targetAtoms - todayAtoms : 0n;
  const raw = targetAtoms > 0n ? Number((todayAtoms * 100n) / targetAtoms) : 0;
  return {
    targetAtoms,
    todayAtoms,
    percent: Math.max(0, Math.min(100, raw)),
    remainingAtoms,
    met: todayAtoms >= targetAtoms,
  };
}
