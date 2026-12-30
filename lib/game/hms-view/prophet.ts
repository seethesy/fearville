// The Prophet's step on the Storyteller's page: the three roles they named, and
// which right guess they learn.
import type { Field, Game, NightChoice, Option, Player } from '../types.ts';
import { ok, roleName, type Task } from '../rules/shared.ts';
import type { AnswerParts } from '../rules/night-answer.ts';
import { NAMED } from '../types/night.ts';
import { holdersOf, namedRoles, prophetRoles } from '../hms/prophet.ts';
import { none, roleList, select, usedField } from './fields.ts';

const NONE = { value: 'none', label: 'None of the three is in play' };
const holding = (q: Player) => `${q.name} is the ${roleName(q.role)}`;

export function prophetFields(
  g: Game,
  p: Player,
  choice: NightChoice | null | undefined,
  ps: Option[],
  fields: Field[],
  notes: string[],
) {
  const sent = namedRoles(choice);
  const offered = prophetRoles(g, p);
  fields.push(usedField('Prophecy used', choice));
  for (const [i, key] of NAMED.entries())
    fields.push(
      select(
        key,
        `Role ${i + 1} they named`,
        none.concat(roleList(g, (id) => offered.includes(id))),
        sent[i] ?? '',
      ),
    );
  const pickFrom = sent.length ? sent : offered;
  if (ok(p)) {
    // What a working Prophet learns: one of the right guesses, or that there
    // is none. Only a guess that stands alone is filled in.
    const right = holdersOf(g, pickFrom);
    const options = right.map((q) => ({
      value: `${q.role}:${q.id}`,
      label: holding(q),
    }));
    fields.push(
      select(
        'learn',
        'What they learn',
        none.concat(options, sent.length && right.length ? [] : [NONE]),
        !sent.length || right.length > 1 ? '' : (options[0]?.value ?? 'none'),
      ),
    );
  } else
    fields.push(
      select(
        'learn',
        'Role they are told is in play',
        none.concat(
          NONE,
          roleList(g, (id) => pickFrom.includes(id)),
        ),
      ),
      select('learnplayer', 'Who they are told has it', none.concat(ps)),
    );
  notes.push(
    choice
      ? choice.pass
        ? 'The Prophet keeps their prophecy.'
        : 'Once per game. The use is spent even if none is right.'
      : 'The Prophet has not answered: record whether they use it, and the roles.',
  );
}

export function prophetAnswer(g: Game, t: Task, p: Player): AnswerParts {
  const sent = namedRoles(g.nightChoices?.[t.key]);
  const right = holdersOf(g, sent.length ? sent : prophetRoles(g, p));
  return {
    kind: 'fields',
    label: 'What they learn',
    fields: ['learn', 'learnplayer'],
    when: { field: 'invoke', value: 'yes' },
    truth: right.length
      ? `${right.map(holding).join('; ')}.`
      : 'None of the three is in play.',
  };
}
