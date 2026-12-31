// Whether what was said to everyone may change anything at all. It may not:
// until every gate of the report passes, the AI Storyteller plays by its
// mechanics alone and evidence is weighed offline only.
import { INFLUENCE_TERMS, listens } from '../online/listening.ts';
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
 * How far evidence goes at the tables of this deployment. Players in the
 * closed test can try it before a release, on staging alone: its settings
 * (`wrangler.jsonc`) open a trial there. The same setting anywhere else,
 * production above all, opens nothing.
 */
export const influenceOf = (
  settings: Readonly<Record<string, unknown>>,
): Influence =>
  INFLUENCE_RELEASED
    ? 'released'
    : settings.ENVIRONMENT === 'staging' &&
        settings.PUBLIC_INFLUENCE_TRIAL === 'on'
      ? 'trial'
      : 'closed';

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
