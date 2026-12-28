// The report on reading public claims, for the script that writes it and
// the test that keeps it current.
import { readFileSync } from 'node:fs';
import { claimRoles } from '../lib/game/online/claims.ts';
import type { LabeledSet } from '../lib/game/signals/evaluate.ts';
import { readingReport, reportHead } from '../lib/game/signals/report.ts';

export const labeled = (name: 'dev' | 'dev-loose' | 'held-out') =>
  JSON.parse(
    readFileSync(
      new URL(`fixtures/public-claims/${name}.json`, import.meta.url),
      'utf8',
    ),
  ) as LabeledSet;
/** The roles of a ten-player Standard table: the ones the labels name. */
export const labelRoles = claimRoles('horrors', 10);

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
