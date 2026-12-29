// Who wins with the side the Storyteller names, worked out from the `end`
// control's own fields. No React here.
import { role, type Control } from '../../../lib/game/types.ts';
import type { GameView } from '../../../lib/game/view.ts';
import type { WinningSide } from '../../../lib/game/winner.ts';
import { toneOf } from '../../../components/bubble-picker-model.ts';
import type { Values } from './fields.tsx';

export type Side = WinningSide;
export const SIDE_NAME: Record<Side, string> = {
  good: 'Good',
  evil: 'Evil',
  jester: 'Jester',
};
/** What the red button says of a side. */
export const SIDE_WINS: Record<Side, string> = {
  good: 'Good wins',
  evil: 'Evil wins',
  jester: 'The Jester wins',
};
/** The sides to choose from: the Jester only while one is in play. */
export const sidesOf = (control: Control) =>
  (control.fields.find((f) => f.key === 'winner')?.options ?? []).map(
    (o) => o.value as Side,
  );

type Player = GameView['players'][number];

/** How a Traveler's yes or no is named in the control. */
const TRAVELER = 'traveler_';

/** The Travelers at the table, each with the field that says who wins. */
export function travelersOf(control: Control, players: readonly Player[]) {
  return control.fields.flatMap((field) => {
    const player =
      field.key.startsWith(TRAVELER) &&
      players.find((p) => p.id === field.key.slice(TRAVELER.length));
    return player ? [{ player, field }] : [];
  });
}

/** Everybody on the chosen side, then the Travelers who win beside it. The
 * Jester wins alone. */
export function winnersOf(
  control: Control,
  values: Values,
  players: readonly Player[],
) {
  if (!values.winner) return [];
  if (values.winner === 'jester') {
    const jesters = players.filter((p) => p.role === 'jester');
    return jesters.length ? [jesters.find((p) => !p.alive) ?? jesters[0]] : [];
  }
  return [
    ...players.filter(
      (p) => toneOf(role(p.role ?? '')?.team) === values.winner,
    ),
    ...travelersOf(control, players)
      .filter((t) => values[t.field.key])
      .map((t) => t.player),
  ];
}

/** Whether the Storyteller has set something else than the control holds. */
export const winnersChanged = (control: Control, values: Values) =>
  control.fields.some((f) => values[f.key] !== (f.value ?? ''));
