// The report on reading public claims, for the script that writes it and
// the test that keeps it current.
import { existsSync, readFileSync } from 'node:fs';
import type { LabeledSet } from '../lib/game/signals/evaluate.ts';
import {
  readingReport,
  reportHead,
  type PeopleSet,
} from '../lib/game/signals/report.ts';
import { HOF_RETIRED_ROLES, rolesWith } from '../lib/game/types.ts';

const at = (name: string) =>
  new URL(`fixtures/public-claims/${name}.json`, import.meta.url);
export const labeled = (name: 'dev' | 'dev-loose' | 'held-out') =>
  JSON.parse(readFileSync(at(name), 'utf8')) as LabeledSet;
/** The approved set of messages people wrote, or null while there is none. */
export const people = (): PeopleSet | null =>
  existsSync(at('people'))
    ? (JSON.parse(readFileSync(at('people'), 'utf8')) as PeopleSet)
    : null;

/**
 * Standard's roles and the others the labeled messages also name. A game that
 * still holds the retired Drifter shows it to its players, so they name it.
 */
export const labelRoles = [
  ...rolesWith('horrors', ['hunter', 'sphinx', 'tracker']),
  ...HOF_RETIRED_ROLES.filter((r) => r.id === 'drifter'),
];

export const claimsReport = (set: PeopleSet | null = people()) =>
  [
    ...reportHead,
    ...readingReport(
      set,
      [
        {
          name: 'dev',
          what: 'short messages, one for each thing a rule should or should not read.',
          set: labeled('dev'),
        },
        {
          name: 'dev-loose',
          what: 'longer and looser messages, with slips and slang.',
          set: labeled('dev-loose'),
        },
        {
          name: 'held-out',
          what: 'messages by an author who had not seen the rules. Whoever wrote\nthese rules has seen the messages.',
          set: labeled('held-out'),
        },
      ],
      labelRoles,
    ),
    '',
  ].join('\n');
