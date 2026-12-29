// The report on reading public claims, for the script that writes it and
// the test that keeps it current.
import { readFileSync } from 'node:fs';
import type { LabeledSet } from '../lib/game/signals/evaluate.ts';
import { readingReport, reportHead } from '../lib/game/signals/report.ts';
import { rolesWith } from '../lib/game/types.ts';

export const labeled = (name: 'dev' | 'dev-loose' | 'held-out') =>
  JSON.parse(
    readFileSync(
      new URL(`fixtures/public-claims/${name}.json`, import.meta.url),
      'utf8',
    ),
  ) as LabeledSet;
/** Standard's roles and the Plus roles the labeled messages also name. */
export const labelRoles = rolesWith('horrors', ['hunter', 'sphinx', 'tracker']);

export const claimsReport = () =>
  [
    ...reportHead,
    ...readingReport(
      labeled('dev'),
      labeled('dev-loose'),
      labeled('held-out'),
      labelRoles,
    ),
    '',
  ].join('\n');
