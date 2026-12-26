// The steps of a player's character card (components/role-reveal-card.tsx).
//
// Opened from the small card in the top bar it comes with its back up, rises
// over the dimmed page, then turns to its face; Hide turns it back and closes
// it. A card that was dealt lies there back up until the player taps it, and
// never turns by itself. Every role takes the same
// steps at the same times, so nothing about the timing tells a watcher
// anything. With less motion the card opens face up and closes at once.
import { MOTION } from './motion.ts';

export type RevealPhase =
  | 'closed'
  | 'dealt'
  | 'rising'
  | 'turning'
  | 'face'
  | 'hiding';

/** The phase a card opens in. */
export function revealOpenPhase(reduced: boolean): RevealPhase {
  return reduced ? 'face' : 'rising';
}

/** The phase a tap on a dealt card leads to. */
export function revealTurnPhase(reduced: boolean): RevealPhase {
  return reduced ? 'face' : 'turning';
}

/** The step that follows a phase by itself, and how long until it does. */
export function revealNext(
  phase: RevealPhase,
): { phase: RevealPhase; after: number } | null {
  if (phase === 'rising') return { phase: 'turning', after: MOTION.revealRise };
  if (phase === 'turning') return { phase: 'face', after: MOTION.revealTurn };
  if (phase === 'hiding') return { phase: 'closed', after: MOTION.revealTurn };
  return null;
}

/**
 * Where Hide (or Escape) leads: a card showing its face turns back first;
 * otherwise, or with less motion, it closes at once.
 */
export function revealHidePhase(
  phase: RevealPhase,
  reduced: boolean,
): RevealPhase {
  if (phase === 'hiding') return 'hiding';
  return phase === 'face' && !reduced ? 'hiding' : 'closed';
}

/** The face's role content exists only once the card starts to turn. */
export function revealFaceShown(phase: RevealPhase) {
  return phase === 'turning' || phase === 'face' || phase === 'hiding';
}
