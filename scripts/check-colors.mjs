// Color check: `npm run check:colors [-- <path>...]`. Read-only; exits 1 on
// problems. Colors are written once, in app/styles/tokens.css; every other
// stylesheet and component names a token, so a screen cannot drift from the
// palette. Black is free everywhere: shadows and masks need it.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

/** Files and folders that keep their own colors, and why. */
const ALLOWED = [
  ['app/styles/tokens.css', 'the palette itself'],
  ['app/styles/rite/painted.css', 'ink and light on the painted puzzles'],
  ['components/rite/escape-light.ts', 'the light over the painted board'],
  ['components/rite/art/', 'the painted vials and the cauldron'],
];

const HEX = String.raw`#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w-])`;
const FUNCTION = String.raw`\b(?:rgba?|hsla?|hwb|oklch|oklab|lch|lab)\([^)]*\)`;
const CSS = new RegExp(
  `${HEX}|${FUNCTION}|(?<![\\w-])(?:white|red|green|blue|yellow|orange|gold|gray|grey|silver|purple|pink|brown|beige|teal|crimson)(?![\\w-])`,
  'gi',
);
// In code a color stands alone in quotes, or in a Tailwind class's brackets.
const CODE = new RegExp(`(?<=['"\`[])(?:${HEX}|${FUNCTION})`, 'gi');
const BLACK =
  /^#(?:000[0-9a-f]?|000000(?:[0-9a-f]{2})?)$|^rgba?\(0[ ,]+0[ ,]+0\b/i;

/** Colors written out in `text`, as `{ line, color }`. */
export function findColors(text, isCss) {
  // Blank out comments and, in a stylesheet, everything but values: a
  // selector such as `.gold` and a name such as `--red` are not colors.
  const blank = (match) => match.replace(/[^\n]/g, ' ');
  let source = text.replace(/\/\*[\s\S]*?\*\//g, blank);
  if (isCss)
    source = source
      .replace(/[^;{}]*\{/g, blank)
      .replace(/(?<=[;{}]|^)\s*[\w-]+\s*:/g, blank)
      .replace(/var\(\s*--[\w-]+/g, blank)
      .replace(/url\([^)]*\)/g, blank);
  const found = [];
  source.split('\n').forEach((content, index) => {
    for (const [color] of content.matchAll(isCss ? CSS : CODE))
      if (!BLACK.test(color)) found.push({ line: index + 1, color });
  });
  return found;
}

function main() {
  const wanted = process.argv.slice(2);
  const result = spawnSync(
    'git',
    [
      'ls-files',
      '--cached',
      '--others',
      '--exclude-standard',
      '--deduplicate',
      '--',
      ...(wanted.length ? wanted : ['app', 'components', 'hooks']),
    ],
    { encoding: 'utf8' },
  );
  if (result.status !== 0) throw new Error(`git ls-files: ${result.stderr}`);
  const files = result.stdout
    .split('\n')
    .filter((file) => /\.(?:css|tsx?)$/.test(file))
    .filter((file) => !ALLOWED.some(([path]) => file.startsWith(path)));
  let problems = 0;
  for (const file of files) {
    let text;
    try {
      text = readFileSync(file, 'utf8');
    } catch {
      continue; // Deleted but not yet committed.
    }
    for (const { line, color } of findColors(text, file.endsWith('.css'))) {
      problems += 1;
      console.log(`${file}:${line}: ${color} is written out`);
    }
  }
  if (problems) {
    console.log(
      `colors: ${problems} problem(s). Name a token from app/styles/tokens.css instead (docs/design-standards.md, Visual foundations).`,
    );
    process.exit(1);
  }
  console.log('colors: ok');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
