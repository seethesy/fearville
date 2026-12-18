// Timers are stored in whole seconds and shown as min:sec.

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

/** The shortest and longest timer the table accepts, in seconds. */
export const TIMER_MIN = 5;
export const TIMER_MAX = 3600;
/** Each minus or plus press in the Storyteller's Timers changes this much. */
export const TIMER_STEP = 15;

/**
 * A timer one press shorter (`-1`) or longer (`1`), in 15-second steps and
 * never outside the limits the table accepts.
 */
export function stepTimer(seconds: number, direction: -1 | 1): number {
  return Math.min(
    TIMER_MAX,
    Math.max(TIMER_MIN, Math.round(seconds) + direction * TIMER_STEP),
  );
}
