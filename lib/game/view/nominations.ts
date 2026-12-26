import type { Game } from '../types.ts';
import { nameOf } from '../engine.ts';
import { stillWaiting } from '../engine/nominations.ts';
import { select, type AddControl } from './fields.ts';

/**
 * What the Storyteller can do with the open nomination beside running it:
 * withdraw it until its vote closes, and answer for everyone still waiting.
 */
export function nominationControls(g: Game, add: AddControl) {
  const b = g.active;
  if (!b || !['defense', 'voting'].includes(g.phase)) return;
  const ballot = {
    key: 'ballot',
    label: '',
    type: 'hidden' as const,
    value: b.id,
  };
  add(
    'withdrawNomination',
    'Withdraw the nomination',
    `${nameOf(g, b.by)} and ${nameOf(g, b.target)} both get their nomination back for today, and the table returns to nominations.`,
    [ballot],
    true,
  );
  const waiting = stillWaiting(g).length;
  if (waiting)
    add(
      'fillVotes',
      'Everyone waiting',
      `Answer for the ${waiting} still waiting. A dead player’s last vote is left alone.`,
      [
        select(
          'yes',
          'Vote',
          [
            { value: 'false', label: 'No' },
            { value: 'null', label: 'Abstain' },
          ],
          '',
          true,
        ),
        ballot,
      ],
    );
}
