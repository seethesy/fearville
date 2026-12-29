// What the Storyteller's path of the night says at each lantern: what a
// finished task came to, what a waiting player has chosen, and what was put
// off. The order and the one task that may be resolved are the engine's own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execute, tasks } from '../lib/game/engine.ts';
import { savedGame } from '../lib/game/saved-state.ts';
import { newGame, newPlayer, type Game } from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';
import { settled } from './night-answer.ts';

const host = { id: 'host', host: true };
const now = 1_000;

const TABLES = {
  horrorsPlus: [
    'doctor',
    'judge',
    'tracker',
    'watchman',
    'basilisk',
    'wraith',
    'monster',
    'carpenter',
  ],
  celestialsPlus: [
    'eclipse',
    'oracle',
    'halo',
    'comet',
    'sunspot',
    'stargazer',
    'supernova',
    'quasar',
  ],
} as const;

function night(script: keyof typeof TABLES) {
  const g = newGame('PATH', 'Host');
  g.script = script;
  g.players = TABLES[script].map((r, i) => ({
    ...newPlayer('P' + (i + 1), i + 1),
    role: r,
    shown: r,
  }));
  g.phase = 'night';
  g.night = 2;
  g.sandbox = true;
  g.nightChoiceTasks = tasks(g).filter((t) => t.player);
  return g;
}
const rows = (g: Game) => view(g, host, 1, now).tasks;
const row = (g: Game, role: string) => rows(g).find((t) => t.role === role)!;
const current = (g: Game) => rows(g).find((t) => !t.done)!;
const seat = (g: Game, name: string) => g.players.find((p) => p.name === name)!;
const put = (g: Game) => {
  const t = current(g);
  execute(g, host, { action: 'nightDefer', task: t.key, night: g.night }, now);
};
/** Puts tasks off until `role` stands open. */
const upTo = (g: Game, role: string) => {
  while (current(g).role !== role) put(g);
};
const resolve = (g: Game, role: string, c: Record<string, unknown>) => {
  upTo(g, role);
  const command = {
    action: 'night',
    task: current(g).key,
    night: g.night,
    ...c,
  };
  execute(g, host, settled(g, command, now), now);
};

for (const script of ['horrorsPlus', 'celestialsPlus'] as const)
  void test(`${script}: the path keeps the engine's order, its one open task and its put-off rule`, () => {
    const g = night(script);
    const order = tasks(g).map((t) => t.key);
    assert.deepEqual(
      rows(g).map((t) => t.key),
      order,
    );
    assert.ok(rows(g).every((t) => !t.result && !t.sent && !t.later));

    // Only the first open task may be resolved, skipped or put off.
    assert.throws(
      () =>
        execute(
          g,
          host,
          { action: 'nightSkip', task: order[1], night: g.night },
          now,
        ),
      /changed/,
    );

    put(g);
    assert.equal(current(g).key, order[1]);
    assert.equal(rows(g).at(-1)!.key, order[0]);
    assert.equal(rows(g).at(-1)!.later, true);
    assert.ok(
      rows(g)
        .slice(0, -1)
        .every((t) => !t.later),
    );
    // Once put off, it is not put off again.
    while (current(g).key !== order[0])
      execute(
        g,
        host,
        { action: 'nightSkip', task: current(g).key, night: g.night },
        now,
      );
    assert.throws(() => put(g), /last deferred task/);
    assert.ok(
      rows(g)
        .filter((t) => t.done)
        .every((t) => t.result === 'Skipped'),
    );
  });

void test('a finished lantern names the player chosen and the answer sent', () => {
  const g = night('horrorsPlus');
  const [p2, p5, p6] = ['P2', 'P5', 'P6'].map((n) => seat(g, n).id);
  resolve(g, 'doctor', { target: p2 });
  assert.equal(row(g, 'doctor').result, 'P2');
  resolve(g, 'wraith', { target: p2, hidden: true });
  assert.equal(row(g, 'wraith').result, 'P2 · “Hidden”');
  resolve(g, 'judge', { target: p5, target2: p6 });
  assert.match(row(g, 'judge').result!, /^P5, P6 · “[^”]+”$/);
  // A false answer says so, only here.
  seat(g, 'P3').feared = true;
  resolve(g, 'tracker', { target: p2, info: 'P7' });
  assert.equal(row(g, 'tracker').result, 'P2 · “P7” (false)');
});

void test('a waiting lantern shows what its player sent, and a second device sees the same path', () => {
  const g = night('horrorsPlus');
  const at = (role: string) => row(g, role).key;
  const [p1, p2, p3] = g.players.map((p) => p.id);
  g.nightChoices = {
    [at('wraith')]: { id: 'a', target: p1, target2: '', flag: true },
    [at('judge')]: { id: 'b', target: p1, target2: p3 },
    [at('tracker')]: { id: 'c', target: '', target2: '', pass: true },
  };
  assert.equal(row(g, 'wraith').sent, 'P1 · hidden');
  assert.equal(row(g, 'judge').sent, 'P1, P3');
  assert.equal(row(g, 'tracker').sent, 'Passed');
  assert.equal(row(g, 'watchman').sent, undefined);

  resolve(g, 'wraith', { target: p2, choiceId: 'a' });
  assert.equal(row(g, 'wraith').sent, undefined);
  assert.equal(row(g, 'wraith').result, 'P2');
  // The path is the game's, not the device's: a reload reads the same.
  assert.deepEqual(rows(savedGame(JSON.stringify(g))), rows(g));
});

void test('a plague that has struck and a Nightmare who has found a player stay on the path', () => {
  const g = night('celestialsPlus');
  const [p2, p3, p4] = ['P2', 'P3', 'P4'].map((n) => seat(g, n));
  g.night = 2;
  g.hms!.infected = { target: p2.id, by: '', night: 1 };
  p3.role = 'nightmare';
  p3.alive = false;
  g.hms!.nightmare = { player: p3.id, bound: '', used: false };
  const ahead = rows(g).map((t) => t.key);
  const nightmare = 'nightmare:' + p3.id;
  for (const key of ['plague', nightmare]) {
    while (current(g).key !== key)
      execute(
        g,
        host,
        { action: 'nightSkip', task: current(g).key, night: g.night },
        now,
      );
    execute(
      g,
      host,
      settled(
        g,
        { action: 'night', task: key, night: g.night, target: p4.id },
        now,
      ),
      now,
    );
  }
  // The rules no longer list them; the Storyteller still reads them in place.
  assert.ok(!tasks(g).some((t) => ['plague', nightmare].includes(t.key)));
  const through = ahead.slice(0, ahead.indexOf(nightmare) + 1);
  assert.deepEqual(
    rows(g)
      .filter((t) => t.done)
      .map((t) => t.key),
    through,
  );
  assert.deepEqual(
    [row(g, 'plague'), row(g, 'nightmare')].map((t) => [
      t.name,
      t.done,
      t.concerns,
    ]),
    [
      ['Plague · P2', true, [p2.id]],
      ['Nightmare · P3', true, [p3.id]],
    ],
  );
  assert.equal(row(g, 'plague').result, 'P2');
  assert.match(row(g, 'nightmare').result!, /^P4/);
});

void test('undoing a night task puts its lantern out and opens it again', () => {
  const g = night('celestialsPlus');
  const before = rows(g).map(({ key, done }) => [key, done]);
  const first = current(g);
  execute(
    g,
    host,
    {
      action: 'night',
      task: first.key,
      night: g.night,
      target: seat(g, 'P4').id,
    },
    now,
  );
  assert.equal(rows(g).find((t) => t.key === first.key)!.result, 'P4');
  execute(g, host, { action: 'undo' }, now);
  assert.equal(current(g).key, first.key);
  assert.equal(current(g).result, undefined);
  assert.deepEqual(
    rows(g).map(({ key, done }) => [key, done]),
    before,
  );
});

void test('what the path says reaches no player', () => {
  const g = night('horrorsPlus');
  resolve(g, 'doctor', { target: seat(g, 'P2').id });
  for (const p of g.players)
    assert.deepEqual(view(g, { id: p.id, host: false }, 1, now).tasks, []);
});
