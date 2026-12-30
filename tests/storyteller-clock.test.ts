// The Storyteller's clock: 15 seconds less or more, pause and resume, by day
// and for the night choices. Time never goes under zero. A phase whose time is
// up waits at 0:00 until the Storyteller starts the next one.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame,
  newPlayer,
  type Game,
  type RoleScript,
} from '../lib/game/types.ts';
import {
  execute,
  nextDeadline,
  nightChoiceTask,
  tick,
} from '../lib/game/engine.ts';
import { nightChoicesReady } from '../lib/game/hms.ts';
import { view } from '../lib/game/view.ts';
import { savedGame } from '../lib/game/saved-state.ts';
import { DEFAULT_CONFIG } from '../lib/rite/types.ts';
import { timeIsUp } from '../app/table/page/phase.ts';
import { fillRequiredPicks } from './setup-picks.ts';

const host = { id: 'host', host: true };
const HORRORS = [
  'monster',
  'basilisk',
  'doctor',
  'pastor',
  'detective',
  'teacher',
  'carpenter',
];

/** A started table: seat n is P<n>, and the first night began at 0. */
function started(roles = HORRORS, script: RoleScript = 'horrors') {
  const g = newGame('CLK', 'Host');
  g.script = script;
  g.players = roles.map((r, i) => ({
    ...newPlayer('P' + (i + 1), i + 1),
    role: r,
    shown: r,
  }));
  fillRequiredPicks(g);
  execute(g, host, { action: 'start', override: true }, 0);
  return g;
}
/** The same table in a day phase that began at 0. */
function day(phase: string) {
  const g = started();
  execute(g, host, { action: 'overridePhase', phase }, 0);
  return g;
}
const token = (g: Game) => `${g.day}:${g.night}:${g.phase}`;
const tap = (g: Game, seconds: number, now: number, phaseToken = token(g)) =>
  execute(g, host, { action: 'extend', seconds, phaseToken }, now);
const clock = (g: Game, action: 'pause' | 'resume', now: number) =>
  execute(g, host, { action, phaseToken: token(g) }, now);
const seen = (g: Game, id: string, now: number) =>
  view(g, { id, host: id === 'host' }, 1, now);
const offered = (g: Game, now: number) =>
  seen(g, 'host', now).controls.map((c) => c.action);
/** The players who still have to choose tonight. */
const choosers = (g: Game) =>
  g.players.filter((p) => {
    const t = nightChoiceTask(g, p.id);
    return t && !g.nightChoices?.[t.key];
  });

void test('15 seconds off and on again leave the same time on every device, running or paused', () => {
  const g = day('discussion');
  const views = (now: number) =>
    ['host', g.players[0].id].map((id) => {
      const v = seen(g, id, now);
      return [v.deadline, v.remaining, v.nightChoiceDeadline];
    });
  const before = views(5000);
  tap(g, -15, 5000);
  assert.equal(g.deadline, 105_000);
  tap(g, 15, 5000);
  assert.deepEqual(views(5000), before);
  clock(g, 'pause', 20_000);
  const paused = views(20_000);
  assert.equal(g.remaining, 100);
  tap(g, -15, 21_000);
  assert.equal(g.remaining, 85);
  tap(g, 15, 22_000);
  assert.deepEqual(views(22_000), paused);
  clock(g, 'resume', 60_000);
  assert.equal(g.deadline, 160_000);
});

const NEXT: [phase: string, next: string][] = [
  ['discovery', 'discussion'],
  ['discussion', 'nomination'],
  ['nomination', 'dayReview'],
  ['defense', 'voting'],
  ['voting', 'nomination'],
];
/** The table in any timed phase, with a nomination open where it needs one. */
function timed(phase: string) {
  if (phase !== 'defense' && phase !== 'voting') return day(phase);
  const g = day('nomination');
  const [by, target] = g.players;
  execute(g, host, { action: 'nominate', by: by.id, target: target.id }, 0);
  if (phase === 'voting') execute(g, host, { action: 'advance' }, 0);
  return g;
}

void test('a phase whose time is up waits at 0:00, and one tap starts the next with its full time', () => {
  for (const [phase, next] of NEXT) {
    const g = timed(phase);
    assert.equal(g.phase, phase);
    const end = g.deadline!;
    // The table has nothing to wake for, before the time is up or after.
    assert.equal(nextDeadline(g, 0), null, phase);
    for (const at of [end, end + 60_000]) {
      assert.equal(tick(g, at), false, phase);
      assert.equal(g.phase, phase);
      assert.equal(g.deadline, end);
      assert.equal(nextDeadline(g, 0), null, phase);
    }
    const late = end + 61_000;
    assert.ok(timeIsUp(seen(g, g.players[2].id, late), late), phase);
    assert.ok(offered(g, late).includes('advance'));
    execute(g, host, { action: 'advance' }, late);
    assert.equal(g.phase, next);
    assert.equal(
      g.deadline,
      next === 'dayReview' ? null : late + g.timers[next] * 1000,
    );
  }
});

void test('time taken down to zero, running or paused, leaves the phase waiting', () => {
  for (const [phase] of NEXT) {
    const g = timed(phase);
    const now = g.deadline! - 10_000;
    tap(g, -15, now);
    assert.equal(g.phase, phase);
    assert.equal(g.deadline, now);
    assert.equal(g.ballots.length, 0);
    // There is nothing more to take off or hold.
    assert.throws(() => tap(g, -15, now + 1000), /time is up/);
    assert.throws(() => clock(g, 'pause', now + 1000), /time is up/);
  }
  const g = day('discovery');
  clock(g, 'pause', g.deadline! - 9000);
  tap(g, -15, 500_000);
  assert.equal(g.phase, 'discovery');
  assert.equal(g.deadline, 500_000);
  assert.ok(timeIsUp(seen(g, 'host', 500_000), 500_000));
});

void test('time added at 0:00 starts the clock again from now', () => {
  const g = day('discussion');
  const late = g.deadline! + 45_000;
  tap(g, 60, late);
  assert.equal(g.deadline, late + 60_000);
  assert.ok(!timeIsUp(seen(g, 'host', late), late));
  clock(g, 'pause', late + 20_000);
  assert.equal(g.remaining, 40);
  clock(g, 'resume', late + 30_000);
  assert.equal(g.deadline, late + 70_000);
  assert.equal(g.phase, 'discussion');
});

void test('a nomination and a vote at 0:00 count until the Storyteller moves on', () => {
  const g = day('nomination');
  const late = g.deadline! + 30_000;
  const [by, target, voter] = g.players;
  const as = (id: string) => ({ id, host: false });
  execute(g, as(by.id), { action: 'nominate', target: target.id }, late);
  assert.equal(g.phase, 'defense');
  assert.equal(g.deadline, late + g.timers.defense * 1000);
  execute(g, host, { action: 'advance' }, late);
  const after = g.deadline! + 30_000;
  execute(g, as(voter.id), { action: 'vote', yes: false }, after);
  execute(g, as(voter.id), { action: 'vote', yes: true }, after + 1000);
  execute(g, host, { action: 'advance' }, after + 2000);
  assert.equal(g.phase, 'nomination');
  assert.equal(g.ballots[0].count, 1);
  assert.equal(g.ballots[0].votes[g.players[3].id], null);
});

void test('a table the server runs moves on by itself and never says that time is up', () => {
  const g = day('discovery');
  g.director = {} as Game['director'];
  g.automatic = { organizer: '' } as Game['automatic'];
  const end = g.deadline!;
  assert.equal(nextDeadline(g, 0), end);
  assert.ok(!timeIsUp({ ...seen(g, g.players[0].id, end) }, end));
  assert.equal(tick(g, end), true);
  assert.equal(g.phase, 'discussion');
});

void test('one Undo takes back the tap that ended a phase, and its time', () => {
  const g = day('discovery');
  execute(g, host, { action: 'advance' }, g.deadline! - 10_000);
  assert.equal(g.phase, 'discussion');
  execute(g, host, { action: 'undo' }, 175_000);
  assert.equal(g.phase, 'discovery');
  assert.equal(g.remaining, 10);
});

void test('Undo into a phase whose time had run out gives it 15 quiet seconds', () => {
  const g = day('discovery');
  execute(g, host, { action: 'advance' }, g.deadline! + 20_000);
  execute(g, host, { action: 'undo' }, 230_000);
  assert.equal(g.phase, 'discovery');
  assert.equal(g.deadline, null);
  assert.equal(g.remaining, 15);
});

void test('a tap on the clock that arrives after the phase changed does nothing', () => {
  const g = day('discovery');
  const saw = token(g);
  execute(g, host, { action: 'advance' }, 1000);
  const after = g.deadline;
  assert.throws(() => tap(g, -15, 1000, saw), /phase changed/);
  assert.equal(g.deadline, after);
});

void test('the clock takes whole seconds, up to an hour either way, and only from the Storyteller', () => {
  const g = day('discovery');
  for (const seconds of [0, 1.5, 3601, -3601, NaN])
    assert.throws(() => tap(g, seconds, 0), /1–3600 seconds/);
  assert.throws(
    () =>
      execute(
        g,
        { id: g.players[0].id, host: false },
        { action: 'extend', seconds: -15 },
        0,
      ),
    /Only the Storyteller/,
  );
});

void test('pausing the night choices holds the time for everyone who still has to choose', () => {
  const g = started();
  assert.equal(g.phase, 'night');
  assert.ok(choosers(g).length >= 2);
  const chooser = choosers(g)[0];
  assert.deepEqual(
    offered(g, 10_000).filter((a) => ['pause', 'extend'].includes(a)),
    ['pause', 'extend'],
  );
  clock(g, 'pause', 10_000);
  // Long after the time would have run out nothing has: every choice is
  // open, no night task can be resolved, and no device counts down.
  const late = 500_000;
  assert.equal(nightChoicesReady(g, late), false);
  assert.throws(
    () => execute(g, host, { action: 'nightSkip' }, late),
    /night choice timer/,
  );
  for (const p of choosers(g)) {
    const v = seen(g, p.id, late);
    assert.ok(v.nightChoice, p.name);
    assert.equal(v.nightChoice.deadline, null);
    assert.equal(v.nightChoiceDeadline, null);
    assert.equal(v.nightChoicePaused, 50);
  }
  assert.equal(nextDeadline(g, late), null);
  assert.ok(offered(g, late).includes('resume'));
  assert.ok(!offered(g, late).includes('pause'));
  // Fifteen seconds off and on again, while paused, change nothing.
  tap(g, -15, late);
  assert.equal(seen(g, 'host', late).nightChoicePaused, 35);
  tap(g, 15, late);
  assert.equal(seen(g, 'host', late).nightChoicePaused, 50);
  // Resuming gives back what was left.
  clock(g, 'resume', late);
  assert.equal(seen(g, chooser.id, late).nightChoiceDeadline, late + 50_000);
  assert.equal(seen(g, chooser.id, late).nightChoice!.deadline, late + 50_000);
  assert.equal(seen(g, chooser.id, late).nightChoicePaused, null);
  assert.equal(nextDeadline(g, late), late + 50_000);
  assert.equal(nightChoicesReady(g, late + 49_999), false);
  assert.equal(nightChoicesReady(g, late + 50_000), true);
});

void test('the pause is saved with the table', () => {
  const g = started();
  clock(g, 'pause', 10_000);
  const saved = savedGame(JSON.stringify(g));
  assert.equal(seen(saved, 'host', 90_000).nightChoicePaused, 50);
  clock(saved, 'resume', 90_000);
  assert.equal(saved.nightChoiceDeadline, 140_000);
});

void test('Undo of the pause leaves the night choices paused, with the time they had', () => {
  const g = started();
  clock(g, 'pause', 10_000);
  execute(g, host, { action: 'undo' }, 90_000);
  assert.equal(seen(g, 'host', 90_000).nightChoicePaused, 50);
  clock(g, 'resume', 90_000);
  assert.equal(g.nightChoiceDeadline, 140_000);
  // Undo of the resume pauses them again.
  execute(g, host, { action: 'undo' }, 100_000);
  assert.equal(seen(g, 'host', 100_000).nightChoicePaused, 50);
});

void test('the night choices can be given time and closed by hand', () => {
  const g = started();
  tap(g, 15, 1000);
  assert.equal(seen(g, 'host', 1000).nightChoiceDeadline, 75_000);
  tap(g, -15, 1000);
  assert.equal(seen(g, 'host', 1000).nightChoiceDeadline, 60_000);
  // Nine seconds are left: 15 off closes the choices, as time running out
  // does. The night itself goes on, and a second tap has nothing to change.
  tap(g, -15, 51_000);
  assert.equal(g.phase, 'night');
  assert.equal(nightChoicesReady(g, 51_000), true);
  for (const p of choosers(g))
    assert.equal(seen(g, p.id, 51_000).nightChoice, null);
  assert.throws(() => tap(g, -15, 51_000), /no timer/);
  assert.ok(!offered(g, 51_000).includes('extend'));
  // And while they are paused.
  const h = started();
  clock(h, 'pause', 50_000);
  tap(h, -15, 200_000);
  assert.equal(nightChoicesReady(h, 200_000), true);
  assert.equal(h.nightChoicePausedAt, undefined);
});

void test('a choice that opened on its own timer keeps its own time through a pause', () => {
  const g = started();
  const [first, second] = choosers(g);
  const own = nightChoiceTask(g, first.id)!.key;
  // As a Fractured player told their role after the others had their time.
  g.nightChoiceDeadlines = { [own]: 80_000 };
  clock(g, 'pause', 30_000);
  clock(g, 'resume', 100_000);
  assert.equal(seen(g, first.id, 100_000).nightChoice!.deadline, 150_000);
  assert.equal(seen(g, second.id, 100_000).nightChoice!.deadline, 130_000);
  // A time that had already run out stays run out.
  const h = started();
  h.nightChoiceDeadlines = {
    [nightChoiceTask(h, h.players.find((p) => p.name === first.name)!.id)!.key]:
      90_000,
  };
  clock(h, 'pause', 70_000);
  assert.equal(
    seen(h, h.players.find((p) => p.name === second.name)!.id, 70_000)
      .nightChoice,
    null,
  );
  clock(h, 'resume', 200_000);
  assert.equal(h.nightChoiceDeadline, 60_000);
});

void test('the last choice in ends a paused window, and the next night starts with a running clock', () => {
  const g = started();
  clock(g, 'pause', 5000);
  for (const p of choosers(g)) {
    const t = nightChoiceTask(g, p.id)!;
    const pick = t.options.filter((o) => o.eligible).slice(0, t.count);
    execute(
      g,
      { id: p.id, host: false },
      {
        action: 'nightChoice',
        task: t.key,
        round: t.round,
        ...(t.optional
          ? { pass: true }
          : { target: pick[0]?.id, target2: pick[1]?.id }),
      },
      300_000,
    );
  }
  assert.equal(choosers(g).length, 0);
  assert.equal(nightChoicesReady(g, 300_000), true);
  assert.equal(g.nightChoicePausedAt, undefined);
  const h = started();
  clock(h, 'pause', 5000);
  execute(h, host, { action: 'overridePhase', phase: 'dayReview' }, 6000);
  assert.equal(h.nightChoicePausedAt, undefined);
});

void test('a timed Night Rite stays locked while the choices are paused, and its window moves with them', () => {
  const g = started();
  g.rite = {
    config: {
      ...DEFAULT_CONFIG,
      enabled: true,
      timed: true,
      lockSeconds: 40,
      windowSeconds: 90,
    },
    seed: 'seed',
    epoch: 'epoch',
    status: 'open',
    plans: [],
    squads: [],
    resolvedNight: 0,
    lockUntil: 40_000,
    windowEnd: 130_000,
  } as NonNullable<Game['rite']>;
  const chooser = choosers(g)[0];
  // The lock ends the choices before their own minute is up.
  assert.equal(seen(g, chooser.id, 0).nightChoice!.deadline, 40_000);
  clock(g, 'pause', 10_000);
  assert.equal(nextDeadline(g, 10_000), null);
  assert.equal(seen(g, chooser.id, 90_000).nightChoicePaused, 30);
  clock(g, 'resume', 100_000);
  assert.equal(g.rite.lockUntil, 130_000);
  assert.equal(g.rite.windowEnd, 220_000);
  assert.equal(seen(g, chooser.id, 100_000).nightChoice!.deadline, 130_000);
  tap(g, 15, 100_000);
  assert.equal(seen(g, chooser.id, 100_000).nightChoice!.deadline, 145_000);
  assert.equal(g.rite.windowEnd, 235_000);
  // Once the Rite is open the choices are over and its clock is its own.
  tap(g, -60, 100_000);
  assert.equal(g.rite.lockUntil, 100_000);
  assert.equal(nightChoicesReady(g, 100_000), true);
});

void test('every day phase of both scripts has its next step, with or without a timer', () => {
  const CELESTIALS = [
    'grimreaper',
    'sunspot',
    'astrologist',
    'halo',
    'polestar',
    'eclipse',
    'comet',
  ];
  for (const [roles, script] of [
    [HORRORS, 'horrors'],
    [CELESTIALS, 'holyMoonStars'],
  ] as [string[], RoleScript][])
    for (const seconds of [60, 0]) {
      const g = started(roles, script);
      for (const key of Object.keys(g.timers)) g.timers[key] = seconds;
      const steps: string[] = [];
      const step = (action: string) => {
        const c = seen(g, 'host', 0).controls.find((x) => x.action === action);
        assert.ok(c, `${script} ${g.phase} with ${seconds} s has ${action}`);
        assert.ok(!c.reason);
        steps.push(`${g.phase}: ${c.title}`);
        execute(g, host, { action }, 0);
      };
      execute(g, host, { action: 'overridePhase', phase: 'discovery' }, 0);
      step('advance');
      step('advance');
      execute(
        g,
        host,
        { action: 'nominate', by: g.players[1].id, target: g.players[2].id },
        0,
      );
      step('advance');
      step('advance');
      if ((g.phase as string) === 'nomination') step('advance');
      assert.equal(g.phase, 'dayReview');
      step('noExecution');
      assert.ok(offered(g, 0).includes('finishDay'));
      assert.deepEqual(steps.slice(0, 4), [
        'discovery: Start discussion',
        'discussion: Open nominations',
        'defense: Start the vote',
        'voting: Close the vote',
      ]);
    }
});

void test('only the Storyteller is told that a side has won', () => {
  const g = day('discussion');
  assert.equal(seen(g, 'host', 0).rulesWinner, null);
  const horror = g.players.find((p) => p.role === 'monster')!;
  horror.alive = false;
  horror.publicAlive = false;
  assert.equal(seen(g, 'host', 0).rulesWinner, 'Good');
  assert.match(seen(g, 'host', 0).hints[0], /No living Horror/);
  for (const p of g.players) {
    const v = seen(g, p.id, 0);
    assert.ok(!('rulesWinner' in v), p.name);
    assert.deepEqual(v.hints, []);
    assert.doesNotMatch(JSON.stringify(v), /No living Horror|rulesWinner/);
  }
  // It is a prompt: the game goes on until the Storyteller ends it.
  execute(g, host, { action: 'advance' }, 0);
  assert.equal(g.phase, 'nomination');
  horror.alive = true;
  for (const p of g.players.slice(1, 6)) p.alive = false;
  assert.equal(seen(g, 'host', 0).rulesWinner, 'Evil');
});
