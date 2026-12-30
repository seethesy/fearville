import test from 'node:test';
import assert from 'node:assert/strict';
import { type Curse, type Game } from '../lib/game/types.ts';
import { execute, tasks } from '../lib/game/engine.ts';
import { nextDeadline } from '../lib/game/engine/lifecycle.ts';
import { DEFAULT_CONFIG } from '../lib/rite/types.ts';
import { configureRite } from '../lib/rite/engine/setup.ts';
import { approveQuestions } from './end-day.ts';
import { enqueueDeath } from '../lib/game/rules/night.ts';
import { fearUntilDawn } from '../lib/game/rules/shared.ts';
import { view } from '../lib/game/view.ts';
import {
  P,
  clock,
  deaths,
  finishNight,
  game,
  host,
  lastMessage,
  later,
  toNight,
} from './celestials.ts';

// The Amaterasu skips a night: from the press by day to the dawn that follows.

const LINE = 'The night passes in a moment.';
const SAID = 'Your choice is recorded.';
const ROLES = [
  'astronaut',
  'amaterasu',
  'halo',
  'polestar',
  'priest',
  'eclipse',
  'astrophage',
  'dreameater',
];
const as = (g: Game, seat: number) => ({ id: P(g, seat).id, host: false });
const seen = (g: Game, seat: number) => view(g, as(g, seat), 1, clock);
const button = (g: Game, seat: number) =>
  seen(g, seat).controls.find((c) => c.action === 'amaterasu');
const skip = (g: Game, seat = 2) =>
  execute(g, as(g, seat), { action: 'amaterasu', confirm: true }, later());
const said = (g: Game) =>
  g.messages.filter((m) => m.to === 'all').map((m) => m.text);
const secret = (g: Game) => g.log.filter((l) => !l.public).map((l) => l.text);

/** Day 2 of a game with an Amaterasu in seat 2. */
function dayTwo(
  roles = ROLES,
  curses: Record<number, Curse> = {},
  fractured = '',
  prepare?: (g: Game) => void,
) {
  const g = game(roles, curses, fractured, prepare);
  finishNight(g);
  toNight(g);
  finishNight(g);
  assert.equal(g.day, 2);
  return g;
}
/** The day ends with this player executed, or nobody. */
function endDay(g: Game, executed?: number) {
  execute(
    g,
    host,
    { action: 'overridePhase', phase: 'dayReview', reason: 'testing' },
    later(),
  );
  execute(
    g,
    host,
    executed
      ? {
          action: 'execute',
          target: P(g, executed).id,
          override: true,
          reason: 'testing',
        }
      : { action: 'noExecution' },
    later(),
  );
  while (g.hms!.deathQueue.length) deaths(g);
  return () => execute(g, host, { action: 'finishDay' }, later());
}

void test('a skipped night: nobody chooses, visits or dies, and Day 3 begins at once', () => {
  const g = dayTwo();
  assert.equal(skip(g), SAID);
  assert.equal(lastMessage(g, 2), SAID);
  assert.equal(button(g, 2), undefined);
  const { visits } = g.hms!;
  endDay(g)();
  assert.deepEqual([g.night, g.day, g.phase], [3, 3, 'discovery']);
  assert.deepEqual(g.nightChoiceTasks, []);
  assert.deepEqual(g.nightChoices, {});
  assert.deepEqual(g.hms!.visits, visits);
  assert.ok(g.players.every((p) => p.alive && p.publicAlive));
  assert.equal(said(g).at(-1), LINE);
  assert.ok(g.log.some((l) => l.public && l.text === LINE));
  assert.ok(secret(g).includes('P2 (Amaterasu) skips night 3.'));
  for (const p of g.players) {
    const mine = view(g, { id: p.id, host: false }, 1, clock);
    assert.deepEqual(mine.dawnAnnouncement?.names, []);
    assert.equal(mine.dawnAnnouncement?.skipped, true);
    assert.doesNotMatch(
      JSON.stringify([mine.dawnAnnouncement, mine.messages.at(-1)?.text]),
      /P2|Amaterasu/,
    );
  }
  // The day runs like any other, and the next night is played.
  execute(g, host, { action: 'advance' }, later());
  assert.equal(g.phase, 'discussion');
  toNight(g);
  assert.equal(g.night, 4);
  assert.ok(tasks(g).some((t) => !t.done));
  finishNight(g);
  assert.equal(g.dawnAnnouncement!.skipped, undefined);
});

void test('the table wakes for the new day, not for a night choice', () => {
  const g = dayTwo();
  skip(g);
  endDay(g)();
  assert.equal(nextDeadline(g), null, 'the Storyteller ends Discovery');
  assert.equal(g.deadline, clock + g.timers.discovery * 1000);
});

void test('anybody the ability is not theirs, is dead or has used it is refused', () => {
  const g = dayTwo();
  assert.throws(() => skip(g, 3), /You cannot skip the night/);
  assert.throws(
    () => execute(g, as(g, 2), { action: 'amaterasu' }, later()),
    /Confirm that you want to skip tonight/,
  );
  assert.throws(
    () => execute(g, host, { action: 'amaterasu', confirm: true }, later()),
    /Only the player can skip the night/,
  );
  assert.equal(P(g, 2).used, false, 'a refusal costs nothing');
  skip(g);
  assert.throws(() => skip(g), /You cannot skip the night/);

  const dead = dayTwo();
  P(dead, 2).alive = false;
  assert.equal(button(dead, 2), undefined);
  assert.throws(() => skip(dead), /You cannot skip the night/);

  const night = game(ROLES);
  assert.equal(button(night, 2), undefined);
  assert.throws(
    () => skip(night),
    /You can only skip the night during the day/,
  );
});

void test('a Night Rite reward gives the ability back', () => {
  const g = dayTwo();
  skip(g);
  endDay(g)();
  assert.equal(button(g, 2), undefined);
  P(g, 2).used = false;
  assert.ok(button(g, 2));
});

void test('the skip can be chosen in every part of the day, and holds when the Amaterasu is executed', () => {
  for (const phase of ['discovery', 'discussion', 'nomination', 'dayReview']) {
    const g = dayTwo();
    execute(
      g,
      host,
      { action: 'overridePhase', phase, reason: 'testing' },
      later(),
    );
    assert.ok(button(g, 2), phase);
    skip(g);
    endDay(g, 2)();
    assert.equal(P(g, 2).alive, false);
    assert.deepEqual([g.night, g.phase], [3, 'discovery'], phase);
    assert.deepEqual(g.dawnAnnouncement!.names, [], 'an execution is not news');
    assert.equal(g.execution, '');
  }
});

void test('an impaired Amaterasu spends the ability and the night is played', () => {
  for (const [why, curses, prepare] of [
    ['but is Drunk', { 1: 'drunk' }, () => {}],
    ['but is feared', {}, (g: Game) => fearUntilDawn(g, P(g, 2), 3)],
  ] as const) {
    const g = dayTwo(ROLES, curses);
    prepare(g);
    assert.equal(skip(g), SAID);
    assert.equal(lastMessage(g, 2), SAID);
    assert.equal(button(g, 2), undefined);
    assert.ok(
      secret(g).includes(`P2 is the Amaterasu ${why}. Night 3 goes ahead.`),
    );
    assert.ok(
      !view(g, host, 1, clock).hints.some((h) => /skipped/.test(h)),
      'the Storyteller prepares the night as usual',
    );
    toNight(g);
    assert.equal(g.night, 3);
    assert.ok(!said(g).includes(LINE));
  }
});

void test('before the night only the Amaterasu and the Storyteller see a difference', () => {
  const g = dayTwo();
  const others = g.players.map((p) => p.seat).filter((seat) => seat !== 2);
  const before = others.map((seat) => JSON.stringify(seen(g, seat)));
  const at = clock;
  execute(g, as(g, 2), { action: 'amaterasu', confirm: true }, at);
  assert.deepEqual(
    others.map((seat) => JSON.stringify(seen(g, seat))),
    before,
  );
  const [hint] = view(g, host, 1, clock).hints.filter((h) => /skip/.test(h));
  assert.equal(
    hint,
    'Night 3 will be skipped, so you need not pick anything for it.',
  );
});

void test('nothing is asked of the Storyteller for a skipped night', () => {
  const roles = [...ROLES];
  roles[2] = 'oracle';
  const g = dayTwo(roles, { 3: 'fractured' }, 'comet', (t) => {
    P(t, 4).fracturedNext = 'comet';
  });
  assert.equal(g.hms!.dayRoles![P(g, 4).id], 'polestar');
  const start = () => {
    const end = endDay(g);
    return {
      end,
      control: view(g, host, 1, clock).controls.find(
        (c) => c.action === 'finishDay',
      )!,
    };
  };
  const asked = start();
  assert.match(asked.control.reason ?? '', /Oracle/);
  assert.ok(asked.control.fields.some((f) => f.key.startsWith('fractured_')));
  assert.throws(asked.end, /Pick tonight’s role/);

  skip(g);
  const { control } = { control: view(g, host, 1, clock) };
  const go = control.controls.find((c) => c.action === 'finishDay')!;
  assert.equal(go.title, 'Start day 3');
  assert.equal(go.description, 'Night 3 is skipped, so dawn comes at once.');
  assert.ok(!go.reason);
  assert.ok(!go.fields.some((f) => f.key.startsWith('fractured_')));
  assert.deepEqual(control.oracleSheets, []);
  execute(g, host, { action: 'finishDay' }, later());
  assert.equal(g.day, 3);
  assert.equal(
    g.hms!.dayRoles![P(g, 4).id],
    'polestar',
    'a Fractured player keeps the role of the last night played',
  );
});

void test('what was tied to the skipped night happens on the next one', () => {
  const roles = [...ROLES];
  roles[2] = 'oracle';
  const g = dayTwo(roles);
  toNight(g);
  finishNight(g);
  const oracle = P(g, 3);
  const start = endDay(g);
  approveQuestions(g, later());
  const s = g.hms!;
  const { questions } = s.oracle![oracle.id].next!;
  fearUntilDawn(g, P(g, 4), 4);
  s.infected = { target: P(g, 5).id, by: P(g, 8).id, night: 3 };
  const last = structuredClone(s.lastNight);
  skip(g);
  start();
  assert.equal(s.oracle![oracle.id].next!.night, 5);
  assert.deepEqual(s.fearUntilDawn, [{ player: P(g, 4).id, night: 5 }]);
  assert.equal(P(g, 4).poisoned, true);
  assert.equal(s.infected.night, 4);
  assert.deepEqual(
    s.lastNight,
    last,
    '“last night” is the last night that was played',
  );
  toNight(g);
  assert.deepEqual(s.oracle![oracle.id].tonight!.questions, questions);
  assert.ok(tasks(g).some((t) => t.key.startsWith('plague')));
});

void test('fear from the last night ends as the skipped night begins', () => {
  const g = dayTwo();
  P(g, 3).poisoned = true;
  P(g, 3).poisonUntil = 3;
  skip(g);
  endDay(g)();
  assert.equal(P(g, 3).poisoned, false);
  assert.equal(P(g, 3).poisonUntil, undefined);
});

void test('a player due back at the next dawn returns at this one', () => {
  const g = dayTwo();
  const back = P(g, 1);
  back.alive = back.publicAlive = false;
  g.hms!.dawnChanges.push({
    id: 'back',
    by: P(g, 5).id,
    kind: 'revive',
    player: back.id,
    role: 'astronaut',
  });
  skip(g);
  endDay(g)();
  assert.equal(back.alive, true);
  assert.equal(back.publicAlive, true);
  assert.match(lastMessage(g, 1), /You have returned to life/);
  assert.deepEqual(
    g.hms!.revived!.map((r) => r.player),
    [back.id],
  );
});

void test('the fear a Solar Eclipse left ends with its player, on a skipped night too', () => {
  const g = dayTwo([...ROLES.slice(0, 7), 'solareclipse']);
  const victim = P(g, 1);
  // Visited in the night, and killed first by something else in Discovery.
  g.hms!.eclipsed = [{ player: victim.id, night: 2 }];
  fearUntilDawn(g, victim, 3);
  victim.poisoned = true;
  enqueueDeath(g, victim.id, 'testing', { ready: true, night: false });
  while (g.hms!.deathQueue.length) deaths(g);
  g.hms!.dawnChanges.push({
    id: 'back',
    kind: 'revive',
    player: victim.id,
    role: victim.role,
    by: P(g, 5).id,
  });
  skip(g);
  endDay(g)();
  assert.deepEqual([g.night, victim.alive, victim.poisoned], [3, true, false]);
  assert.equal(g.hms!.fearUntilDawn, undefined);
});

void test('the day an Astrophage ends early leads into the skipped night too', () => {
  const g = dayTwo();
  skip(g);
  execute(g, as(g, 7), { action: 'astrophage', confirm: true }, later());
  assert.equal(g.phase, 'dayReview');
  endDay(g)();
  assert.deepEqual([g.night, g.day, g.phase], [3, 3, 'discovery']);
  assert.deepEqual(said(g).slice(-2), ['The day ends early.', LINE]);
});

void test('no Night Rite opens or is settled on a skipped night', () => {
  const g = dayTwo(ROLES, {}, '', (t) =>
    configureRite(t, {
      action: 'configureRite',
      config: { ...DEFAULT_CONFIG, enabled: false },
    }),
  );
  g.rite!.config.enabled = true;
  Object.assign(g.rite!, { status: 'open', resolvedNight: 2, infoNight: 3 });
  const before = structuredClone(g.rite);
  skip(g);
  endDay(g)();
  assert.deepEqual(g.rite, { ...before, infoNight: 4 });
});

void test('undo takes back the skip before the night, and the skipped night after it', () => {
  const g = dayTwo();
  skip(g);
  execute(g, host, { action: 'undo' }, later());
  assert.ok(button(g, 2));
  assert.equal(g.hms!.skipNight, undefined);
  assert.equal(P(g, 2).used, false);

  skip(g);
  endDay(g)();
  assert.equal(g.day, 3);
  execute(g, host, { action: 'undo' }, later());
  assert.deepEqual([g.night, g.day, g.phase], [2, 2, 'dayReview']);
  assert.equal(g.hms!.skipNight, 3);
  execute(g, host, { action: 'finishDay' }, later());
  assert.deepEqual([g.night, g.day, g.phase], [3, 3, 'discovery']);
});

void test('a Gravedigger can take the ability over', () => {
  const roles = [...ROLES];
  roles[0] = 'gravedigger';
  const g = dayTwo(roles);
  P(g, 2).alive = P(g, 2).publicAlive = false;
  assert.equal(button(g, 1), undefined);
  P(g, 1).copy = { role: 'amaterasu', from: P(g, 2).id };
  assert.ok(button(g, 1));
  skip(g, 1);
  assert.equal(P(g, 2).used, true, 'its one use is shared');
  assert.equal(button(g, 1), undefined);
  endDay(g)();
  assert.equal(g.day, 3);
});
