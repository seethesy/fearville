// Offline only: plays games between CPU players and writes the report on
// what their public talk would change. Run:
// node --experimental-strip-types scripts/generate-influence-report.mjs
// With a number of games of each kind, it prints the report and writes
// nothing.
import { writeFileSync } from 'node:fs';
import { influenceReport } from '../tests/influence-report.ts';

const games = Number(process.argv[2]);
if (games) console.log(influenceReport(games).text);
else {
  writeFileSync(
    new URL('../docs/storyteller-public-influence.md', import.meta.url),
    influenceReport().text,
  );
  console.log('Wrote docs/storyteller-public-influence.md.');
}
