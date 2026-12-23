// Offline only: replays every scored clue choice of the rehearsals and the
// clue lab under the live policy and a one-step lookahead, and writes the
// comparison report. Run:
// node --experimental-strip-types scripts/generate-lookahead-report.mjs
import { writeFileSync } from 'node:fs';
import { rehearse } from '../tests/rehearsal.ts';

const started = performance.now();
const { lookahead } = await rehearse();
writeFileSync(
  new URL('../docs/storyteller-lookahead.md', import.meta.url),
  lookahead,
);
console.log(
  `Wrote docs/storyteller-lookahead.md (${Math.round(performance.now() - started)} ms with the rehearsals).`,
);
