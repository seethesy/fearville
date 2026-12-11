// Timers are stored in whole seconds and shown as min:sec (FEAR-71).

/** Seconds as min:sec, for example 180 → "3:00" and 45 → "0:45". */
export function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.ceil(Number(seconds) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Reads a timer typed as min:sec ("2:30") or plain seconds ("150", 150).
 * Returns NaN for anything else, so callers keep their own limit message.
 */
export function parseTimer(value: unknown): number {
  if (typeof value === 'number') return Number.isInteger(value) ? value : NaN;
  if (typeof value !== 'string') return NaN;
  const text = value.trim();
  if (/^\d{1,5}$/.test(text)) return Number(text);
  const m = /^(\d{1,3}):([0-5]\d)$/.exec(text);
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
}
