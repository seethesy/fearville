import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame,
  newPlayer,
  type Curse,
  type Game,
} from '../lib/game/types.ts';
import { execute, tasks, setupIssues } from '../lib/game/engine.ts';
import { pendingDeath } from '../lib/game/hms.ts';
import { enqueueDeath } from '../lib/game/rules/night.ts';
import { removeMember } from '../lib/game/membership.ts';
import { settledFields } from '../lib/game/rules/settled.ts';
import { holdsClaim } from '../lib/game/rules/claims.ts';
import { view } from '../lib/game/view.ts';
import {
  P,
  after,
  choose,
  clock,
  deaths,
  finishNight,
  game,
  host,
  lastMessage,
  later,
  resolve,
  step,
  toNight,
} from './celestials.ts';

// The Star-crossed: seat 1, whose lover sits in seat 2 unless a test says so.

const TABLE = [
  'starcrossed',
  'halo',
  'astronaut',
  'polestar',
  'insomniac',
  'gravedigger',
  'astrophage',
  'grimreaper',
];
const table = (
  lover = 2,
  curses: Record<number, Curse> = {},
  prepare?: (g: Game) => void,
) =>
  game(TABLE, curses, curses[0] === 'fractured' ? 'comet' : '', (g) => {
    P(g, 1).charge = P(g, lover).id;
    prepare?.(g);
  });
const seat = (g: Game, n: number) => ({ id: P(g, n).id, host: false });
const said = (g: Game, n: number) =>
  g.messages.filter((m) => m.to === P(g, n).id).map((m) => m.text);
const publicLines = (g: Game) =>
  g.log.filter((l) => l.public).map((l) => l.text);
/** A death by day, settled as the rules suggest. */
function dies(g: Game, n: number, cause = 'Vengeful') {
  enqueueDeath(g, P(g, n).id, cause, { ready: true, night: false });
  deaths(g);
}
/** Night 2, with these deaths queued in this order. */
function killed(g: Game, ...seats: number[]) {
  for (const n of seats)
    enqueueDeath(g, P(g, n).id, 'Dreameater', { night: true, ready: false });
  finishNight(g);
}

void test('the game waits for a lover, who is another Villager', () => {
  const g = newGame('HMS', 'Host');
  g.script = 'celestialsPlus';
  g.players = TABLE.map((r, i) => ({
    ...newPlayer('P' + (i + 1), i + 1),
    role: r,
    shown: r,
  }));
  const field = view(g, host, 1, 1)
    .controls.find((c) => c.action === 'saveSetup')!
    .fields.find((f) => f.key === 'charge_' + P(g, 1).id)!;
  assert.equal(field.required, true);
  assert.equal(field.value, '', 'nobody is filled in');
  assert.deepEqual(
    field.options!.filter((o) => !o.disabled).map((o) => o.value),
    [2, 3, 4, 5, 6].map((n) => P(g, n).id),
  );
  assert.match(
    field.options!.find((o) => o.value === P(g, 7).id)!.reason!,
    /The Star-crossed’s lover is a Villager\. P7 is a Haunt\./,
  );
  assert.ok(
    setupIssues(g).includes('Choose a lover for P1 (Star-crossed).'),
    setupIssues(g).join('\n'),
  );
  const pick = (n: number) =>
    execute(
      g,
      host,
      { action: 'saveSetup', ['charge_' + P(g, 1).id]: P(g, n).id },
      later(),
    );
  assert.throws(() => pick(7), /lover is a Villager/);
  assert.throws(() => pick(1), /can’t be their own lover/);
  assert.throws(
    () => execute(g, host, { action: 'start', override: true }, later()),
    /P1’s Star-crossed lover/,
  );
  pick(2);
  assert.ok(!setupIssues(g).some((i) => /lover/.test(i)));
});

void test('they learn who the lover is, and the lover never does', () => {
  const g = table();
  const before = JSON.stringify(view(g, seat(g, 2), 1, clock));
  assert.ok(!/lover|starcrossed|star-crossed/i.test(before));
  finishNight(g);
  assert.equal(
    said(g, 1).at(-1),
    'Your lover is P2, the Halo. You can’t die until they do.',
  );
  assert.deepEqual(view(g, seat(g, 1), 1, clock).character!.told, [
    'Your lover is P2, the Halo. You can’t die until they do.',
  ]);
  for (let n = 2; n <= 8; n++)
    assert.ok(
      !/lover|starcrossed|star-crossed/i.test(
        JSON.stringify(view(g, seat(g, n), 1, clock)),
      ),
      `P${n}`,
    );
  toNight(g);
  assert.ok(!tasks(g).some((t) => t.role === 'starcrossed'), 'told once');
});
void test('nothing kills them while the lover lives', () => {
  const g = table();
  finishNight(g);
  for (const cause of ['Vengeful', 'reaped', 'Solar Eclipse', 'Vigilante']) {
    dies(g, 1, cause);
    assert.equal(P(g, 1).alive, true, cause);
  }
  toNight(g, 1);
  assert.equal(P(g, 1).alive, true, 'an execution');
  assert.ok(publicLines(g).includes('P1 is executed.'));
  assert.ok(!publicLines(g).some((l) => /lover|P1 died/.test(l)));
  killed(g, 1);
  assert.equal(P(g, 1).alive, true, 'the night');
});
void test('after the lover they can be killed', () => {
  const g = table();
  finishNight(g);
  toNight(g, 2);
  assert.equal(P(g, 2).alive, false);
  killed(g, 1);
  assert.equal(P(g, 1).alive, false);
});
void test('of both in one night only the lover dies, in either order', () => {
  for (const both of [
    [1, 2],
    [2, 1],
  ]) {
    const g = table();
    finishNight(g);
    toNight(g);
    killed(g, ...both);
    assert.deepEqual(
      [P(g, 1).alive, P(g, 2).alive],
      [true, false],
      both.join(),
    );
    // The next night nothing keeps them.
    toNight(g);
    killed(g, 1);
    assert.equal(P(g, 1).alive, false);
  }
});
void test('a reap of both is judged as things stood before it', () => {
  for (const lover of [2, 5]) {
    const g = table(lover);
    finishNight(g);
    P(g, 1).marked = P(g, lover).marked = true;
    execute(g, seat(g, 8), { action: 'reap', confirm: true }, later());
    while (pendingDeath(g)) deaths(g);
    assert.deepEqual([P(g, 1).alive, P(g, lover).alive], [true, false]);
    dies(g, 1);
    assert.equal(P(g, 1).alive, false, 'nothing is left to keep them');
  }
});
void test('a revived lover protects nobody again', () => {
  const g = table();
  finishNight(g);
  toNight(g, 2);
  finishNight(g);
  Object.assign(P(g, 2), { alive: true, publicAlive: true });
  dies(g, 1);
  assert.equal(P(g, 1).alive, false);
});

void test('they gain the Halo’s choice from the next night', () => {
  const g = table();
  finishNight(g);
  toNight(g, 2);
  assert.ok(!tasks(g).some((t) => t.key === 'halo:' + P(g, 1).id));
  finishNight(g);
  assert.match(
    lastMessage(g, 1),
    /^Your lover has died\. You gain the Halo ability for the rest of the game\. You are still the Star-crossed\./,
  );
  toNight(g);
  choose(g, 1, { target: P(g, 3).id });
  while (tasks(g).find((t) => !t.done)!.role !== 'halo') step(g);
  resolve(g);
  assert.match(lastMessage(g, 1), /of P3’s living neighbors/);
});
void test('a day ability works through them, and a spent one stays spent', () => {
  for (const used of [false, true]) {
    const g = table(4);
    finishNight(g);
    P(g, 4).used = used;
    toNight(g, 4);
    finishNight(g);
    assert.equal(holdsClaim(g, P(g, 1), 'polestar'), !used);
  }
});
void test('an ability that can’t be passed on leaves nothing, and they hear it', () => {
  const g = table(3);
  finishNight(g);
  toNight(g, 3);
  assert.ok(!said(g, 1).some((m) => /gain nothing/.test(m)), 'not before dawn');
  finishNight(g);
  assert.equal(
    lastMessage(g, 1),
    'Your lover has died. Their ability can’t be passed on. You gain nothing.',
  );
  assert.equal(P(g, 1).copy, undefined);
  toNight(g);
  finishNight(g);
  assert.equal(
    said(g, 1).filter((m) => /gain nothing/.test(m)).length,
    1,
    'once',
  );
});
void test('a lover who leaves the table counts as having died', () => {
  const g = table();
  finishNight(g);
  removeMember(g, host, P(g, 2).id, later());
  dies(g, 1);
  assert.equal(P(g, 1).alive, false);
  const h = table();
  finishNight(h);
  removeMember(h, host, P(h, 2).id, later());
  toNight(h);
  finishNight(h);
  assert.deepEqual(P(h, 1).copy, { role: 'halo', from: P(h, 2).id });
});

void test('a Drunk one is told what the Storyteller says, and dies like anyone', () => {
  const g = table(2, { 0: 'drunk' });
  while (tasks(g).find((t) => !t.done)!.role !== 'starcrossed') step(g);
  const t = tasks(g).find((t) => !t.done)!;
  const send = (c: Record<string, unknown>) =>
    execute(
      g,
      host,
      { action: 'night', task: t.key, poisonAcknowledged: true, ...c },
      after(g),
    );
  assert.throws(() => send({}), /Choose what to tell them/);
  assert.throws(() => send({ lover: P(g, 5).id }), /Choose what to tell them/);
  assert.equal(settledFields(g, t), null);
  send({ lover: P(g, 5).id, reveal: 'oracle' });
  assert.equal(
    lastMessage(g, 1),
    'Your lover is P5, the Oracle. You can’t die until they do.',
  );
  finishNight(g);
  toNight(g, 1);
  assert.equal(P(g, 1).alive, false);
});
void test('one who is feared as the lover dies gains nothing', () => {
  const g = table();
  finishNight(g);
  P(g, 1).poisoned = true;
  dies(g, 2);
  const before = said(g, 1).length;
  toNight(g);
  finishNight(g);
  assert.equal(P(g, 1).copy, undefined);
  assert.ok(
    !said(g, 1)
      .slice(before)
      .some((m) => /lover|gain/.test(m)),
  );
});
void test('an Amnesiac hears only names', () => {
  const g = table(3, { 0: 'amnesiac' });
  finishNight(g);
  assert.equal(said(g, 1).at(-1), 'P3, Astronaut');
  toNight(g, 3);
  finishNight(g);
  assert.equal(lastMessage(g, 1), 'You gain nothing.');
  const h = table(2, { 0: 'amnesiac' });
  finishNight(h);
  toNight(h, 2);
  finishNight(h);
  assert.ok(!/lover|Halo|Star-crossed/.test(lastMessage(h, 1)));
});
void test('a Fractured one is kept only while they have the role', () => {
  const g = table(2, { 0: 'fractured' }, (g) => {
    P(g, 1).fracturedNext = 'comet';
  });
  assert.ok(!tasks(g).some((t) => t.role === 'starcrossed'));
  while (tasks(g).some((t) => !t.done))
    if (tasks(g).find((t) => !t.done)!.role === 'fractured')
      resolve(g, { role: 'comet' });
    else step(g);
  execute(g, host, { action: 'dawn' }, after(g));
  // Given the role on the second night, they learn their lover then.
  toNight(g);
  assert.ok(tasks(g).some((t) => t.role === 'starcrossed'));
  finishNight(g);
  assert.ok(
    said(g, 1).some((m) => m.startsWith('Your lover is P2, the Halo.')),
  );
  dies(g, 1);
  assert.equal(P(g, 1).alive, true);
});
