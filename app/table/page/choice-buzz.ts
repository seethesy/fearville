// When a player's phone buzzes about a night choice they have not made: at
// once when it opens while its card is off their screen, and every ten seconds
// until the card shows, the choice is sent or its time ends. Only the player's
// own phone, and never a sound, so nothing tells the room who acts.
import type { Haptic } from '../../../lib/native/bridge.ts';

export const BUZZ_EVERY_MS = 10_000;
/** Leaving the card buzzes at once, unless the last buzz was this recent. */
const AGAIN_MS = 2_000;

/** What the last look found, and when this choice last buzzed. */
export type ChoiceWatch = { choice: string; seen: boolean; buzzed: number };

export type ChoiceLook = {
  /** The open choice nothing has been sent for (`useTonight().waitingFor`). */
  choice: string | null;
  /** Its card is on the player's screen. */
  seen: boolean;
  /** It opened while the player was here, not before the page loaded. */
  opened: boolean;
  /** Milliseconds on any steady clock. */
  at: number;
};

/**
 * One look at the waiting choice: what to remember, and the buzz it asks for.
 * A choice that opens on the card in front of the player gives the single
 * light tap every private arrival gives.
 */
export function watchChoice(
  before: ChoiceWatch | null,
  { choice, seen, opened, at }: ChoiceLook,
): { watch: ChoiceWatch | null; buzz: Haptic | null } {
  if (choice === null) return { watch: null, buzz: null };
  const known = before?.choice === choice ? before : null;
  const since = known ? at - known.buzzed : Infinity;
  const tap = seen && !known && opened;
  const wait = known && !known.seen ? BUZZ_EVERY_MS : AGAIN_MS;
  const waiting = !seen && since >= wait;
  return {
    watch: {
      choice,
      seen,
      buzzed: tap || waiting ? at : (known?.buzzed ?? -Infinity),
    },
    buzz: tap ? 'tap' : waiting ? 'waiting' : null,
  };
}

/** The Tonight card, marked in night.tsx. */
export const TONIGHT_CARD = '[data-slot="tonight-card"]';
/** The choice's own question over it (components/night-choice/once-question.tsx):
 * the player is answering, so the choice is not waiting out of sight. */
export const CHOICE_QUESTION = '.choice-question';
const STEP = 24;
/** This much of the card's height in view is enough to notice it. */
const ENOUGH = 120;

/**
 * Whether the player can see the card now: enough of it lies in the window
 * and nothing covers it there. It asks the page what is on top at points down
 * the card, so any tab, dialog, sheet, puzzle or other overlay counts without
 * being named here.
 */
export function onScreen(card: Element | null) {
  if (!card || document.hidden) return false;
  const box = card.getBoundingClientRect();
  const top = Math.max(0, box.top);
  const bottom = Math.min(window.innerHeight, box.bottom);
  const across = [0.25, 0.5, 0.75].map((part) => box.left + box.width * part);
  const enough = Math.min(ENOUGH, box.height / 2);
  let shown = 0;
  for (let y = top + STEP / 2; y < bottom; y += STEP) {
    if (across.some((x) => card.contains(document.elementFromPoint(x, y))))
      shown += STEP;
    if (shown >= enough) return true;
  }
  return false;
}
