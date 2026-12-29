// The Medium (Plus only) visits a dead player every night. Until the
// end of the next day, that player can use their ability as if they were
// alive; they stay dead in every other way.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame,
  newPlayer,
  role,
  scriptRoles,
  HOF_OTHER,
  type Game,
} from '../lib/game/types.ts';
import { execute, tasks, nightChoiceTask } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { pendingDeath } from '../lib/game/hms.ts';
import { isWoken } from '../lib/game/hof.ts';
import { roleTips } from '../lib/game/role-tips.ts';
import { fillRequiredPicks } from './setup-picks.ts';
import { settled } from './night-answer.ts';

const host = { id: 'host', host: true };
let clock = 0;
const later = () => (clock += 1000);
const after = (g: Game) =>
  (clock = Math.max(clock, g.nightChoiceDeadline ?? 0) + 1000);

// Seat n is P<n>.
const ROSTER = [
  'hofmedium', // 1
  'doctor', // 2
  'vigilante', // 3
  'basilisk', // 4
  'monster', // 5
  'watchman', // 6
  'judge', // 7
  'hunter', // 8
  'hoflibrarian', // 9
];
function game(roles = ROSTER) {
  clock = 0;
  const g = newGame('MED', 'Host');
  g.script = 'horrorsPlus';
  g.players = roles.map((r, i) => ({
    ...newPlayer('P' + (i + 1), i + 1),
    role: r,
    shown: r,
  }));
  g.bluffs = [];
  // The override never skips a required pick.
  fillRequiredPicks(g);
  execute(g, host, { action: 'start', override: true }, later());
  return g;
}
const P = (g: Game, n: number) => g.players[n - 1];
const as = (g: Game, n: number) => ({ id: P(g, n).id, host: false });
const said = (g: Game, n: number) =>
  g.messages.filter((m) => m.to === P(g, n).id).map((m) => m.text);
function choose(g: Game, seat: number, c: Record<string, unknown>) {
  const t = nightChoiceTask(g, P(g, seat).id);
  assert.ok(t, `seat ${seat} has a night choice`);
  return execute(
    g,
    as(g, seat),
    { action: 'nightChoice', task: t.key, round: t.round, ...c },
    clock,
  );
}
const form = (g: Game) =>
  view(g, host, 1, clock).controls.find((x) => x.action === 'night')!;
// Confirms the current night task with the form's defaults plus overrides.
function resolve(g: Game, c: Record<string, unknown> = {}) {
  const t = tasks(g).find((t) => !t.done)!;
  const base: Record<string, unknown> = Object.fromEntries(
    form(g).fields.map((f) => [f.key, f.value ?? '']),
  );
  const others = g.players.filter((p) => p.alive && p.id !== t.player);
  ['target', 'target2'].forEach((k, i) => {
    if (k in base && !base[k] && !c[k])
      base[k] =
        t.role === 'mortician' ? g.hms!.nightStartDead[0] : others[i].id;
  });
  return execute(
    g,
    host,
    settled(
      g,
      {
        ...base,
        choiceId: g.nightChoices?.[t.key]?.id ?? '',
        ...c,
        action: 'night',
        task: t.key,
      },
      clock,
    ),
    after(g),
  );
}
function settle(g: Game, c: Record<string, unknown> = {}) {
  for (let d = pendingDeath(g); d; d = pendingDeath(g)) {
    const control = view(g, host, 1, clock).controls.find(
      (x) => x.action === 'resolveDeath',
    )!;
    const base = Object.fromEntries(
      control.fields.map((f) => [f.key, f.value ?? '']),
    );
    execute(
      g,
      host,
      { ...base, ...c, action: 'resolveDeath', death: d.id },
      later(),
    );
  }
}
const SKIP = [
  'hofmedium',
  'monster',
  'basilisk',
  'doctor',
  'mortician',
  'vigilante',
];
// Runs the rest of the night; tasks nobody chose are skipped.
function runNight(g: Game, deaths: Record<string, unknown> = {}) {
  for (let i = 0; i < 40; i++) {
    settle(g, deaths);
    const t = tasks(g).find((t) => !t.done);
    if (!t) break;
    if (SKIP.includes(t.role) && !g.nightChoices?.[t.key])
      execute(g, host, { action: 'nightSkip' }, after(g));
    else resolve(g);
  }
  settle(g, deaths);
}
function dawn(g: Game) {
  runNight(g);
  execute(g, host, { action: 'dawn' }, later());
}
function toNight(g: Game) {
  g.phase = 'dayReview';
  execute(g, host, { action: 'finishDay' }, later());
}
// Kills a player by day, so they are dead at the start of the next night.
function kill(g: Game, seat: number) {
  P(g, seat).alive = false;
  P(g, seat).publicAlive = false;
}
// Night 1 and day 1 pass; the given seats die by day; night 2 begins.
function night2(g: Game, dead: number[]) {
  dawn(g);
  for (const seat of dead) kill(g, seat);
  toNight(g);
}
// The Medium chooses this target, who wakes at once.
function wake(g: Game, seat: number) {
  choose(g, 1, { target: P(g, seat).id });
}
// The same, and the Medium's step (the first of tonight's) is resolved.
function visit(g: Game, seat: number) {
  wake(g, seat);
  const t = tasks(g).find((t) => !t.done)!;
  assert.equal(t.role, 'hofmedium', 'the Medium acts first');
  return resolve(g);
}

void test('the Medium acts before every role it could wake, from night 2', () => {
  assert.ok(HOF_OTHER.indexOf('hofmedium') < HOF_OTHER.indexOf('basilisk'));
  const g = game();
  assert.ok(!tasks(g).some((t) => t.role === 'hofmedium'), 'not on night 1');
  night2(g, [2]);
  const order = tasks(g).map((t) => t.role);
  assert.equal(order[0], 'hofmedium');
  // The prompt offers only dead players.
  const prompt = view(g, as(g, 1), 1, clock).nightChoice!;
  assert.match(prompt.label, /Choose a dead player to wake/);
  assert.deepEqual(
    prompt.options.filter((o) => o.eligible).map((o) => o.id),
    [P(g, 2).id],
  );
});

void test('a dead Doctor visited by the Medium is prompted in the Doctor’s slot that night, and their save works', () => {
  const g = game();
  night2(g, [2]);
  assert.equal(nightChoiceTask(g, P(g, 2).id), null, 'dead: no prompt yet');
  assert.ok(!tasks(g).some((t) => t.role === 'doctor'));
  choose(g, 5, { target: P(g, 7).id }); // the Monster attacks the Judge
  wake(g, 2);
  assert.ok(isWoken(g, P(g, 2)));
  assert.match(said(g, 2).at(-1)!, /The Medium has woken you/);
  // The Doctor is prompted now, in their own slot, as if alive.
  const prompt = view(g, as(g, 2), 1, clock).nightChoice!;
  assert.match(prompt.label, /Choose a player to save tonight/);
  choose(g, 2, { target: P(g, 7).id });
  // The Medium's visit is recorded and answered in its own step, and wakes
  // nobody twice.
  assert.equal(g.hms!.visits.length, 0);
  assert.match(resolve(g), /Send privately to P1/);
  assert.match(said(g, 1).at(-1)!, /You visit P2 tonight/);
  assert.equal(
    said(g, 2).filter((t) => /The Medium has woken you/.test(t)).length,
    1,
  );
  assert.ok(
    g.hms!.visits.some(
      (v) =>
        v.from === P(g, 1).id && v.to === P(g, 2).id && v.role === 'hofmedium',
    ),
  );
  const order = tasks(g).map((t) => t.role);
  assert.ok(order.indexOf('doctor') < order.indexOf('monster'));
  // Run up to the Doctor's task: the Storyteller sees a working ability.
  for (let t = tasks(g).find((t) => !t.done); t && t.role !== 'doctor';) {
    execute(g, host, { action: 'nightSkip' }, after(g));
    t = tasks(g).find((t) => !t.done);
  }
  clock = Math.max(...Object.values(g.nightChoiceDeadlines ?? {}), clock);
  const confirm = view(g, host, 1, clock).nightConfirmation!;
  assert.equal(confirm.impaired, false);
  assert.match(JSON.stringify(form(g)), /the Medium woke them/);
  runNight(g);
  assert.ok(P(g, 7).alive, 'the woken Doctor’s save works');
  assert.equal(P(g, 2).alive, false, 'the Doctor stays dead');
});

void test('a dead Vigilante’s kill works only the day after the Medium woke them, and only when it is unused', () => {
  const declares = (g: Game, target: number) => {
    execute(
      g,
      as(g, 3),
      { action: 'vigilanteDeclare', target: P(g, target).id, confirm: true },
      later(),
    );
    const { text, result } = view(g, host, 1, clock).waitingClaim!;
    execute(g, host, { action: 'ruleClaim' }, later());
    settle(g);
    return `${text} ${result}`;
  };
  const g = game();
  dawn(g);
  kill(g, 3);
  toNight(g);
  wake(g, 3);
  assert.match(said(g, 3).at(-1)!, /The Medium has woken you/);
  runNight(g);
  execute(g, host, { action: 'dawn' }, later());
  assert.equal(declares(g, 7), 'P3 is the Vigilante. P7 dies.');
  assert.ok(P(g, 3).used, 'using it now spends it');
  assert.equal(P(g, 7).alive, false, 'the declared player dies');
  assert.equal(P(g, 3).alive, false);

  // Dead and not woken.
  const dead = game();
  dawn(dead);
  kill(dead, 3);
  assert.equal(
    declares(dead, 7),
    'P3 is the Vigilante but is dead. Nothing happens.',
  );
  assert.ok(P(dead, 7).alive);

  // A spent Vigilante stays spent, and isn't told anything.
  const h = game();
  dawn(h);
  P(h, 3).used = true;
  kill(h, 3);
  toNight(h);
  const before = said(h, 3).length;
  visit(h, 3);
  assert.equal(said(h, 3).length, before, 'not told');
  assert.ok(
    h.log.some((l) => !l.public && /can’t be used: no effect/.test(l.text)),
  );
  runNight(h);
  execute(h, host, { action: 'dawn' }, later());
  assert.equal(
    declares(h, 7),
    'P3 is the Vigilante but has already used this ability. Nothing happens.',
  );
  assert.ok(P(h, 7).alive);
});

void test('a dead Basilisk visited by the Medium fears a player that night', () => {
  const g = game();
  night2(g, [4]);
  assert.ok(!tasks(g).some((t) => t.role === 'basilisk'));
  wake(g, 4);
  choose(g, 4, { target: P(g, 6).id });
  runNight(g);
  assert.equal(P(g, 6).feared, true, 'the Watchman is feared tonight');
  assert.ok(
    g.hms!.history!.some((v) => v.from === P(g, 4).id && v.role === 'basilisk'),
  );
});

void test('visiting a dead Librarian or Hunter does nothing', () => {
  for (const seat of [8, 9]) {
    const g = game();
    night2(g, [seat]);
    const before = said(g, seat).length;
    visit(g, seat);
    assert.equal(said(g, seat).length, before, 'they are not told');
    assert.equal(nightChoiceTask(g, P(g, seat).id), null, 'no prompt');
    assert.ok(!tasks(g).some((t) => t.player === P(g, seat).id));
    assert.ok(
      g.log.some((l) => !l.public && /can’t be used: no effect/.test(l.text)),
    );
  }
});

void test('the woken player can’t vote as a living player or be nominated, and has no ability after the next day ends', () => {
  const g = game();
  night2(g, [2, 3]);
  wake(g, 3); // the Vigilante
  runNight(g);
  execute(g, host, { action: 'dawn' }, later());
  assert.ok(isWoken(g, P(g, 3)));
  execute(g, host, { action: 'overridePhase', phase: 'nomination' }, later());
  assert.throws(
    () =>
      execute(g, as(g, 6), { action: 'nominate', target: P(g, 3).id }, later()),
    /Only living players/,
  );
  assert.throws(
    () =>
      execute(g, as(g, 3), { action: 'nominate', target: P(g, 6).id }, later()),
    /Dead players cannot nominate/,
  );
  // The vote threshold counts only the living.
  execute(g, as(g, 6), { action: 'nominate', target: P(g, 7).id }, later());
  const living = g.players.filter((p) => p.alive).length;
  assert.equal(g.active!.threshold, Math.ceil(living / 2));
  // With their dead vote spent, the woken player can't vote.
  P(g, 3).ghost = false;
  g.phase = 'voting';
  assert.throws(
    () => execute(g, as(g, 3), { action: 'vote', yes: true }, later()),
    /dead vote has already been spent/,
  );
  // The next night, the waking has ended.
  toNight(g);
  assert.equal(isWoken(g, P(g, 3)), false);
  assert.equal(g.hms!.woken, undefined);
  assert.ok(
    !view(g, as(g, 3), 1, clock).controls.some(
      (c) => c.action === 'vigilanteDeclare',
    ),
  );
  // A Doctor woken on night 2 has no task on night 3 unless woken again.
  const h = game();
  night2(h, [2]);
  wake(h, 2);
  choose(h, 2, { target: P(h, 7).id });
  runNight(h);
  execute(h, host, { action: 'dawn' }, later());
  toNight(h);
  assert.ok(!tasks(h).some((t) => t.player === P(h, 2).id));
  assert.equal(nightChoiceTask(h, P(h, 2).id), null);
});

void test('a feared or Drunk Medium changes nothing', () => {
  for (const impair of ['feared', 'drunk'] as const) {
    const g = game();
    dawn(g);
    if (impair === 'drunk') P(g, 1).curse = 'drunk';
    else P(g, 1).fearNight = g.night + 1; // carried fear, as from a Monster
    kill(g, 2);
    toNight(g);
    if (impair === 'feared') assert.equal(P(g, 1).feared, true);
    const before = said(g, 2).length;
    choose(g, 5, { target: P(g, 7).id });
    visit(g, 2);
    assert.equal(said(g, 2).length, before, 'nobody is told');
    assert.equal(isWoken(g, P(g, 2)), false);
    assert.equal(nightChoiceTask(g, P(g, 2).id), null);
    assert.ok(!tasks(g).some((t) => t.player === P(g, 2).id));
    assert.match(said(g, 1).at(-1)!, /You visit P2 tonight/);
    assert.ok(g.log.some((l) => /impaired: nobody wakes/.test(l.text)));
    runNight(g, { monsterFear: P(g, 6).id });
    assert.equal(P(g, 7).alive, false, 'no save');
  }
  // A woken Drunk player's ability fails as usual.
  const g = game();
  dawn(g);
  P(g, 2).curse = 'drunk';
  kill(g, 2);
  toNight(g);
  choose(g, 5, { target: P(g, 7).id });
  wake(g, 2);
  assert.match(said(g, 2).at(-1)!, /The Medium has woken you/);
  choose(g, 2, { target: P(g, 7).id });
  runNight(g, { monsterFear: P(g, 6).id });
  assert.equal(P(g, 7).alive, false, 'the Drunk Doctor’s save fails');
});

void test('the Medium is Plus only, and its tips show in the rules reference and Game Flow', () => {
  assert.equal(role('hofmedium')?.name, 'Medium');
  assert.equal(role('hofmedium')?.team, 'townsfolk');
  assert.equal(role('hofmedium')?.plus, true);
  assert.equal(
    role('medium')?.name,
    'Medium',
    'Divine Celestials keeps its own',
  );
  assert.ok(!scriptRoles('horrors').some((r) => r.id === 'hofmedium'));
  assert.ok(scriptRoles('horrorsPlus').some((r) => r.id === 'hofmedium'));
  const tips = [
    'Wake the dead player whose ability helps most tonight or tomorrow; a dead Vigilante who never fired gets one more chance.',
    'You can wake any dead player, Evil included, so choose carefully. A spent once-per-game ability stays spent.',
  ];
  assert.deepEqual(roleTips('horrors', 'hofmedium'), tips);
  assert.deepEqual(roleTips('horrorsPlus', 'hofmedium'), tips);
  const g = game();
  assert.deepEqual(view(g, as(g, 1), 1, clock).character?.tips, tips);
});

void test('any dead player can be woken, Evil included; a woken Amnesiac never sees a role name', () => {
  const g = game();
  dawn(g);
  P(g, 7).curse = 'amnesiac';
  kill(g, 7); // the Judge
  kill(g, 4); // the Basilisk
  toNight(g);
  const options = view(g, as(g, 1), 1, clock)
    .nightChoice!.options.filter((o) => o.eligible)
    .map((o) => o.id);
  assert.deepEqual(options.sort(), [P(g, 4).id, P(g, 7).id].sort());
  wake(g, 7);
  const prompt = view(g, as(g, 7), 1, clock).nightChoice!;
  assert.equal(prompt.label, 'Choose two players.');
  assert.doesNotMatch(said(g, 7).at(-1)!, /Judge/);
});

void test('a woken Nightstalker gets its glimpse, with its own timer', () => {
  const g = game([...ROSTER.slice(0, 3), 'sphinx', ...ROSTER.slice(4)]);
  night2(g, [4]);
  assert.equal(view(g, as(g, 4), 1, clock).glimpse, null);
  wake(g, 4);
  const glimpse = view(g, as(g, 4), 1, clock).glimpse;
  assert.ok(glimpse, 'shown once woken');
  assert.equal(glimpse.entries.length, g.players.length);
  clock = g.nightChoiceDeadlines!['sphinx:' + P(g, 4).id] + 1;
  assert.equal(view(g, as(g, 4), 1, clock).glimpse, null);
});
