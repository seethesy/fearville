// Whether what was said to everyone may change anything at all. It may not:
// until every gate of the report passes, the AI Storyteller plays by its
// mechanics alone and evidence is weighed offline only.
import { listens } from '../online/listening.ts';
import type { DirectorState } from '../storyteller/director.ts';
import { POLICY_VERSION } from '../storyteller/score.ts';
import type { Game } from '../types.ts';

/**
 * Closed. docs/storyteller-public-influence.md lists what has to be shown
 * first and what was measured; its test fails when this opens before then.
 * A table's own switch and agreement are asked for as well, never instead.
 */
export const INFLUENCE_RELEASED: boolean = false;

/**
 * How far public evidence goes at a table: nowhere, as a trial of its own
 * players, or as part of the release.
 */
export type Influence = 'closed' | 'trial' | 'released';

/**
 * The name of a notice that tells the players what they say may break a near
 * tie between clues. No such notice exists yet: `LISTENING_TERMS` names the
 * one they are shown.
 */
export const INFLUENCE_TERMS = 'may-influence-1';

/**
 * Whether this game may use evidence as far as the game itself says: one the
 * server runs and that is not rated, under the current scored policy, whose
 * players all agreed under a notice that told them so.
 */
export const mayInfluence = (
  g: Game,
  d: Pick<DirectorState, 'policy'>,
): boolean =>
  !!g.automatic &&
  !g.ranked &&
  !g.sandbox &&
  d.policy === POLICY_VERSION &&
  g.director?.policy === POLICY_VERSION &&
  listens(g) &&
  g.online!.listening!.terms === INFLUENCE_TERMS;
