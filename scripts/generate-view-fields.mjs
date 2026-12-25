// Adds the fields the table views have gained to tests/view-fields.txt. A
// field that is gone or changed its type keeps its line, and the unit test
// keeps failing: that line is changed by hand (docs/deploy.md). Run:
// node --experimental-strip-types scripts/generate-view-fields.mjs
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import {
  SNAPSHOT,
  fieldProblems,
  readSnapshot,
  viewFields,
  withNewFields,
  writeSnapshot,
} from '../tests/view-fields.ts';

const file = new URL(`../${SNAPSHOT}`, import.meta.url);
const saved = readSnapshot(existsSync(file) ? readFileSync(file, 'utf8') : '');
const now = viewFields();
const next = withNewFields(saved, now);
writeFileSync(file, writeSnapshot(next));
console.log(`Wrote ${SNAPSHOT}.`);
for (const problem of fieldProblems(next, now)) console.error(problem);
