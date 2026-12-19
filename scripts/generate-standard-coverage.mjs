// Offline only: rehearses every setup the server deals and writes the
// coverage report. Run:
// node --experimental-strip-types scripts/generate-standard-coverage.mjs
import { writeFileSync } from 'node:fs';
import { rehearse } from '../tests/rehearsal.ts';

const { report } = await rehearse();
writeFileSync(
  new URL('../docs/storyteller-standard-coverage.md', import.meta.url),
  report,
);
console.log('Wrote docs/storyteller-standard-coverage.md.');
