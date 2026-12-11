// FEAR-39: the Mayor (Plus only) learns three Villager roles on night 1: two
// held by Good players in play and one Horror mask, in an order that never
// shows which one is the mask.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame,
  newPlayer,
  role,
  scriptRoles,
  type Game,
} from '../lib/game/types.ts';
import { execute, tasks } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { roleTips } from '../lib/game/role-tips.ts';
import { REFRESH_INFO } from '../lib/rite/engine/actions.ts';

const host = { id: 'host', host: true };
let clock = 0;
// Night tasks wait for the night-choice timer.
const later = (g?: Game) =>
  (clock = Math.max(clock, g?.nightChoiceDeadline ?? 0) + 1000);
const MASKS = {
  bluff1: 'mortician',
  bluff2: 'hoflibrarian',
  bluff3: 'vigilante',
};

// Seat n is P<n>: Mayor 1, Doctor 2, Watchman 3, Judge 4, Hunter 5,
// Basilisk 6, Monster 7, Teacher 8.
function mayorGame(setup: (g: Game) => void = () => {}) {
  clock = 0;
  const g = newGame('MAY', 'Host');
  g.script = 'horrorsPlus';
  g.players = [
    'mayor',
    'doctor',
    'watchman',
    'judge',
    'hunter',
    'basilisk',
    'monster',
    'teacher',
  ].map((r, i) => ({ ...newPlayer('P' + (i + 1), i + 1), role: r, shown: r }));
  setup(g);
  execute(g, host, { action: 'start', override: true, ...MASKS }, later());
  return g;
}
const P = (g: Game, n: number) => g.players[n - 1];
const form = (g: Game) =>
  view(g, host, 1, clock).controls.find((c) => c.action === 'night')!;
// Confirms night tasks with the form's defaults until the Mayor's is next.
function toMayor(g: Game) {
  for (let i = 0; i < 20; i++) {
    const t = tasks(g).find((t) => !t.done)!;
    if (t.role === 'mayor') return t;
    const base = Object.fromEntries(
      form(g).fields.map((f) => [f.key, f.value ?? '']),
    );
    // Nobody visits the Mayor, so a Basilisk never fears them here.
    const others = g.players.filter(
      (p) => p.id !== t.player && p.role !== 'mayor',
    );
    if ('target' in base && !base.target) base.target = others[0].id;
    if ('target2' in base && !base.target2) base.target2 = others[1].id;
    execute(g, host, { ...base, action: 'night', task: t.key }, later(g));
  }
  throw new Error('no Mayor task');
}
const mayorSays = (g: Game) =>
  g.messages.filter((m) => m.to === P(g, 1).id).at(-1)!.text;
function tell(g: Game, picks: Record<string, unknown>) {
  const t = toMayor(g);
  return execute(g, host, { action: 'night', task: t.key, ...picks }, later(g));
}

void test('AC3: on night 1 the Mayor learns two Good roles and one Horror mask, sorted so the mask is hidden', () => {
  const g = mayorGame();
  const order = tasks(g).map((t) => t.role);
  assert.ok(order.indexOf('mayor') > order.indexOf('teacher'));
  toMayor(g);
  // The Storyteller form offers the three picks with suggested outcomes.
  const fields = form(g).fields;
  const value = (k: string) => fields.find((f) => f.key === k)?.value;
  assert.deepEqual(['good1', 'good2', 'mask'].map(value), [
    'doctor',
    'watchman',
    'mortician',
  ]);
  assert.ok(fields.every((f) => !['target', 'target2'].includes(f.key)));
  const out = tell(g, {
    good1: 'watchman',
    good2: 'doctor',
    mask: 'mortician',
  });
  const text =
    'Your three Villager roles: Doctor, Mortician and Watchman. Two belong to Good players, and one is a Horror mask.';
  assert.equal(mayorSays(g), text);
  assert.match(out, /Send privately to P1/);
  // The order follows the names, not which field held the mask.
  for (const picks of [
    { good1: 'doctor', good2: 'watchman', mask: 'mortician' },
    { good1: 'watchman', good2: 'doctor', mask: 'mortician' },
  ]) {
    const h = mayorGame();
    tell(h, picks);
    assert.equal(mayorSays(h), text);
  }
  const h = mayorGame();
  tell(h, { good1: 'teacher', good2: 'doctor', mask: 'vigilante' });
  assert.match(mayorSays(h), /Doctor, Teacher and Vigilante\./);
  // Only the Storyteller's private log names the mask.
  assert.ok(
    h.log.some(
      (l) =>
        !l.public && /Mayor learns .*\(Horror mask: Vigilante\)/.test(l.text),
    ),
  );
  assert.ok(!h.log.some((l) => l.public && /Horror mask/.test(l.text)));
});

void test('AC3: the Storyteller’s picks are validated', () => {
  const cases: [Record<string, unknown>, RegExp][] = [
    [
      { good1: 'doctor', good2: 'doctor', mask: 'mortician' },
      /three different/,
    ],
    [
      { good1: 'doctor', good2: 'basilisk', mask: 'mortician' },
      /three Villager roles/,
    ],
    [{ good1: 'doctor', good2: '', mask: 'mortician' }, /three Villager roles/],
    // Not held by a Good player in play (a mask, or the Mayor's own role).
    [
      { good1: 'doctor', good2: 'hoflibrarian', mask: 'mortician' },
      /held by Good players/,
    ],
    [
      { good1: 'doctor', good2: 'mayor', mask: 'mortician' },
      /held by Good players/,
    ],
    // The mask must be one of the Horror's masks.
    [{ good1: 'doctor', good2: 'watchman', mask: 'judge' }, /Horror’s masks/],
    [
      { good1: 'doctor', good2: 'watchman', mask: 'detective' },
      /Horror’s masks/,
    ],
  ];
  for (const [picks, error] of cases) {
    const g = mayorGame();
    const t = toMayor(g);
    assert.throws(
      () =>
        execute(g, host, { action: 'night', task: t.key, ...picks }, later(g)),
      error,
    );
    // A Storyteller override still allows a rules call.
    if (!/three/.test(error.source))
      execute(
        g,
        host,
        { action: 'night', task: t.key, ...picks, override: true },
        later(g),
      );
  }
});

void test('AC3: Sinful and Drunk Villagers still count as Good; an impaired Mayor may be told anything', () => {
  const g = mayorGame((g) => {
    P(g, 2).curse = 'sinful';
    P(g, 3).curse = 'drunk';
  });
  tell(g, { good1: 'doctor', good2: 'watchman', mask: 'hoflibrarian' });
  assert.match(mayorSays(g), /Doctor, Librarian and Watchman\./);
  const drunk = mayorGame((g) => {
    P(g, 1).curse = 'drunk';
  });
  tell(drunk, { good1: 'detective', good2: 'mortician', mask: 'judge' });
  assert.match(mayorSays(drunk), /Detective, Judge and Mortician\./);
});

void test('AC4: the Mayor is Plus only, refreshed by the Night Rite, with tips and an icon', () => {
  assert.equal(role('mayor')?.plus, true);
  assert.equal(role('mayor')?.team, 'townsfolk');
  assert.equal(
    role('mayor')?.description,
    'At the start of the game, learn 3 Villager roles. 2 belong to Good players, and 1 is a Horror mask.',
  );
  assert.ok(!scriptRoles('horrors').some((r) => r.id === 'mayor'));
  assert.ok(scriptRoles('horrorsPlus').some((r) => r.id === 'mayor'));
  assert.ok(REFRESH_INFO.horrors.includes('mayor'));
  // AC5: the tips show in the rules reference and the Game Flow tips list.
  const tips = roleTips('horrorsPlus', 'mayor');
  assert.equal(tips.length, 3);
  assert.match(tips[0], /one is a Horror mask/);
  assert.match(tips[2], /Night Rite/);
});
