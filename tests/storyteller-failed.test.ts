// What the AI Storyteller tells a player whose ability fails: the answer that
// helps Evil among those that look like a working ability's, unless Evil is far
// ahead or the player would see through it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FAVOR_SETTINGS,
  tableOf,
  UNBLENDED,
  type FavorSettings,
  type Said,
} from '../lib/game/storyteller/evil.ts';
import { gapOdds, kindToTell } from '../lib/game/storyteller/blend.ts';
import { failedChoice } from '../lib/game/storyteller/failed.ts';
import { propose, type Draws } from '../lib/game/storyteller/director.ts';
import {
  FIRST_POLICY,
  NEUTRAL_POLICY,
  neutralPick,
  POLICIES,
  POLICY_VERSION,
  SECOND_POLICY,
  seededShare,
  THIRD_POLICY,
} from '../lib/game/storyteller/score.ts';
import { seatId } from '../lib/game/storyteller/fixture.ts';
import { beginNight, tasks } from '../lib/game/engine.ts';
import { hms } from '../lib/game/hms.ts';
import {
  newPlayer,
  scriptRoles,
  type Curse,
  type Game,
} from '../lib/game/types.ts';
import { FakeTable } from './director-table.ts';

/**
 * A Plus table on its second night. Seat 1 holds the ability under test and
 * is feared; seats 2 to 5 are Good, 6 the Jester, 7 a Haunt and 8 the Horror.
 */
function night(ability: string, over: Partial<Record<number, string>> = {}) {
  const roles = [
    ability,
    'doctor',
    'vigilante',
    'magistrate',
    'pastor',
    'jester',
    'succubus',
    'monster',
  ];
  const { game: g, record } = FakeTable.automatic();
  g.script = 'horrorsPlus';
  g.automatic!.plus = true;
  g.players = roles.map((role, i) => ({
    ...newPlayer('Seat ' + (i + 1), i + 1),
    id: seatId(i + 1),
    role: over[i + 1] ?? role,
    shown: over[i + 1] ?? role,
  }));
  g.bluffs = ['hunter', 'teacher', 'bodydouble'].filter((x) => x !== ability);
  g.messages = [];
  g.day = 1;
  g.night = ['hoflibrarian', 'teacher', 'carpenter', 'mayor'].includes(ability)
    ? 0
    : 1;
  beginNight(g, 1000);
  g.players[0].feared = true;
  return { g, d: record };
}
const SCRIPT = scriptRoles('horrorsPlus');
/** What is weighed for seat 1 with the players it used its ability on. */
function weighed(
  g: Game,
  on: number[] = [],
  talk: Said[] = [],
  settings: FavorSettings = FAVOR_SETTINGS,
  roll = 0,
) {
  const me = g.players[0];
  const task = tasks(g).find(
    (t) => t.player === me.id && t.role === me.role,
  ) ?? {
    key: `${me.role}:${me.id}`,
    role: me.role,
    player: me.id,
    name: '',
    done: false,
  };
  const [target, target2] = on.map(seatId);
  const choice = failedChoice(
    tableOf(g, talk),
    task,
    me,
    { ...(target && { target }), ...(target2 && { target2 }) },
    SCRIPT,
    settings,
    roll,
  )!;
  const best = choice.weighed.filter((o) => choice.from.includes(o.id));
  return { ...choice, best, labels: best.map((o) => o.label).sort() };
}
const said = (by: number, role: string): Said => ({
  by: seatId(by),
  kind: 'role',
  role,
});
const kills = (g: Game, n: number) =>
  hms(g).deathQueue.push({
    id: 'k',
    player: seatId(n),
    cause: 'Monster',
    by: 'monster',
    night: true,
    ready: false,
  } as never);
const visits = (g: Game, from: number, to: number) => {
  const visit = {
    from: seatId(from),
    to: seatId(to),
    role: g.players[from - 1].role,
    night: g.night,
  };
  hms(g).visits.push(visit);
  (hms(g).history ??= []).push(visit);
};

// ---- Each ability points at a Good player or shields an Evil one -----------

void test('a failed Detective suspects two Good players and clears the Horror', () => {
  const { g } = night('detective');
  assert.deepEqual(weighed(g, [2, 3]).labels, ['Yes']);
  assert.deepEqual(weighed(g, [2, 8]).labels, ['No']);
});

void test('a failed Judge divides two Good players and joins a Good one to the Horror', () => {
  const { g } = night('judge');
  assert.deepEqual(weighed(g, [3, 4]).labels, ['Different alignments']);
  assert.deepEqual(weighed(g, [3, 8]).labels, ['The same alignment']);
  // Two Evil players do look alike, and the truth serves Evil best.
  const evil = weighed(g, [7, 8]);
  assert.deepEqual(evil.labels, ['The same alignment']);
  assert.ok(evil.best[0].truth);
});

void test('a failed Lamplighter misjudges a Good player and excuses an Evil one', () => {
  const { g } = night('apothecary');
  g.players[1].feared = true;
  assert.deepEqual(weighed(g, [2]).labels, ['No']);
  // A frightened player at the table, so a working one may say Yes.
  assert.deepEqual(weighed(g, [3]).labels, ['Yes']);
  assert.deepEqual(weighed(g, [8]).labels, ['Yes']);
});

void test('a failed Watchman sees a Good player where somebody dies', () => {
  const { g } = night('watchman');
  visits(g, 8, 2);
  kills(g, 2);
  const { labels, best } = weighed(g, [2]);
  assert.deepEqual(labels, ['Seat 3', 'Seat 4', 'Seat 5']);
  assert.match(best[0].notes[0].text, /^it points at Seat \d, who is Good$/);
});

void test('a failed Tracker follows a Good player to the one who dies, and never the Horror', () => {
  const { g } = night('tracker');
  visits(g, 8, 2);
  kills(g, 2);
  assert.deepEqual(weighed(g, [3]).labels, ['Seat 2']);
  assert.ok(!weighed(g, [8]).labels.includes('Seat 2'));
});

void test('a failed Mortician looks for a Horror who is not there or a mask', () => {
  const { g } = night('mortician');
  g.players[1].alive = g.players[1].publicAlive = false;
  hms(g).nightStartDead = [seatId(2)];
  visits(g, 8, 2);
  const { best } = weighed(g, [2]);
  assert.ok(best.every((o) => !o.truth && o.id !== 'monster'));
  assert.ok(best.some((o) => ['hunter', 'teacher'].includes(o.id)));
});

void test('a failed Carpenter counts past the two Evil players', () => {
  const { g } = night('carpenter');
  const { best } = weighed(g);
  assert.ok(best.length && best.every((o) => Number(o.id) > 1));
});

void test('a failed Librarian or Teacher shields an Evil player or doubts a Good one', () => {
  const librarian = weighed(night('hoflibrarian').g);
  for (const o of librarian.best) {
    assert.ok(!o.truth);
    assert.match(o.id, /s[78]/);
  }
  // Seats 8 and 2 are the neighbors.
  const teacher = weighed(night('teacher').g);
  assert.ok(teacher.best.every((o) => !o.truth && o.score > 0));
  // Between two Good neighbors, one of them is a Horror.
  const good = weighed(night('teacher', { 7: 'monster', 8: 'judge' }).g);
  assert.ok(
    good.best.every((o) => /the (Monster|Wraith|Revenant)$/.test(o.label)),
  );
});

// ---- A lie that looks like the truth ---------------------------------------

/** The kinds of answer given over every roll of the seed, out of 1. */
function told(g: Game, on: number[], kind: (id: string) => string) {
  const shares: Record<string, number> = {};
  for (let i = 0; i < 1000; i++) {
    const { from } = weighed(g, on, [], FAVOR_SETTINGS, i / 1000);
    const k = [...new Set(from.map(kind))].join(' or ');
    shares[k] = Math.round(1000 * (shares[k] ?? 0) + 1) / 1000;
  }
  return shares;
}

void test('no kind of answer is told much more often than a working ability tells it', () => {
  const ranked = ['best', 'next', 'never', 'last'].map((kind, i) => ({
    id: kind,
    label: kind,
    kind,
    notes: [],
    score: -i,
  }));
  const usual = { best: 0.2, next: 0.3, last: 0.5 };
  const count: Record<string, number> = {};
  for (let i = 0; i < 1000; i++) {
    const kind = kindToTell(ranked, usual, 1.5, (i + 0.5) / 1000)!;
    count[kind] = (count[kind] ?? 0) + 1;
  }
  assert.deepEqual(count, { best: 300, next: 450, last: 250 });
  // What can be told falls short of a whole: it is shared out the same way.
  const two = ranked.slice(0, 2);
  assert.equal(kindToTell(two, { best: 0.1, next: 0.3 }, 1.5, 0.24), 'best');
  assert.equal(kindToTell(two, { best: 0.1, next: 0.3 }, 1.5, 0.26), 'next');
  assert.equal(kindToTell(two, {}, 1.5, 0), null);
});

void test('the Carpenter’s numbers are as likely as seating Evil at random makes them', () => {
  for (const [at, evil] of [
    [8, 2],
    [8, 3],
    [13, 3],
    [20, 4],
  ]) {
    const counts: Record<string, number> = {};
    let all = 0;
    const seat = (from: number, taken: number[]): void => {
      if (taken.length === evil) {
        const gaps = taken.map(
          (x, i) => (taken[(i + 1) % evil] - x + at) % at || at,
        );
        const gap = Math.min(...gaps, ...gaps.map((d) => at - d));
        counts[gap] = (counts[gap] ?? 0) + 1;
        all++;
        return;
      }
      for (let i = from; i < at; i++) seat(i + 1, [...taken, i]);
    };
    seat(0, []);
    for (const [gap, odds] of Object.entries(gapOdds(at, evil)))
      assert.ok(Math.abs(odds - (counts[gap] ?? 0) / all) < 1e-9);
  }
});

void test('a failed Lamplighter says Yes about as rarely as a working one', () => {
  const { g } = night('apothecary');
  const yes = (on: number) => told(g, [on], (id) => id).Yes ?? 0;
  assert.equal(yes(3), 0);
  // One of the seven others is frightened.
  g.players[1].feared = true;
  assert.ok(Math.abs(yes(3) - 1.75 / 7) < 0.01);
});

void test('a failed Librarian never names two Evil players', () => {
  const { g } = night('hoflibrarian');
  const evil = (id: string) =>
    `${id.split('/')[0].match(/s[78]/g)?.length ?? 0} Evil`;
  const shares = told(g, [], evil);
  // The partner of a Villager is one of the six others.
  assert.deepEqual(Object.keys(shares).sort(), ['0 Evil', '1 Evil']);
  assert.ok(Math.abs(shares['1 Evil'] - (1.75 * 2) / 6) < 0.01);
  // Under the settings before, it always did.
  const { from } = weighed(g, [], [], UNBLENDED);
  assert.ok(from.every((id) => evil(id) === '2 Evil'));
});

void test('a failed Carpenter’s numbers spread over the table', () => {
  const shares = told(night('carpenter').g, [], (id) => id);
  const odds = gapOdds(8, 3);
  assert.ok(Object.keys(shares).length > 1);
  for (const [gap, share] of Object.entries(shares))
    assert.ok(share < 1.75 * odds[gap] + 0.01, `${gap}: ${share}`);
});

void test('a failed Watchman lies both ways where nobody dies', () => {
  const { g } = night('watchman');
  visits(g, 3, 2);
  // Somebody was there: it hides them.
  const { best, like } = weighed(g, [2]);
  assert.deepEqual(
    best.map((o) => [o.label, o.truth]),
    [['Nobody', undefined]],
  );
  assert.match(best[0].notes[0].text, /hides who was there/);
  assert.ok(like!.of === 1 && like!.usual > 0.5);
  // Nobody was there, and one of the six others had a visitor.
  const shares = told(g, [4], (id) => id && 'somebody');
  assert.ok(Math.abs(shares.somebody - 1.75 / 7) < 0.05);
});

// ---- Abilities that were always told the truth -----------------------------

void test('a failed Mayor and a failed Exorcist can be told something false', () => {
  const mayor = weighed(night('mayor').g);
  assert.ok(mayor.best.every((o) => !o.truth));
  const { g } = night('exorcist');
  const horror = weighed(g, [8]);
  assert.ok(horror.best.every((o) => !o.truth && o.id !== 'none'));
  assert.match(horror.best[0].notes[0].text, /draws suspicion from Seat 8/);
  // An unnoticed Drunk goes on trusting what they learn.
  g.players[2].curse = 'drunk';
  assert.deepEqual(weighed(g, [3]).labels, ['No curse']);
});

// ---- What the player knows for certain ------------------------------------

void test('an answer the player can see through is not given while another is there', () => {
  // A curse a Good player can see is one they would deny at once.
  const { g } = night('exorcist');
  g.players[2].curse = 'vengeful' as Curse;
  const known = weighed(g, [3]);
  assert.deepEqual(known.labels, ['Vengeful']);
  assert.ok(
    known.weighed.some((o) => o.clash && o.score > known.best[0].score),
  );
  // Nobody is told that another player holds their own role.
  for (const ability of ['hoflibrarian', 'teacher', 'mayor']) {
    const own = weighed(night(ability).g);
    assert.ok(own.weighed.some((o) => o.clash));
    assert.ok(own.best.every((o) => !o.clash));
  }
});

void test('a failed Detective is not told otherwise about the same two players', () => {
  const { g } = night('detective');
  g.messages.push({
    id: 'm',
    to: seatId(1),
    text: 'Seat 2 and Seat 3: No.',
    at: 1,
    kind: 'info',
    card: {
      title: '',
      parts: [
        {
          kind: 'players',
          players: [2, 3].map((n) => ({ id: seatId(n), name: 'Seat ' + n })),
        },
        { kind: 'answer', text: 'No' },
      ],
    },
  } as never);
  assert.deepEqual(weighed(g, [2, 3]).labels, ['No']);
  assert.deepEqual(weighed(g, [2, 4]).labels, ['Yes']);
});

// ---- Evil far ahead --------------------------------------------------------

void test('the truth is told when Evil is far ahead, and the log says so', () => {
  const { g, d } = night('detective');
  for (const n of [2, 3, 4])
    g.players[n - 1].alive = g.players[n - 1].publicAlive = false;
  // Seats 1 and 5 against the Succubus and the Monster.
  const { labels, best, eased } = weighed(g, [5, 8]);
  assert.deepEqual([labels, eased, best[0].truth], [['Yes'], true, true]);
  const { draws, step } = turn(g, d, [5, 8]);
  assert.equal(draws[0].eased, true);
  assert.equal(step.fields.info, 'Yes');
  // With one Evil player left the table is not that far gone.
  g.players[6].alive = g.players[6].publicAlive = false;
  assert.equal(weighed(g, [5, 8]).eased, false);
});

// ---- What Evil has said ----------------------------------------------------

void test('an answer that bears out an Evil player’s claim beats an equal one', () => {
  const { g } = night('hoflibrarian');
  g.bluffs = [];
  assert.ok(weighed(g).labels.length > 1);
  const { best } = weighed(g, [], [said(8, 'hunter')]);
  assert.ok(best.every((o) => /s8.*\/hunter$/.test(o.id)));
  // A Good player's word moves nothing.
  assert.deepEqual(
    weighed(g, [], [said(2, 'hunter')]).weighed,
    weighed(g).weighed,
  );
  // Two Good visitors are the same to Evil until one of them stands accused.
  const { g: watch } = night('watchman');
  visits(watch, 8, 2);
  kills(watch, 2);
  const accused: Said = { by: seatId(7), kind: 'against', seat: seatId(4) };
  assert.deepEqual(weighed(watch, [2], [accused]).labels, ['Seat 4']);
});

void test('a real table reads the roles players declared and no talk', () => {
  const { g } = night('hoflibrarian');
  g.bluffs = [];
  hms(g).claimed = { [seatId(8)]: { magistrate: 1 } };
  assert.equal(tableOf(g).covers.get(seatId(8)), 'magistrate');
});

// ---- Policies --------------------------------------------------------------

/** The step for seat 1's ability, used on these seats, once it is due. */
function turn(
  g: Game,
  d: Parameters<typeof propose>[1],
  on: number[],
  policy?: string,
) {
  const me = g.players[0];
  const state = policy
    ? { ...d, policy, tuning: POLICIES[policy] && { ...POLICIES[policy] } }
    : d;
  g.director = { policy: state.policy, round: d.round };
  const mine = `${me.role}:${me.id}`;
  g.nightChoices = {
    [mine]: {
      id: 'c',
      target: on.length ? seatId(on[0]) : '',
      ...(on[1] && { target2: seatId(on[1]) }),
    },
  } as never;
  g.nightChoiceTasks = [];
  g.done = tasks(g)
    .map((t) => t.key)
    .filter((key) => key !== mine);
  const draws: Draws = [];
  const p = propose(g, state, 1, g.nightChoiceDeadline! + 1, draws);
  assert.ok(
    p && 'step' in p && p.step.kind === 'night-task',
    JSON.stringify(p),
  );
  return { step: p.step, draws, key: p.key, fact: p.fact };
}

void test('a game begun under the policy before keeps its settings', () => {
  assert.deepEqual(POLICIES[THIRD_POLICY].favor, UNBLENDED);
  const { g, d } = night('carpenter');
  const { draws } = turn(g, d, [], THIRD_POLICY);
  assert.equal(draws[0].like, undefined);
  const now = turn(g, d, []);
  assert.ok(now.draws[0].like);
  // The seed settles the kind, so it is the same each time.
  const { key } = now;
  assert.equal(seededShare(d.seed, key), seededShare(d.seed, key));
  const shares = Array.from({ length: 400 }, (_, i) =>
    seededShare('s', `${i}`),
  );
  const mean = shares.reduce((a, b) => a + b) / shares.length;
  assert.ok(
    shares.every((x) => x >= 0 && x < 1) && Math.abs(mean - 0.5) < 0.05,
  );
});

void test('Neutral and games begun under earlier versions still draw evenly', () => {
  for (const policy of [NEUTRAL_POLICY, SECOND_POLICY, FIRST_POLICY]) {
    const { g, d } = night('detective');
    const { step, draws, key } = turn(g, d, [2, 3], policy);
    assert.equal(step.fields.info, neutralPick(['No', 'Yes'], d.seed, key));
    assert.deepEqual(draws, [
      { from: ['No', 'Yes'], picked: step.fields.info },
    ]);
  }
  assert.ok(POLICIES[POLICY_VERSION].favor);
  assert.equal(POLICIES[SECOND_POLICY].favor, undefined);
});

void test('the same secret gives the same answer, and what is false is kept as unsound', () => {
  const { g, d } = night('detective');
  const [a, b] = [turn(g, d, [2, 3]), turn(g, d, [2, 3])];
  assert.deepEqual(a, b);
  assert.deepEqual(
    [a.fact!.ability, a.fact!.answer, a.fact!.sound],
    ['detective', 'Yes', false],
  );
  // A working ability is told the truth and draws nothing.
  g.players[0].feared = false;
  const { step, draws } = turn(g, d, [2, 3]);
  assert.equal(step.fields.info, undefined);
  assert.deepEqual(draws, []);
});
