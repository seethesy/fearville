// Offline only: rehearses every setup the server deals and writes the
// story opportunity report. Run:
// node --experimental-strip-types scripts/generate-opportunity-report.mjs
import { writeFileSync } from 'node:fs';
import { rehearse } from '../tests/rehearsal.ts';

const { opportunities } = await rehearse();
writeFileSync(
  new URL('../docs/storyteller-opportunities.md', import.meta.url),
  opportunities,
);
console.log('Wrote docs/storyteller-opportunities.md.');
