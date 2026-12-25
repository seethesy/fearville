// Reads the failing tests back out of a test log: the `FAIL name (file)`
// blocks of scripts/quiet-reporter.mjs, scripts/run-integration.mjs and
// scripts/browser-reporter.mjs, and the last one's `FLAKY` blocks.
import { stripVTControlCharacters } from 'node:util';

// GitHub starts every line of a downloaded job log with the time.
const TIME = /^\uFEFF?\d{4}-\d\d-\d\dT[\d:.]+Z ?/;
const HEADER = /^(FAIL|FLAKY) (.+)$/;
// The next test, a runner's own summary line or a GitHub command.
const END = /^(FAIL|FLAKY|PASS) |^\w[\w ]*: (\d+ passed|ok\b|FAILED)|^##\[/;
const ERROR = /^\w*Error( \[\w+\])?: /;
const LONGEST = 300;

/**
 * One line of an error, safe to publish: no request bodies, query strings or
 * anything that looks like a token, at most 300 characters.
 * @param {string} line
 */
export function publicLine(line) {
  const text = line
    .replace(/\{.*/s, '{…}')
    .replace(/\?[\w%-]+=\S*/g, '?…')
    .replace(/\bBearer\s+\S+/gi, 'Bearer …')
    .replace(/[\w+/=-]{24,}/g, (word) =>
      /\d/.test(word) && /[a-z]/i.test(word) ? '…' : word,
    )
    .trim();
  return text.length > LONGEST ? `${text.slice(0, LONGEST - 1)}…` : text;
}

/** @param {string} header @param {string[]} block */
function readName(header, block) {
  const [, name, place] = /^(.+) \(([^()]+)\)$/.exec(header) ?? [];
  // An integration suite is named after its file and followed by its time.
  const file = /^[\d.]+s$/.test(place ?? '')
    ? `tests/${name}.mjs`
    : /^tests\/\S+$/.test(place ?? '')
      ? place
      : null;
  if (!file) return { name: header, where: null };
  if (/:\d+$/.test(file)) return { name, where: file };
  const frame = block.find((line) => line.includes(`${file}:`));
  const line = frame?.split(`${file}:`)[1].match(/^\d+/)?.[0];
  return { name, where: line ? `${file}:${line}` : file };
}

/**
 * @param {string} log
 * @returns {Array<{ flaky: boolean; name: string; where: string | null; error: string }>}
 *   each test once, in the order of the log
 */
export function readFailures(log) {
  const lines = stripVTControlCharacters(log)
    .split(/\r?\n/)
    .map((line) => line.replace(TIME, ''));
  const failures = new Map();
  lines.forEach((line, index) => {
    const [, label, header] = HEADER.exec(line) ?? [];
    if (!header) return;
    const rest = lines.slice(index + 1);
    const end = rest.findIndex((next) => END.test(next));
    const block = (end < 0 ? rest : rest.slice(0, end)).map((next) =>
      next.trim(),
    );
    const { name, where } = readName(header, block);
    const error =
      block.find((next) => ERROR.test(next)) ??
      block.find((next) => next && !next.startsWith('Ran in lane')) ??
      '';
    const key = `${label} ${name} ${where}`;
    if (!failures.has(key))
      failures.set(key, {
        flaky: label === 'FLAKY',
        name,
        where,
        error: publicLine(error),
      });
  });
  return [...failures.values()];
}

/** @param {string} text */
const code = (text) => `\`${text.replaceAll('`', "'")}\``;

/**
 * A failure as one Markdown list item. The names and errors sit in code
 * spans, so nothing in them can mention a person or format the page.
 * @param {{ name: string; where: string | null; error: string }} failure
 */
export function listItem({ name, where, error }) {
  return `- ${code(name)}${where ? `, ${code(where)}` : ''}${error ? `: ${code(error)}` : ''}`;
}
