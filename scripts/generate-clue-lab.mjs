// Offline only: writes the clue comparison report from the named replays.
// Run: node --experimental-strip-types scripts/generate-clue-lab.mjs
import { writeFileSync } from 'node:fs';
import { labReport } from '../lib/game/storyteller/lab.ts';

writeFileSync(
  new URL('../docs/storyteller-clue-lab.md', import.meta.url),
  labReport(),
);
console.log('Wrote docs/storyteller-clue-lab.md.');
