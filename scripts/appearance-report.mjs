// Writes the appearance report (.github/workflows/appearance.yml): which key
// screens look different from main, from Playwright's JSON results for
// tests/browser/appearance.shots.ts. The before, after and difference
// pictures of changed screens are copied to work/appearance/changed/.
//
//   node scripts/appearance-report.mjs work/appearance/results.json
//   node scripts/appearance-report.mjs work/appearance/results.json --no-baseline
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
} from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { stripVTControlCharacters } from 'node:util';

const SIDES = { expected: 'before', actual: 'after', diff: 'difference' };

/** A PNG's pixel count, from its header. */
function pixels(file) {
  const header = readFileSync(file).subarray(16, 24);
  return { width: header.readUInt32BE(0), height: header.readUInt32BE(4) };
}

/** The share of the larger picture's area that differs. */
function share(count, sizes) {
  const width = Math.max(...sizes.map((size) => size.width));
  const height = Math.max(...sizes.map((size) => size.height));
  return count / (width * height);
}

/**
 * @typedef {{
 *   title: string;
 *   state: 'unchanged' | 'changed' | 'new' | 'failed';
 *   share?: number;
 *   height?: { before: number; after: number };
 *   images?: Record<string, string>;
 * }} Screen
 */

/**
 * One entry per screen: `unchanged`, `changed` (with the share of pixels that
 * differ and its pictures), `new` (main has no picture of it) or `failed`
 * (it could not be captured).
 * @param {any} report Playwright's JSON report.
 * @param {(file: string) => { width: number; height: number }} size
 * @returns {Screen[]}
 */
export function readScreens(report, size = pixels) {
  const specs = (report.suites ?? []).flatMap(function all(suite) {
    return [...(suite.specs ?? []), ...(suite.suites ?? []).flatMap(all)];
  });
  return specs.map(({ title, tests }) => {
    const result = tests[0]?.results?.at(-1);
    if (result?.status === 'passed') return { title, state: 'unchanged' };
    const message = stripVTControlCharacters(
      (result?.errors ?? []).map((error) => error.message).join('\n'),
    );
    if (message.includes("A snapshot doesn't exist"))
      return { title, state: 'new' };
    const count = /(\d+) pixels \(ratio [\d.]+ of all image pixels\)/.exec(
      message,
    )?.[1];
    const resized =
      /Expected an image (\d+)px by (\d+)px, received (\d+)px by (\d+)px/.exec(
        message,
      );
    if (count === undefined && !resized) return { title, state: 'failed' };
    /** @type {Record<string, string>} */
    const images = {};
    for (const { name, path: file } of result.attachments ?? []) {
      const side = /-(expected|actual|diff)\.png$/.exec(name)?.[1];
      if (side && file) images[SIDES[side]] = file;
    }
    return {
      title,
      state: 'changed',
      share: share(
        Number(count ?? 0),
        [images.before, images.after].filter(Boolean).map((file) => size(file)),
      ),
      height:
        resized && resized[2] !== resized[4]
          ? { before: Number(resized[2]), after: Number(resized[4]) }
          : undefined,
      images,
    };
  });
}

/** 0.4% reads as 0.4%, and a handful of pixels as less than 0.1%. */
const percent = (value) =>
  value > 0 && value < 0.001 ? 'under 0.1%' : `${(value * 100).toFixed(1)}%`;

function describe(screen) {
  if (screen.state === 'new') return ['No picture on `main` yet', ''];
  if (screen.state === 'failed') return ['Could not be captured', ''];
  if (screen.state === 'unchanged') return ['Unchanged', ''];
  const height = screen.height
    ? `, page height ${screen.height.before} to ${screen.height.after} px`
    : '';
  return ['**Changed**', percent(screen.share) + height];
}

/**
 * The summary's Markdown.
 * @param {Screen[]} screens
 * @param {{ baseline: boolean }} options
 */
export function reportLines(screens, { baseline }) {
  const changed = screens.filter(({ state }) => state === 'changed').length;
  const lines = ['## Appearance of the key screens', ''];
  if (!screens.length)
    return [...lines, 'No screen was captured. The log of this run says why.'];
  if (!baseline)
    lines.push(
      'There is no baseline from `main` yet. These are two captures of this branch compared with each other, so every screen should read unchanged.',
      '',
    );
  else
    lines.push(
      changed
        ? `${changed} of ${screens.length} screens look different from \`main\`. Their before, after and difference pictures are in this run's \`appearance-changes\` artifact.`
        : `No screen looks different from \`main\`.`,
      '',
    );
  lines.push('| Screen | Result | Pixels that differ |', '| --- | --- | --- |');
  for (const screen of screens)
    lines.push(`| ${[screen.title, ...describe(screen)].join(' | ')} |`);
  return lines;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [file, flag] = process.argv.slice(2);
  const screens = existsSync(file)
    ? readScreens(JSON.parse(readFileSync(file, 'utf8')))
    : [];
  const folder = path.join('work', 'appearance', 'changed');
  for (const { title, images = {} } of screens)
    for (const [side, image] of Object.entries(images)) {
      mkdirSync(folder, { recursive: true });
      const name = title.toLowerCase().replaceAll(' ', '-');
      copyFileSync(image, path.join(folder, `${name}-${side}.png`));
    }
  const text =
    reportLines(screens, { baseline: flag !== '--no-baseline' }).join('\n') +
    '\n';
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
  process.stdout.write(text);
}
