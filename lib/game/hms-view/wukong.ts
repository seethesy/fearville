// Wukong's steps on the Storyteller's page: the visit, the ability they use
// beside or instead of it, and what a visit to a Prophet names to them.
import type { Field, Game, NightChoice, Option, Player } from '../types.ts';
import { listed } from '../listed.ts';
import { roleNow } from '../rules/identity.ts';
import type { AnswerParts } from '../rules/night-answer.ts';
import { ok, roleName, team } from '../rules/shared.ts';
import { teachable } from '../hms/prophet.ts';
import {
  GIVES,
  isLesson,
  LEARNED,
  NOTHING_GAINED,
  usableTonight,
  wukongNotes,
} from '../hms/wukong.ts';
import { none, roleList, select } from './fields.ts';

export function wukongFields(
  g: Game,
  p: Player,
  choice: NightChoice | undefined,
  landed: string | undefined,
  fields: Field[],
  notes: string[],
) {
  const usable = usableTonight(g, p);
  if (usable.length)
    fields.push(
      select(
        'use',
        'Ability they use tonight',
        none.concat(usable.map((r) => ({ value: r, label: roleName(r) }))),
        choice?.use?.role ?? '',
      ),
    );
  fields.push(
    select(
      'gain',
      'Ability they are told they gain',
      none.concat(
        { value: NOTHING_GAINED, label: 'No ability and no life' },
        roleList(g, (id) => GIVES.includes(id)),
      ),
      '',
    ),
  );
  notes.push(
    `A visit brings that player’s ability and an extra life. ${listed(LEARNED.map(roleName))} tell Wukong their answer for tonight instead, and leave Wukong free to use an ability as well.`,
  );
  const visited = g.players.find((q) => q.id === landed);
  if (visited) {
    const r = roleNow(g, visited);
    notes.push(
      `${visited.name} is the ${roleName(r)}: ${!GIVES.includes(r) ? 'no ability and no life' : isLesson(r) ? 'an answer for tonight, and a life' : 'an ability Wukong keeps, and a life'}.`,
    );
  }
  const holds = wukongNotes(g, p);
  if (holds.length) notes.push(`${holds.join('. ')}.`);
}
/** The truth follows from the visit, so it is asked for only when that fails. */
export const WUKONG_ANSWER: AnswerParts = {
  kind: 'fields',
  label: 'What they are told they gain',
  fields: ['gain'],
  truth:
    'The visit fails, so nothing they gain works. A false ability and life still show on their page.',
  failing: true,
};

const holding = (q: Player) => `${q.name} is the ${roleName(q.role)}`;
export function taughtFields(
  g: Game,
  p: Player | null,
  ps: Option[],
  fields: Field[],
) {
  const well = !!p && ok(p);
  fields.push(
    select(
      'learn',
      well ? 'What they learn' : 'Role they are told is in play',
      none.concat(
        well
          ? teachable(g).map((q) => ({
              value: `${q.role}:${q.id}`,
              label: holding(q),
            }))
          : roleList(g, (id) => team(id) === 'townsfolk'),
      ),
    ),
  );
  if (!well)
    fields.push(
      select('learnplayer', 'Who they are told has it', none.concat(ps)),
    );
}
export const taughtAnswer = (g: Game): AnswerParts => ({
  kind: 'fields',
  label: 'What they learn',
  fields: ['learn', 'learnplayer'],
  truth: `${teachable(g).map(holding).join('; ')}.`,
});
