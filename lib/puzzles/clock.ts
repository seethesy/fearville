/**
 * A puzzle's clock, kept by the server alone. `active` is the time played so
 * far; `since` is when the server last heard from the page while the clock
 * ran, and null while it is stopped.
 */
export type Clock = { active: number; since: number | null };

/** How often a page in play says it is still there. */
export const HEARTBEAT_MS = 20_000;
/**
 * The most time that counts between the last word from a page and the puzzle
 * being opened again: a page that vanished without a word was gone soon after
 * its last one.
 */
export const SILENCE_MS = 30_000;

/**
 * The page that is playing got in touch: the time since counts, less what it
 * says it was `idle`, which is how a pause that could not be sent reaches the
 * server late.
 */
export const heard = (clock: Clock, now: number, idle = 0): Clock =>
  clock.since === null
    ? clock
    : {
        active: clock.active + Math.max(0, now - clock.since - idle),
        since: now,
      };
/**
 * Starts a clock that stands still, or goes on with one that runs. One that
 * was started without a connection counts from the `last` word before it,
 * less what the page was `idle`.
 */
export const started = (
  clock: Clock,
  now: number,
  last = now,
  idle?: number,
): Clock =>
  heard(
    { ...clock, since: clock.since ?? (idle === undefined ? now : last) },
    now,
    idle,
  );
export const stopped = (clock: Clock): Clock => ({ ...clock, since: null });
/** The puzzle was opened again, here or elsewhere: its clock stands still. */
export const reopened = (clock: Clock, now: number): Clock =>
  clock.since === null
    ? clock
    : {
        active:
          clock.active + Math.min(Math.max(0, now - clock.since), SILENCE_MS),
        since: null,
      };

/** "2:14", or "1:02:14" from an hour on. */
export function clockText(ms: number) {
  const all = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  const hours = Math.floor(all / 3600);
  const minutes = Math.floor(all / 60) % 60;
  return hours
    ? `${hours}:${two(minutes)}:${two(all % 60)}`
    : `${minutes}:${two(all % 60)}`;
}
