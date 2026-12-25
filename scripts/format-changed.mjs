// The format step of `npm run check`: formats the files this change touches,
// in place, and names the ones it rewrote so they go into the commit. CI's
// `prepare` job formats the same files after a push and starts CI again when
// that changes anything.
import { spawnSync } from 'node:child_process';
import { changedFiles, formattable } from './changed-files.mjs';

/** @param {string[]} args */
function oxfmt(args) {
  return spawnSync(
    process.execPath,
    [
      'node_modules/oxfmt/bin/oxfmt',
      '--no-error-on-unmatched-pattern',
      ...args,
    ],
    { encoding: 'utf8' },
  );
}

/** @param {{ status: number | null; stderr: string; stdout: string }} result */
function fail(result) {
  console.log(`${result.stdout}${result.stderr}`.trim());
  process.exit(1);
}

const { complete, files } = changedFiles();
const note = complete
  ? ''
  : ' (origin/main is not available: only uncommitted files were looked at)';
const candidates = formattable(files);
/** @type {string[]} */
let rewritten = [];
if (candidates.length) {
  const listed = oxfmt(['--list-different', ...candidates]);
  // 1 means some files differ; anything above is an error, such as a file
  // that does not parse.
  if (listed.status !== 0 && listed.status !== 1) fail(listed);
  rewritten = listed.stdout.split('\n').filter(Boolean);
}
if (rewritten.length) {
  const written = oxfmt(rewritten);
  if (written.status !== 0) fail(written);
}
console.log(
  rewritten.length
    ? `format: reformatted ${rewritten.length} file(s), add them to the commit: ${rewritten.join(', ')}${note}`
    : `format: ok${note}`,
);
