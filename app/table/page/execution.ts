import { NOBODY } from '../../../lib/game/view/fields.ts';
import { winnerAmong } from '../../../lib/game/rules/winner.ts';
import type { Field } from '@/lib/game/types';
import type { GameView } from '@/lib/game/view';
import type { Values } from './fields.tsx';

// What an execution asks the Storyteller before it happens, and what it
// would do, from the form the server sends for each player.

export type ExecutionForm = NonNullable<
  GameView['ruling']
>['executions'][number];

/** Everything to choose now. A death that somebody else takes asks for
 * nothing more of the player it was meant for. */
export function executionPicks(
  form: ExecutionForm,
  values: Values,
  name: (id: string) => string,
): Field[] {
  if (form.guardian) {
    const who: Field = {
      key: 'guardian',
      label: 'Who dies',
      type: 'select',
      required: true,
      options: [form.player, form.guardian].map((id) => ({
        value: id,
        label: name(id),
      })),
    };
    return values.guardian === form.guardian ? [who] : [who, ...form.fields];
  }
  const redirect = form.fields.find((f) => f.key === 'fateweaver');
  return redirect && ![undefined, '', NOBODY].includes(moved(values))
    ? [redirect]
    : form.fields;
}
const moved = (values: Values) => values.fateweaver as string | undefined;

/** Whether a pick this execution needs is still open. */
export const picksMissing = (picks: Field[], values: Values) =>
  picks.some((f) => f.required && !values[f.key]);

/** What the execution sends: only what is asked now. */
export function executionPayload(
  form: ExecutionForm,
  picks: Field[],
  values: Values,
): Values {
  const payload: Values = { target: form.player, resolve: true };
  for (const { key } of picks)
    payload[key] =
      key === 'guardian'
        ? values.guardian === form.guardian
        : values[key] === NOBODY
          ? ''
          : (values[key] ?? '');
  return payload;
}

/**
 * Who wins by the rules once this execution is done as chosen, or
 * '' when the game goes on or it is still open who dies. It counts who dies
 * at once, not who a later death could take. A Jester it kills wins alone,
 * before either side.
 */
export function executionWinner(
  game: Pick<GameView, 'players'> & { ruling?: GameView['ruling'] },
  form: ExecutionForm,
  picks: Field[],
  values: Values,
) {
  if (
    picks.some(
      (f) => ['guardian', 'fateweaver'].includes(f.key) && !values[f.key],
    )
  )
    return '';
  const saved = (id: string) =>
    game.ruling?.executions.find((e) => e.player === id)?.saved;
  const first =
    values.guardian && form.guardian
      ? String(values.guardian)
      : [undefined, '', NOBODY].includes(moved(values))
        ? form.player
        : moved(values)!;
  const dying = saved(first) ? [] : [first];
  if (dying[0] === form.player)
    for (const { key } of picks)
      if (key.startsWith('link_') && values[key] === true)
        dying.push(key.slice(5));
  if (!dying.length) return '';
  if (
    dying[0] === form.player &&
    game.players.some((p) => p.id === form.player && p.role === 'jester')
  )
    return 'Jester';
  return winnerAmong(
    game.players.filter((p) => p.alive && !dying.includes(p.id)),
  );
}
