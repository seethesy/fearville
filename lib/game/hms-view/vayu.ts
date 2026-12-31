// The Storyteller's two steps for Vayu: what the list of an impaired one
// shows, and where each visitor goes.
import { nameOf } from '../engine/shared.ts';
import { listTask, roundOf, sendable } from '../hms/vayu.ts';
import type { Task } from '../rules/shared.ts';
import type { Field, Game, NightChoice, Player } from '../types.ts';
import { select, text } from './fields.ts';

export function vayuFields(
  g: Game,
  t: Task,
  p: Player,
  choice: NightChoice | undefined,
  fields: Field[],
  notes: string[],
) {
  if (t.key === listTask(p)) {
    fields.push(text('info', 'Players the list names'));
    notes.push(
      `Choose who ${p.name}’s list says is visiting them. They then choose as if it were true, and no visit is moved.`,
    );
    return;
  }
  const round = roundOf(g, p);
  const visitors = round?.visitors ?? [];
  if (!visitors.length) notes.push(`Nobody is visiting ${p.name} tonight.`);
  if (round?.fails)
    notes.push('Their ability fails, so no visit is moved. They aren’t told.');
  for (const id of visitors)
    fields.push(
      select(
        'send_' + id,
        `Where ${nameOf(g, id)}’s visit goes`,
        [
          { value: '', label: `To ${p.name}` },
          ...sendable(g, p, id).map((q) => ({ value: q.id, label: q.name })),
        ],
        choice?.sends?.find((x) => x.visitor === id)?.to ?? '',
      ),
    );
}
