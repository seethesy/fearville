// Offline only: measures the reading of public claims and writes the
// report. Run:
// node --experimental-strip-types scripts/generate-claims-report.mjs
import { writeFileSync } from 'node:fs';
import { claimsReport } from '../tests/claims-report.ts';

writeFileSync(
  new URL('../docs/storyteller-public-claims.md', import.meta.url),
  claimsReport(),
);
console.log('Wrote docs/storyteller-public-claims.md.');
