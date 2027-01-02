// Plays the same deals under two versions of the code and compares who wins.
// Each version is a checkout with its packages installed (a git worktree).
// It needs no server, database or key, and no check runs it. Run:
//   node --experimental-strip-types scripts/compare-balance.mjs \
//     --before ../fearville-main [--after .] [--games 200] \
//     [--sizes horrors:7=400,horrorsPlus:10] [--out report.md] [--jobs 4]
// The same input gives the same numbers.
import { execFileSync, spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { report, sized, summaryOf } from './balance-report.mjs';

const SELF = fileURLToPath(import.meta.url);
const ALL = [
  ...[5, 6, 7, 8, 9, 10].map((n) => ['horrors', n]),
  ...Array.from({ length: 13 }, (_, i) => ['horrorsPlus', i + 8]),
];
/** A worker plays this many games of one version before it hands them in. */
const CHUNK = 25;

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .flatMap((a, i, list) =>
      a.startsWith('--') ? [[a.slice(2), list[i + 1]]] : [],
    ),
);

/** Games `from` up to `to` of one table size, under the code at `root`. */
async function games(root, script, players, from, to) {
  const load = (file) =>
    import(pathToFileURL(path.join(root, 'lib/ai-games', file)).href);
  const { startMatch, playOut } = await load('match.ts');
  const { defaultSeat } = await load('settings.ts');
  const { styleOf } = await import(
    pathToFileURL(path.join(root, 'lib/game/storyteller/styles.ts')).href
  );
  const { ARCHETYPES, SKILLS } = await import(
    pathToFileURL(path.join(root, 'lib/game/cpu/types.ts')).href
  );
  // A Breaker is there to break rules, not to win.
  const kinds = ARCHETYPES.map((a) => (a === 'Breaker' ? 'Sleuth' : a));
  const list = [];
  for (let i = from; i < to; i++) {
    const m = startMatch({
      seed: `balance-${script}-${players}-${i}`,
      script,
      roles: { from: 'random' },
      storyteller: styleOf('balanced'),
      seats: Array.from({ length: players }, (_, n) => {
        // Every kind of player sits in every seat over the games.
        const seat = defaultSeat(n);
        return {
          ...seat,
          cpu: {
            ...seat.cpu,
            archetype: kinds[(n + i) % kinds.length],
            skill: SKILLS[(n + Math.floor(i / kinds.length)) % SKILLS.length],
          },
        };
      }),
    });
    const events = playOut(m);
    list.push(summaryOf(m.dealt, events, m.ending, m.checks));
  }
  return list;
}

function worker(root, job) {
  return new Promise((done, fail) => {
    const child = spawn(
      process.execPath,
      [
        '--experimental-strip-types',
        '--disable-warning=ExperimentalWarning',
        SELF,
        '--play',
        JSON.stringify([root, ...job]),
      ],
      { stdio: ['ignore', 'pipe', 'inherit'] },
    );
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.on('close', (code) =>
      code
        ? fail(new Error(`Games failed: ${job.join(' ')}`))
        : done(JSON.parse(out)),
    );
  });
}

function sizesAsked() {
  const each = Number(args.games ?? 200);
  if (!args.sizes)
    return ALL.map(([script, players]) => ({ script, players, count: each }));
  return args.sizes.split(',').map((s) => {
    const [, script, players, count] =
      s.match(/^(\w+):(\d+)(?:=(\d+))?$/) ?? [];
    if (!script) throw new Error(`Not a table size: ${s}`);
    return { script, players: Number(players), count: Number(count ?? each) };
  });
}

/** The commit a checkout stands at, with -dirty for changes on top of it. */
const commitOf = (root) =>
  execFileSync('git', ['describe', '--always', '--dirty', '--exclude=*'], {
    cwd: root,
    encoding: 'utf8',
  }).trim();

/** A checkout in words: its commit, its bots and its AI Storyteller. */
async function versionOf(root) {
  const load = (file) => import(pathToFileURL(path.join(root, file)).href);
  const { BOTS_VERSION } = await load('lib/game/cpu/version.ts');
  const { POLICY_VERSION } = await load('lib/game/storyteller/score.ts');
  return `${commitOf(root)}, bots version ${BOTS_VERSION}, AI Storyteller ${POLICY_VERSION}`;
}

async function compare() {
  if (!args.before) throw new Error('Name the other checkout with --before.');
  const roots = [args.before, args.after ?? '.'].map((r) => path.resolve(r));
  const asked = sizesAsked();
  const jobs = asked.flatMap(({ script, players, count }, at) =>
    roots.flatMap((root, side) =>
      Array.from({ length: Math.ceil(count / CHUNK) }, (_, k) => ({
        at,
        side,
        k,
        run: () =>
          worker(root, [
            script,
            players,
            k * CHUNK,
            Math.min(count, (k + 1) * CHUNK),
          ]),
      })),
    ),
  );
  const played = asked.map(() => [[], []]);
  let next = 0;
  const lane = async () => {
    while (next < jobs.length) {
      const { at, side, k, run } = jobs[next++];
      played[at][side][k] = await run();
    }
  };
  const lanes = Number(args.jobs ?? availableParallelism());
  await Promise.all(Array.from({ length: lanes }, lane));
  const sizes = asked.map((size, at) =>
    sized(size, ...played[at].map((chunks) => chunks.flat())),
  );
  const text = report(sizes, {
    before: await versionOf(roots[0]),
    after: await versionOf(roots[1]),
  });
  if (args.out) writeFileSync(args.out, text);
  console.log(text);
}

if (args.play) {
  const [root, script, players, from, to] = JSON.parse(args.play);
  console.log(JSON.stringify(await games(root, script, players, from, to)));
} else if (process.argv[1] === SELF) await compare();
