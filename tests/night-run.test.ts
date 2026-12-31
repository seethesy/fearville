// The app finishes the night's tasks that leave nothing to decide. Over many
// random nights of every script it must come to exactly what the Storyteller
// comes to by hand, and no player may see that it did, or that it waits.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame,
  newPlayer,
  type Command,
  type Field,
  type Game,
  type RoleScript,
} from '../lib/game/types.ts';
import { execute, tasks } from '../lib/game/engine.ts';
import {
  executeAtTable,
  playNight,
  tasksFinished,
} from '../lib/game/engine/night-run.ts';
import { healthy } from '../lib/game/engine/shared.ts';
import { pendingDeath, registersEvil } from '../lib/game/hms.ts';
import { view } from '../lib/game/view.ts';
import { openLastChoice } from '../lib/game/rules/choices.ts';
import { awaitingTarget, newTargets } from '../lib/game/rules/target.ts';
import { nightOrWinner } from './end-day.ts';
import { removeMember } from '../lib/game/membership.ts';
import { settled } from './night-answer.ts';
import { someGuesses, someSends } from './guesses.ts';
import {
  fillRequiredPicks,
  randomizeRoles,
  seeded,
  storytellerPicks,
} from './setup-picks.ts';

const host = { id: 'host', host: true };
type Run = typeof execute;

/** Runs a command as the table does: a refused one leaves no trace. */
function attempt(g: Game, c: Command, now: number, run: Run) {
  const next = structuredClone(g);
  run(next, host, c, now);
  for (const key of Object.keys(g))
    if (!(key in next)) delete (g as unknown as Record<string, unknown>)[key];
  Object.assign(g, next);
}

// What the Storyteller sends for the open task: the form as it stands, the
// truth where an answer has to be chosen, and for an empty list the first
// player the rules take. It depends on the game alone, so two copies of one
// game get the same answers.
function byHand(g: Game, now: number, run: Run = execute) {
  const task = tasks(g).find((t) => !t.done)!;
  const state = view(g, host, 1, now);
  const fields: Field[] = state.controls.find(
    (c) => c.action === 'night',
  )!.fields;
  // An empty list takes its first open option that no other field has yet.
  const form = (all: boolean) => {
    const values: Record<string, unknown> = {};
    for (const f of fields)
      values[f.key] =
        f.value || !(f.required || all)
          ? (f.value ?? '')
          : (f.options?.find(
              (o) =>
                o.value &&
                !o.disabled &&
                !Object.values(values).includes(o.value),
            )?.value ?? '');
    return values;
  };
  const stars: Record<string, string> = {};
  if (fields.some((f) => f.key === 'star1')) {
    const others = g.players.filter((q) => q.id !== task.player);
    const evil = others.filter((q) => registersEvil(g, q));
    const good = others.filter((q) => !registersEvil(g, q));
    [stars.star1, stars.star2, stars.star3] = [
      ...new Set(
        [...evil.slice(0, 1), ...good.slice(0, 2), ...others].map((q) => q.id),
      ),
    ];
  }
  const own = {
    ...stars,
    action: 'night',
    task: task.key,
    night: g.night,
    choiceId: state.nightConfirmation?.choice?.id ?? '',
    poisonAcknowledged: true,
  };
  const empty = fields.filter((f) => !f.value && f.options?.length);
  const tries: Record<string, unknown>[] = [form(false)];
  const free = (f: Field | undefined) =>
    f?.options?.filter((o) => o.value && !o.disabled).map((o) => o.value) ?? [];
  for (const f of empty)
    for (const value of free(f)) tries.push({ ...form(true), [f.key]: value });
  for (const a of free(empty[0]))
    for (const b of free(empty[1]))
      if (a !== b)
        tries.push({ ...form(true), [empty[0].key]: a, [empty[1].key]: b });
  let refused: unknown;
  for (const values of tries)
    try {
      attempt(g, settled(g, { ...values, ...own }, now), now, run);
      return;
    } catch (error) {
      refused ??= error;
    }
  throw refused;
}

/** Every open choice, picked at random; a few players send nothing. */
function choices(g: Game, pick: () => number, now: number) {
  const sent: { seat: string; command: Command }[] = [];
  const silent = new Set<string>();
  for (;;) {
    const p = g.players.find((q) => {
      if (silent.has(q.id)) return false;
      const c = view(g, { id: q.id, host: false }, 1, now).nightChoice;
      return c && !g.nightChoices?.[c.task];
    });
    if (!p) return sent;
    const choice = view(g, { id: p.id, host: false }, 1, now).nightChoice!;
    silent.add(p.id);
    if (pick() < 0.06) continue;
    const ids = choice.options
      .filter((o) => o.eligible !== false)
      .map((o) => ({ id: o.id, at: pick() }))
      .sort((a, b) => a.at - b.at)
      .map((o) => o.id)
      .slice(0, choice.count ?? 0);
    const short = ids.length < (choice.min ?? choice.count ?? 0);
    if (short && !choice.optional) continue;
    const guesses = someGuesses(choice, pick);
    // Of the abilities a Wukong holds, sometimes one instead of the visit.
    const held = choice.uses?.[Math.floor(pick() * choice.uses.length * 2)];
    const guess = held?.asks && someGuesses(held.asks, pick);
    const use = held && {
      role: held.role,
      ...(held.asks?.count && { target: ids[0] ?? '' }),
      ...(guess && { guesses: guess }),
    };
    const command: Command = {
      action: 'nightChoice',
      task: choice.task,
      round: choice.round,
      target: use ? '' : (ids[0] ?? ''),
      target2: ids[1] ?? '',
      ...(use && { use }),
      target3: ids[2] ?? '',
      ...(choice.pick && {
        pick: choice.pick.options[
          Math.floor(pick() * choice.pick.options.length)
        ]?.value,
      }),
      ...(choice.text && { text: 'Who can I trust?' }),
      ...(guesses && { guesses }),
      ...(((choice.guesses && !guesses) ||
        short ||
        (choice.optional && pick() < 0.3)) && {
        pass: true,
      }),
    };
    try {
      attempt(g, command, now, (x, _, c, at) =>
        execute(x, { id: p.id, host: false }, c, at),
      );
      sent.push({ seat: p.id, command });
    } catch {
      // A pair the rules refuse: this player sends nothing.
    }
  }
}

/** A Vayu chooses once every other choice is in, the same at both tables: each
 * visitor goes on to the first player on offer. */
function chooseLast(g: Game, now: number) {
  openLastChoice(g, now);
  for (const { id } of g.players.filter((p) => p.role === 'vayu')) {
    const actor = { id, host: false };
    const choice = view(g, actor, 1, now).nightChoice;
    const sends = someSends(choice);
    if (!choice || !sends || g.nightChoices?.[choice.task]) continue;
    const { task, round } = choice;
    execute(g, actor, { action: 'nightChoice', task, round, sends }, now);
  }
}

function settleDeaths(g: Game, now: number) {
  for (let d = pendingDeath(g); d; d = pendingDeath(g)) {
    const fields = view(g, host, 1, now).controls.find(
      (c) => c.action === 'resolveDeath',
    )!.fields;
    const values = Object.fromEntries(
      fields.map((f) => [
        f.key,
        f.value || !f.required
          ? (f.value ?? '')
          : (f.options?.find((o) => o.value)?.value ?? ''),
      ]),
    );
    execute(g, host, { ...values, action: 'resolveDeath', death: d.id }, now);
  }
}

const NOISE =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|"(at|date|sent|now)":\d+/g;
const plain = (value: unknown): unknown =>
  JSON.parse(
    JSON.stringify(value ?? null).replace(NOISE, (m) =>
      m.startsWith('"') ? '"at":0' : '',
    ),
  );
/** All of the game that the night's tasks can change. */
function outcome(g: Game) {
  const {
    history: _history,
    decisions: _decisions,
    nightHold: _hold,
    nightByHand: _hand,
    nightResults,
    messages,
    ...rest
  } = g;
  return plain({
    ...rest,
    results: Object.fromEntries(
      Object.entries(nightResults ?? {}).map(
        ([key, { auto: _auto, ...result }]) => [key, result],
      ),
    ),
    // Each player's own, in the order they read them.
    told: g.players.map((p) =>
      messages.filter((m) => m.to === p.id).map(({ id: _id, ...m }) => m),
    ),
  });
}
const seats = (g: Game) => g.players.map((p) => ({ id: p.id, host: false }));
const views = (g: Game, now: number) =>
  seats(g).map((a) => JSON.stringify(view(g, a, 1, now)));

/** Roles the Storyteller answers whatever their player's state. */
const THEIRS = [
  'hoflibrarian',
  'teacher',
  'mayor',
  'asterism',
  'constellation',
];

type Tally = { auto: number; nights: number };

/** One night both ways, from the moment it begins; leaves `g` at dawn. */
function night(g: Game, pick: () => number, tally: Tally, label: string) {
  const start = g.nightChoiceDeadline! - 30_000;
  const later = g.nightChoiceDeadline! + 120_000;
  const manual = structuredClone(g);
  playNight(g, start);
  // Before the choices only the introductions are told.
  const asked = view(g, host, 1, start).tasks.some((t) => t.asksChoice);
  if (asked)
    assert.deepEqual(
      g.done.filter((key) => !['minioninfo', 'demoninfo'].includes(key)),
      manual.done,
      label,
    );
  assert.ok(
    !tasks(g).some(
      (t) => !t.done && ['minioninfo', 'demoninfo'].includes(t.key),
    ),
    label,
  );
  for (const { seat, command } of choices(g, pick, start))
    execute(manual, { id: seat, host: false }, command, start);

  // By hand, one task after another.
  chooseLast(manual, later);
  for (let i = 0; !tasksFinished(manual); i++) {
    assert.ok(i < 60, `${label}: by hand the night ends`);
    byHand(manual, later);
    chooseLast(manual, later);
  }

  // By the app, which stops where the Storyteller has to decide.
  chooseLast(g, later);
  const before = views(g, later);
  let reached = g.hms?.channel?.night === g.night;
  let visited = false;
  const told = g.messages.length;
  for (let i = 0; ; i++) {
    assert.ok(i < 60, `${label}: the app's night ends`);
    playNight(g, later);
    const saved = JSON.stringify(g);
    assert.equal(playNight(g, later), false, `${label}: once`);
    assert.equal(JSON.stringify(g), saved);
    if (tasksFinished(g)) break;
    // Nobody can tell that a task was finished, or by whom, or who is next.
    // Only a Medium who had to wait for another player's visit reaches somebody
    // this late, which the two of them see.
    const { channel } = g.hms ?? {};
    const now = views(g, later);
    if (channel?.night === g.night && !reached) {
      reached = true;
      for (const [i, p] of g.players.entries())
        if ([channel.a, channel.b].includes(p.id)) before[i] = now[i];
    }
    // A Vayu whose ability fails reads who visits them once the Storyteller
    // has made the list, and chooses then.
    const vayu = g.players.findIndex((p) => p.role === 'vayu');
    if (vayu >= 0 && !visited && now[vayu] !== before[vayu]) {
      visited = true;
      before[vayu] = now[vayu];
    }
    assert.deepEqual(now, before, label);
    const task = tasks(g).find((t) => !t.done)!;
    const me = g.players.find((p) => p.id === task.player);
    const open = !THEIRS.includes(task.role) && me && healthy(me);
    // A working player who chose leaves something open only where a new
    // Fractured player gets a second role, for a Prophet's neighbor, when a
    // Detective asks about a Sinful player, when an Oracle's question depends on
    // one, or when the visit itself brings the fear of Phobos.
    if (open && g.nightChoices?.[task.key])
      assert.ok(
        ['hexer', 'prophet', 'astrologist'].includes(task.role) ||
          (task.role === 'detective' &&
            [
              g.nightChoices[task.key].target,
              g.nightChoices[task.key].target2,
            ].some(
              (id) => g.players.find((p) => p.id === id)?.curse === 'sinful',
            )) ||
          (task.role === 'oracle' &&
            g.players.some((p) => p.curse === 'sinful')) ||
          g.players.some((p) => p.role === 'phobos'),
        `${label}: ${task.key}`,
      );
    byHand(g, later, executeAtTable);
    chooseLast(g, later);
  }
  assert.equal(g.nightHold, undefined, label);
  assert.ok(
    g.messages.slice(told).every((m) => m.at === later),
    `${label}: everybody is told at the same moment`,
  );
  tally.nights++;
  tally.auto += Object.values(g.nightResults ?? {}).filter(
    (r) => r.auto,
  ).length;
  assert.deepEqual(g.done, manual.done, `${label}: the order`);
  assert.deepEqual(outcome(g), outcome(manual), label);

  // The deaths and the dawn are the Storyteller's, and come out the same.
  for (const x of [g, manual]) {
    if (tasks(x).some((t) => !t.done)) byHand(x, later);
    settleDeaths(x, later);
    // The same new target at both, for an Executioner who lost theirs.
    for (const p of awaitingTarget(x))
      execute(
        x,
        host,
        { action: 'newTarget', player: p.id, target: newTargets(x, p)[0].id },
        later,
      );
    if (x.phase === 'night') execute(x, host, { action: 'dawn' }, later);
  }
  assert.deepEqual(outcome(g), outcome(manual), `${label}: after the dawn`);
  const [mine, theirs] = [g, manual].map((x) =>
    seats(x).map((a) => plain(view(x, a, 1, later))),
  );
  assert.deepEqual(mine, theirs, label);
}

/** A day on which the town may execute somebody. */
function day(g: Game, pick: () => number, now: number) {
  // Whoever dies in Discovery goes first, with what their death asks for.
  if (view(g, host, 1, now).controls.some((c) => c.action === 'eclipseFalls'))
    execute(g, host, { action: 'eclipseFalls', confirm: true }, now);
  settleDeaths(g, now);
  execute(g, host, { action: 'overridePhase', phase: 'dayReview' }, now);
  const living = g.players.filter((p) => p.alive);
  if (pick() < 0.7)
    execute(
      g,
      host,
      {
        action: 'execute',
        target: living[Math.floor(pick() * living.length)].id,
      },
      now,
    );
  settleDeaths(g, now);
  if (g.phase === 'dayReview') nightOrWinner(g, now);
}

function play(script: RoleScript, n: number, seed: string, tally: Tally) {
  const label = `${script} ${n} ${seed}`;
  const pick = seeded(label);
  const g = newGame('NIGHT', 'Host');
  g.script = script;
  g.players = Array.from({ length: n }, (_, i) => ({
    ...newPlayer('P' + (i + 1), i + 1),
    id: 's' + (i + 1),
  }));
  let now = 1_000_000;
  randomizeRoles(g, now, seed);
  execute(g, host, { ...storytellerPicks(g), action: 'start' }, now);
  for (let round = 1; round < 8 && g.phase === 'night'; round++) {
    night(g, pick, tally, `${label} night ${round}`);
    now = (g.deadline ?? now) + 1_000_000;
    if ((g.phase as string) !== 'ended') day(g, pick, now);
  }
}

const TABLES: [RoleScript, number][] = [
  ['horrors', 6],
  ['horrors', 10],
  ['horrorsPlus', 9],
  ['horrorsPlus', 15],
  ['holyMoonStars', 6],
  ['holyMoonStars', 10],
  ['celestialsPlus', 9],
  ['celestialsPlus', 16],
];
for (const [tier, from, to] of [
  ['', 0, 3],
  [' [slow]', 3, 25],
] as const)
  for (const [script, n] of TABLES)
    void test(`${script} at ${n}, games ${from + 1} to ${to}: the app's night is the Storyteller's, task for task${tier}`, () => {
      const tally: Tally = { auto: 0, nights: 0 };
      for (let i = from; i < to; i++) play(script, n, String(i), tally);
      assert.ok(tally.auto > tally.nights, 'the app does most of the night');
    });

// ---- One night at a table, command by command --------------------------------

const ROSTER = [
  'doctor', // 1
  'judge', // 2
  'detective', // 3
  'watchman', // 4
  'mortician', // 5
  'apothecary', // 6
  'basilisk', // 7
  'monster', // 8
];
const at = 1_000_000;
/** What the table does with every command: the app's part follows it. */
function act(g: Game, seat: number, c: Command, now = at) {
  const actor = seat ? { id: 's' + seat, host: false } : host;
  const summary = executeAtTable(g, actor, c, now);
  playNight(g, now);
  return summary;
}
function table(prepare: (g: Game) => void = () => {}, roles = ROSTER) {
  const g = newGame('NIGHT', 'Host');
  g.script = 'horrors';
  g.players = roles.map((r, i) => ({
    ...newPlayer('P' + (i + 1), i + 1),
    id: 's' + (i + 1),
    role: r,
    shown: r,
  }));
  prepare(g);
  fillRequiredPicks(g);
  act(g, 0, { action: 'start', override: true });
  return g;
}
/** The first night's choices, the Judge's last. */
function chooseAll(g: Game, now = at) {
  const choose = (seat: number, target: number, target2 = 0) => {
    const c = view(g, { id: 's' + seat, host: false }, 1, now).nightChoice!;
    act(
      g,
      seat,
      {
        action: 'nightChoice',
        task: c.task,
        round: c.round,
        target: 's' + target,
        target2: target2 ? 's' + target2 : '',
      },
      now,
    );
  };
  choose(3, 1, 2);
  choose(6, 4);
  choose(7, 5);
  choose(2, 7, 8);
}
const told = (g: Game, seat: number) =>
  g.messages.filter((m) => m.to === 's' + seat).map((m) => m.text);
const drunkJudge = (g: Game) => {
  g.players[1].curse = 'drunk';
};
const open = (g: Game) => tasks(g).find((t) => !t.done)?.key;

void test('the Haunt and the Horror meet at nightfall, and a table of six has no introductions', () => {
  const g = table();
  assert.deepEqual([...g.done].sort(), ['demoninfo', 'minioninfo']);
  assert.match(told(g, 7).join(), /P8/);
  assert.match(told(g, 8).join(), /P7/);
  assert.ok(view(g, { id: 's8', host: false }, 1, at).nightIntroduction);
  // They are part of the night's beginning, not a decision to take back.
  assert.ok(g.history.every((h) => !/ntroduc/.test(h.text)));
  const six = table(
    undefined,
    ROSTER.filter((r) => r !== 'mortician' && r !== 'watchman'),
  );
  assert.deepEqual(six.done, []);
});

void test('with nothing left to decide the night runs from the last choice to the dawn', () => {
  const g = table();
  chooseAll(g);
  assert.ok(tasksFinished(g));
  assert.match(told(g, 2).join(), /P7 and P8/);
  const rows = view(g, host, 1, at).tasks;
  for (const t of rows.filter((x) => x.key !== 'deaths')) {
    assert.ok(t.done && t.auto && t.result, t.key);
  }
  assert.ok(view(g, host, 1, at).dawnPlan, 'the dawn is the next tap');
  assert.equal(g.phase, 'night');
  assert.equal(g.nightHold, undefined);
});

void test('a Drunk Judge stops the night, and nobody is told anything until they are', () => {
  const g = table(drunkJudge);
  const heard = g.messages.length;
  chooseAll(g);
  assert.equal(open(g), 'judge:s2');
  assert.equal(g.messages.length, heard);
  assert.equal(
    view(g, host, 1, at).tasks.find((t) => !t.done)!.auto,
    undefined,
  );
  // The Storyteller answers a while later. Everybody hears at that moment.
  act(
    g,
    0,
    {
      action: 'night',
      task: 'judge:s2',
      night: 1,
      choiceId: g.nightChoices!['judge:s2'].id,
      target: 's7',
      target2: 's8',
      info: 'No',
    },
    at + 9_000,
  );
  assert.ok(tasksFinished(g));
  const news = g.messages.slice(heard);
  assert.deepEqual(
    new Set(news.map((m) => m.to)),
    new Set(['s2', 's3', 's6', 's7']),
  );
  assert.ok(news.every((m) => m.at === at + 9_000));
  assert.equal(g.nightResults!['judge:s2'].auto, undefined);
  assert.equal(g.nightResults!['detective:s3'].auto, true);
});

void test('a Sinful player in the Detective’s pair stops the night for the Storyteller, not for the players', () => {
  // The Detective of this table asks about the Doctor and the Judge.
  const g = table((x) => {
    x.players[0].curse = 'sinful';
  });
  const before = [1, 2, 3].map((n) =>
    JSON.stringify(view(g, { id: 's' + n, host: false }, 1, at).messages),
  );
  chooseAll(g);
  assert.equal(open(g), 'detective:s3');
  assert.deepEqual(
    [1, 2, 3].map((n) =>
      JSON.stringify(view(g, { id: 's' + n, host: false }, 1, at).messages),
    ),
    before,
  );
  act(g, 0, {
    action: 'night',
    task: 'detective:s3',
    night: 1,
    choiceId: g.nightChoices!['detective:s3'].id,
    target: 's1',
    target2: 's2',
    info: 'No',
  });
  assert.ok(tasksFinished(g));
  assert.match(told(g, 3).at(-1)!, /P1 and P2: No\./);
  // With the marked Villager beside them the answer is Yes by itself.
  const marked = table((x) => {
    x.players[0].curse = 'sinful';
    x.redHerring = 's2';
  });
  chooseAll(marked);
  assert.ok(tasksFinished(marked));
  assert.match(told(marked, 3).at(-1)!, /P1 and P2: Yes\./);
});

void test('a second device or a repeated command finishes no task twice', () => {
  const g = table(drunkJudge);
  chooseAll(g);
  const answer = {
    action: 'night',
    task: 'judge:s2',
    night: 1,
    choiceId: g.nightChoices!['judge:s2'].id,
    target: 's7',
    target2: 's8',
    info: 'No',
  };
  act(g, 0, answer);
  const after = JSON.stringify(g);
  const again = structuredClone(g);
  assert.throws(() => act(again, 0, answer), /no longer|already|Tonight|task/i);
  assert.equal(playNight(g, at + 1), false);
  assert.equal(JSON.stringify(g), after);
  for (const seat of [2, 3, 6, 7])
    assert.equal(new Set(told(g, seat)).size, told(g, seat).length);
});

void test('taking a step back returns the tasks to the Storyteller, who sets the night going again', () => {
  const g = table(drunkJudge);
  chooseAll(g);
  const before = g.history.find(
    (h) => JSON.parse(h.before).done.length === 2 && /Basilisk/.test(h.text),
  )!;
  assert.ok(before, 'an automatic task is a decision like any other');
  act(g, 0, { action: 'rewind', history: before.id }, at + 1);
  assert.equal(open(g), 'basilisk:s7');
  assert.equal(playNight(g, at + 2), false, 'the app leaves it alone');
  act(
    g,
    0,
    {
      action: 'night',
      task: 'basilisk:s7',
      night: 1,
      choiceId: g.nightChoices!['basilisk:s7'].id,
      target: 's4',
    },
    at + 3,
  );
  // From there the app goes on, up to the Judge again.
  assert.equal(g.players[3].feared, true);
  assert.equal(g.nightResults!['detective:s3'].auto, true);
  assert.equal(open(g), 'judge:s2');
});

void test('a night half resolved by hand in a saved game goes on by itself', () => {
  const g = table(drunkJudge);
  chooseAll(g);
  // As a game saved between two tasks: its answers were sent one by one.
  const saved = JSON.parse(JSON.stringify(g)) as Game;
  delete saved.nightHold;
  delete saved.nightByHand;
  for (const r of Object.values(saved.nightResults ?? {})) delete r.auto;
  saved.done = ['minioninfo', 'demoninfo', 'basilisk:s7'];
  assert.equal(playNight(saved, at + 5), true);
  assert.equal(open(saved), 'judge:s2');
});

void test('a task put off leaves the rest of the night to the Storyteller until it is done', () => {
  const g = table(drunkJudge);
  chooseAll(g);
  const heard = g.messages.length;
  act(g, 0, { action: 'nightDefer', task: 'judge:s2', night: 1 }, at + 1);
  // A later answer could hang on the visit nobody has settled yet.
  assert.equal(open(g), 'apothecary:s6');
  assert.equal(g.messages.length, heard);
  const finish = (task: string, fields: object) =>
    act(
      g,
      0,
      {
        action: 'night',
        task,
        night: 1,
        choiceId: g.nightChoices![task].id,
        ...fields,
      },
      at + 2,
    );
  finish('apothecary:s6', { target: 's4' });
  assert.equal(g.nightResults!['apothecary:s6'].auto, undefined);
  assert.equal(open(g), 'judge:s2');
  finish('judge:s2', {
    target: 's7',
    target2: 's8',
    info: 'No',
  });
  assert.ok(tasksFinished(g));
});

void test('the choices close when the last player still choosing leaves the table', () => {
  const g = table(drunkJudge);
  const choose = (seat: number, target: number, target2 = 0) => {
    const c = view(g, { id: 's' + seat, host: false }, 1, at).nightChoice!;
    return act(g, seat, {
      action: 'nightChoice',
      task: c.task,
      round: c.round,
      target: 's' + target,
      target2: target2 ? 's' + target2 : '',
    });
  };
  choose(3, 1, 2);
  choose(7, 5);
  choose(2, 7, 8);
  act(g, 0, { action: 'pause' }, at);
  assert.equal(open(g), 'basilisk:s7');
  removeMember(g, host, 's6', at);
  assert.equal(playNight(g, at), true);
  assert.equal(open(g), 'judge:s2');
  assert.throws(() => choose(2, 7, 1));
  assert.equal(playNight(g, at + 2), false);
});

void test('a practice table has no clock, so the app waits for every choice', () => {
  const g = table((x) => (x.sandbox = true));
  assert.equal(open(g), 'basilisk:s7');
  chooseAll(g);
  assert.ok(tasksFinished(g));
});
