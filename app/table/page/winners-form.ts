// Who wins with the side the Storyteller names, worked out from the `end`
// control's own fields. No React here.
import { role, type Control } from '../../../lib/game/types.ts';
import type { GameView } from '../../../lib/game/view.ts';
import { toneOf } from '../../../components/bubble-picker-model.ts';
import type { Values } from './fields.tsx';

export type Side = 'good' | 'evil';
export const SIDE_NAME: Record<Side, string> = { good: 'Good', evil: 'Evil' };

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

/** Everybody on the chosen side, then the Travelers who win beside it. */
export function winnersOf(
  control: Control,
  values: Values,
  players: readonly Player[],
) {
  if (!values.winner) return [];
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
