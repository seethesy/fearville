// Every Standard setup the server runs, five to ten seats, played to the
// end at a table with everything around it; and the roles and curses the
// server resolves beyond the Lanterns set, each at a dealt table with the
// seats chosen by the test.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDeal,
  chooseSetup,
  dealCandidates,
  dealPins,
  planDeal,
  type Deal,
} from '../lib/game/storyteller/deal.ts';
import {
  automaticIssue,
  declarationsSettle,
  enableAutomatic,
} from '../lib/game/storyteller/director.ts';
import { seatId, standardLobby } from '../lib/game/storyteller/fixture.ts';
import { neutralPick } from '../lib/game/storyteller/score.ts';
import {
  AUTOMATIC_SETUPS,
  setupById,
  setupMatching,
} from '../lib/game/storyteller/setups.ts';
import type { Game } from '../lib/game/types.ts';
import { FakeTable, SEED, type TableEvent } from './director-table.ts';
import {
  outcome,
  play,
  replayByHand,
  seat,
  type PlayScript,
} from './director-play.ts';
import { pilot, playOut, start } from './pilot-table.ts';

const NOW = 1_000;
const WINDOW = 60_000;
/** The first secret whose draw lands on the setup `id` at its size. */
function secretFor(id: string, word: string) {
  const players = setupById(id)!.players;
  for (let i = 0; ; i++) {
    const s = `${word}-${i}`;
    if (chooseSetup(s, players)?.id === id) return s;
  }
}
const player = (g: Game, n: number) =>
  g.players.find((p) => p.id === seatId(n))!;
const told = (g: Game, n: number) =>
  g.messages
    .filter((m) => m.to === seatId(n) && m.kind !== 'chat')
    .map((m) => m.text);
type StepEvent = Extract<TableEvent, { kind: 'step' }>;
const steps = (table: FakeTable) =>
  table.events.filter((e): e is StepEvent => e.kind === 'step');
const taskSteps = (table: FakeTable, task: string) =>
  steps(table).filter(
    (e) => e.step.kind === 'night-task' && e.step.task === task,
  );
const deathSteps = (table: FakeTable) =>
  steps(table).filter((e) => e.step.kind === 'death');
const fieldsOf = (e: StepEvent) =>
  ('fields' in e.step ? e.step.fields : {}) as Record<string, unknown>;

/**
 * A table the server runs, dealt exactly as the test says: `roles` by seat
 * (seat 1 first), the setup's curses on named seats, and the rest of the
 * deal's pins as given. The setup rules are checked as for any deal.
 */
function dealt(
  setupId: string,
  roles: string[],
  pins: Partial<Omit<Deal, 'setup' | 'roles'>> = {},
  timers: Record<string, number> = {},
  seed = SEED,
  scored = true,
) {
  const setup = setupById(setupId)!;
  const g = standardLobby(setup.players);
  Object.assign(g.timers, timers);
  const deal: Deal = {
    setup: setupId,
    roles,
    curses: [],
    fracturedRole: '',
    fracturedFirst: '',
    sinfulRole: '',
    sinfulSeat: 0,
    chargeRole: '',
    masks: [],
    ...pins,
  };
  applyDeal(g, deal, 1);
  const original = structuredClone(g);
  const table = FakeTable.automatic(seed, g, scored);
  ORIGINAL.set(table, original);
  return table;
}
/** The dealt game a table started from, as a human table would hold it. */
const ORIGINAL = new WeakMap<FakeTable, Game>();
const dealtCopy = (table: FakeTable) => byHand(ORIGINAL.get(table)!);
function byHand(g: Game): Game {
  const copy = structuredClone(g);
  delete copy.director;
  delete copy.automatic;
  return copy;
}
/**
 * A game the server already runs, dealt while the table's version still had
 * these roles: each seat's role is changed in the running game itself, which
 * no deal could do.
 */
function running(table: FakeTable, roles: Record<number, string>) {
  for (const g of [table.game, ORIGINAL.get(table)!])
    for (const [n, role] of Object.entries(roles)) {
      const p = player(g, Number(n));
      p.role = p.shown = role;
    }
  table.parts.save(table.game, table.meta!);
  return table;
}
const curse = (
  curse: Deal['curses'][number]['curse'],
  seat: number,
  role: string,
) => ({
  curse,
  seat,
  role,
});

// ---- Every setup, played through ------------------------------------------

void test('every listed setup is dealt and played to the end at a table the server runs, both ways the table can vote', async () => {
  for (const setup of AUTOMATIC_SETUPS)
    for (const execute of ['others', 'monster'] as const) {
      const label = `${setup.id} executing ${execute}`;
      const secret = secretFor(setup.id, execute);
      const p = pilot({ seats: setup.players, secret: () => secret });
      let dealtGame: Game | undefined;
      const started = p.table.started;
      p.table.started = async (g) => {
        dealtGame = structuredClone(g);
        await started?.(g);
      };
      let now = await start(p, NOW);
      const first = p.table.game;
      assert.equal(
        setupMatching(
          first.players.map((x) => x.role),
          first.players.flatMap((x) => (x.curse ? [x.curse] : [])),
        )?.id,
        setup.id,
        label,
      );
      now = await playOut(p, now, { execute });
      const g = p.table.game;
      assert.equal(g.phase, 'ended', `${label}: ${JSON.stringify(g.director)}`);
      assert.ok(g.winner, label);
      // Executing others, the game runs through the first night's order and
      // the other nights' at least once.
      if (execute === 'others') assert.ok(g.night >= 2, label);
      else assert.match(g.winner!, /^Good/, label);
      const { games } = p.recorded();
      assert.equal(games.length, 1, label);
      assert.equal(games[0].storyteller, 'ai', label);
      assert.equal(games[0].players, setup.players, label);
      // A Storyteller replaying every step by hand at a human table from
      // the same deal reaches the same outcome.
      const events = p.table.events.filter(
        (e) => e.kind !== 'act' || e.command.action !== 'startAutomatic',
      );
      assert.deepEqual(
        outcome(replayByHand(events, byHand(dealtGame!))),
        outcome(g),
        label,
      );
    }
});

// ---- Doctor, Vigilante and Banshee (Locked doors), a running Hunter --------

const LOCKED_5 = ['doctor', 'carpenter', 'vigilante', 'banshee', 'wraith'];

void test('a Doctor prevents the Wraith’s kill; a working Hunter of a running game who dies at night takes the living Haunt with them', async () => {
  const table = running(dealt('horrors-5-locked-doors', LOCKED_5), {
    3: 'hunter',
  });
  const script: PlayScript = {
    nights: {
      2: { 5: [3], 1: [3] },
      3: { 5: [3], 1: [2] },
    },
    days: {},
  };
  await play(table, script, {
    until: (t) => t.game.night === 3 && t.game.phase !== 'night',
  });
  const g = table.game;
  assert.equal(g.director?.pause, undefined);
  // Night 2: saved. Nobody dies, no Haunt is picked.
  const [saved, taken] = deathSteps(table);
  assert.equal(saved.before.night, 2);
  assert.deepEqual(fieldsOf(saved), {});
  // Night 3: the Hunter dies and the Banshee, the one living Haunt, with them.
  assert.equal(taken.before.night, 3);
  assert.equal(fieldsOf(taken).hunterHaunt, seatId(4));
  assert.deepEqual(
    g.players.map((p) => p.alive),
    [true, true, false, false, true],
  );
  assert.deepEqual(
    outcome(replayByHand(table.events, dealtCopy(table))),
    outcome(g),
  );
});

void test('an executed Banshee fears every Villager that night, so the Doctor’s save fails', async () => {
  const table = dealt('horrors-5-locked-doors', LOCKED_5);
  const script: PlayScript = {
    nights: { 2: { 5: [2], 1: [2] } },
    days: { 1: [{ by: 1, target: 4, yes: [1, 2, 3] }] },
  };
  await play(table, script, {
    until: (t) => t.game.night === 2 && t.game.phase !== 'night',
  });
  const g = table.game;
  assert.equal(g.director?.pause, undefined);
  assert.equal(player(g, 4).alive, false);
  assert.ok(
    g.log.some(
      (l) =>
        l.text === 'Banshee executed: every Villager is feared on Night 2.',
    ),
  );
  // The feared Doctor's save does not hold: the Carpenter dies.
  assert.equal(player(g, 2).alive, false);
});

// ---- Basilisk, Lamplighter, Detective (Fear and fire) ----------------------

void test('a Basilisk’s fear makes the Detective’s answer a coin where nothing is scored; the Lamplighter learns it; no ability acts before its first night', async () => {
  const roles = ['carpenter', 'detective', 'apothecary', 'basilisk', 'monster'];
  const pins = { sinfulRole: 'apothecary', sinfulSeat: 3 };
  const table = dealt('horrors-5-fear-and-fire', roles, pins, {}, SEED, false);
  const script: PlayScript = {
    nights: { 1: { 4: [2], 2: [1, 3], 3: [2] } },
    days: {},
  };
  await play(table, script, { until: (t) => t.game.phase !== 'night' });
  const g = table.game;
  assert.equal(g.director?.pause, undefined);
  // Seat 3 is the Sinful Villager, so the true answer is Yes; the feared
  // Detective gets the coin, recorded as unsound.
  const coin = neutralPick(
    ['No', 'Yes'],
    SEED,
    `${table.record.round}/n1/detective:s2`,
  );
  assert.equal(told(g, 2).at(-1), `Seat 1 and Seat 3: ${coin}.`);
  const fact = table.record.facts.find((f) => f.ability === 'detective')!;
  assert.deepEqual([fact.sound, fact.answer], [false, coin]);
  assert.equal(told(g, 3).at(-1), 'Is Seat 2 feared tonight? Yes.');
  // The Monster acts after the first night: no step stands in for it on the
  // first.
  assert.deepEqual(
    steps(table)
      .filter((e) => e.step.kind === 'night-task')
      .map((e) => (e.step as { task: string }).task),
    ['basilisk:s4', 'carpenter:s1', 'detective:s2', 'apothecary:s3'],
  );
});

// ---- Judge, Drunk, running Tracker, hidden Wraith (Locked doors) ----------

void test('the Judge is told alignments, a Drunk Doctor’s save fails, and a hidden Wraith visit is unseen by the Tracker of a running game', async () => {
  const roles = [
    'doctor',
    'judge',
    'vigilante',
    'pastor',
    'hoflibrarian',
    'banshee',
    'wraith',
  ];
  const table = running(
    dealt('horrors-7-locked-doors', roles, {
      curses: [curse('drunk', 1, 'doctor')],
      masks: ['detective', 'watchman', 'teacher'],
    }),
    { 3: 'hunter', 4: 'tracker' },
  );
  const script: PlayScript = {
    nights: {
      1: { 2: [6, 7] },
      2: { 2: [1, 7], 7: [3], 1: [3], 4: [7] },
    },
    days: {},
  };
  // The Wraith hides on the second night.
  const hide = table.act.bind(table);
  table.act = (actor, c, now) =>
    hide(
      actor,
      actor.id === seatId(7) && c.action === 'nightChoice'
        ? { ...c, flag: true }
        : c,
      now,
    );
  await play(table, script, {
    until: (t) => t.game.night === 2 && t.game.phase !== 'night',
  });
  const g = table.game;
  assert.equal(g.director?.pause, undefined);
  assert.deepEqual(
    told(g, 2).filter((t) => t.startsWith('Seat')),
    [
      'Seat 6 and Seat 7 are the same alignment.',
      'Seat 1 and Seat 7 are different alignments.',
    ],
  );
  // The Drunk Doctor is told the usual words, but the Hunter dies, and the
  // Banshee with them.
  assert.equal(told(g, 1).at(-1), 'You visit Seat 3 to save them tonight.');
  assert.deepEqual([player(g, 3).alive, player(g, 6).alive], [false, false]);
  assert.equal(fieldsOf(deathSteps(table)[0]).hunterHaunt, seatId(6));
  // The hidden visit leaves no trace for the Tracker.
  assert.equal(told(g, 4).at(-1), 'Seat 7 visited nobody tonight.');
  assert.deepEqual(
    outcome(replayByHand(table.events, dealtCopy(table))),
    outcome(g),
  );
});

// ---- Mortician, Watchman, Amnesiac (Lanterns) -----------------------------

void test('the Mortician learns the roles that visited a dead player; an Amnesiac is told only the bare answer', async () => {
  const roles = [
    'detective',
    'mortician',
    'apothecary',
    'teacher',
    'succubus',
    'monster',
  ];
  const table = dealt('horrors-6-lanterns', roles, {
    sinfulRole: 'teacher',
    sinfulSeat: 4,
  });
  // The Monster's kill frightens a neighbor of the victim: seat 4's are the
  // Lamplighter and the Succubus, and neither bears on the Mortician.
  const script: PlayScript = {
    nights: {
      1: { 1: [2, 5], 3: [1], 5: [1] },
      2: { 6: [4], 1: [4, 6], 3: [1], 5: [1] },
      3: { 2: [4], 1: [2, 5], 6: [3], 3: [1], 5: [1] },
    },
    days: {},
  };
  await play(table, script, {
    until: (t) => t.game.night === 3 && t.game.phase !== 'night',
  });
  const g = table.game;
  assert.equal(g.director?.pause, undefined);
  assert.equal(
    told(g, 2).at(-1),
    'Roles that visited Seat 4 this game: Monster, Detective.',
  );

  const amnesiac = dealt(
    'horrors-7-lanterns',
    [
      'detective',
      'watchman',
      'hoflibrarian',
      'teacher',
      'carpenter',
      'succubus',
      'monster',
    ],
    {
      curses: [curse('amnesiac', 1, 'detective')],
      sinfulRole: 'carpenter',
      sinfulSeat: 5,
      masks: ['doctor', 'judge', 'vigilante'],
    },
  );
  await play(
    amnesiac,
    {
      nights: {
        1: { 1: [3, 7], 6: [1] },
        2: { 7: [4], 2: [4], 1: [2, 5], 6: [1] },
      },
      days: {},
    },
    { until: (t) => t.game.night === 2 && t.game.phase !== 'night' },
  );
  assert.equal(amnesiac.game.director?.pause, undefined);
  assert.deepEqual(
    told(amnesiac.game, 1).filter((t) => t.startsWith('Seat')),
    ['Seat 3 and Seat 7: Yes.', 'Seat 2 and Seat 5: Yes.'],
  );
  assert.equal(
    told(amnesiac.game, 2).at(-1),
    'Visitors to Seat 4 tonight: Seat 7.',
  );
});

// ---- Fractured ------------------------------------------------------------

void test('a Fractured player is told tonight’s role at nightfall and chooses for it with everybody else', async () => {
  const roles = [
    'detective',
    'doctor',
    'teacher',
    'apothecary',
    'mortician',
    'executioner',
    'basilisk',
    'monster',
  ];
  const table = dealt('horrors-8-fear-and-fire', roles, {
    curses: [curse('fractured', 2, 'doctor')],
    fracturedRole: 'watchman',
    fracturedFirst: 'watchman',
    sinfulRole: 'teacher',
    sinfulSeat: 3,
    chargeRole: 'apothecary',
    masks: ['judge', 'vigilante', 'pastor'],
  });
  const script: PlayScript = {
    nights: {
      1: { 1: [3, 5], 4: [1], 7: [5] },
      2: { 8: [5], 1: [2, 4], 4: [2], 7: [4], 2: [8] },
    },
    days: {},
  };
  await play(table, script, {
    until: (t) => t.game.night === 2 && t.game.phase !== 'night',
  });
  const g = table.game;
  assert.equal(g.director?.pause, undefined);
  // Nothing is left to announce during a night.
  assert.deepEqual(taskSteps(table, 'fractured:s2'), []);
  const tonight = neutralPick(
    ['doctor', 'watchman'],
    SEED,
    `${table.record.round}/n2/fractured:s2`,
  );
  const [first, second] = steps(table).filter((e) => e.step.kind === 'day-end');
  assert.equal(first.before.night, 1);
  assert.deepEqual(first.step.kind === 'day-end' && first.step.roles, {
    fractured_s2: tonight,
  });
  assert.equal(second, undefined);
  // Their answer was one of the night's, inside the window everybody shares.
  const answered = table.events.find(
    (e): e is Extract<TableEvent, { kind: 'act' }> =>
      e.kind === 'act' &&
      e.actor.id === seatId(2) &&
      e.command.action === 'nightChoice' &&
      e.now >= first.now,
  )!;
  assert.equal(answered.command.task, `${tonight}:s2`);
  const resolved = taskSteps(table, `${tonight}:s2`).find(
    (e) => e.before.night === 2,
  )!;
  assert.ok(answered.now < resolved.before.nightChoiceDeadline!);
  assert.ok(table.events.indexOf(resolved) > table.events.indexOf(answered));
  assert.equal(fieldsOf(resolved).target, seatId(8));
  assert.equal(player(g, 2).fractured, 'watchman');
  assert.deepEqual(
    outcome(replayByHand(table.events, dealtCopy(table))),
    outcome(g),
  );
});

void test('a Fractured player who never answers stops the night, like any other seat', async () => {
  const roles = [
    'detective',
    'doctor',
    'teacher',
    'apothecary',
    'mortician',
    'executioner',
    'basilisk',
    'monster',
  ];
  const table = dealt('horrors-8-fear-and-fire', roles, {
    curses: [curse('fractured', 2, 'doctor')],
    fracturedRole: 'watchman',
    fracturedFirst: 'watchman',
    sinfulRole: 'teacher',
    sinfulSeat: 3,
    chargeRole: 'apothecary',
    masks: ['judge', 'vigilante', 'pastor'],
  });
  await play(
    table,
    {
      nights: {
        1: { 1: [3, 5], 4: [1], 7: [5] },
        2: { 8: [5], 1: [2, 4], 4: [2], 7: [4] },
      },
      days: {},
    },
    { until: (t) => t.game.night === 2 && t.game.phase !== 'night' },
  );
  const g = table.game;
  assert.equal(g.night, 2);
  assert.equal(g.phase, 'night');
  assert.equal(g.director?.pause?.reason, 'choice');
  const tonight = player(g, 2).fracturedTonight!;
  assert.deepEqual(Object.keys(g.director?.pause?.windows ?? {}), [
    `${tonight}:s2`,
  ]);
});

// ---- Vengeful -------------------------------------------------------------

const FIRE_7 = [
  'carpenter',
  'detective',
  'apothecary',
  'mortician',
  'teacher',
  'basilisk',
  'monster',
];
// Short days, so a day's own timers run out before a declaration's window.
const vengefulTable = () =>
  dealt(
    'horrors-7-fear-and-fire',
    FIRE_7,
    {
      curses: [curse('vengeful', 5, 'teacher')],
      sinfulRole: 'mortician',
      sinfulSeat: 4,
      masks: ['judge', 'vigilante', 'pastor'],
    },
    { discovery: 10, discussion: 10, nomination: 10, defense: 5, voting: 10 },
  );

void test('a Vengeful player killed at night keeps their declaration: the day does not end before their window, and the declaration kills', async () => {
  const table = vengefulTable();
  const script: PlayScript = {
    nights: {
      1: { 2: [1, 3], 3: [1], 6: [4] },
      2: { 7: [5], 1: [2], 2: [5, 7], 3: [5], 6: [1] },
    },
    days: {},
  };
  let now = await play(table, script, {
    until: (t) => t.game.phase === 'dayReview' && t.game.day === 2,
  });
  let g = table.game;
  assert.equal(player(g, 5).alive, false);
  const dawn = steps(table).find(
    (e) => e.step.kind === 'dawn' && e.before.night === 2,
  )!.now;
  assert.equal(g.hms?.owedSince?.[seatId(5)], dawn);
  const settle = declarationsSettle(g);
  assert.equal(settle, dawn + WINDOW);
  // Nothing the server does ends the day before the window.
  await table.alarm(settle - 1);
  assert.equal(table.game.phase, 'dayReview');
  await table.act(
    seat(5),
    { action: 'hagDeclare', target: seatId(1) },
    settle - 1,
  );
  g = table.game;
  assert.ok(
    g.messages.some(
      (m) =>
        m.to === 'all' &&
        /I am Vengeful and I declare that Seat 1 will die/.test(m.text),
    ),
  );
  now = await play(table, script, {
    from: settle - 1,
    until: (t) => t.game.phase === 'night',
  });
  g = table.game;
  assert.equal(player(g, 1).alive, false);
  assert.equal(g.night, 3);
  // Nothing is owed once declared: the day ends right after the death.
  assert.equal(g.hms?.hag?.[seatId(5)], undefined);
  const declared = table.events.findIndex(
    (e) => e.kind === 'act' && e.command.action === 'hagDeclare',
  );
  const ended = table.events.findIndex(
    (e) => e.kind === 'step' && e.step.kind === 'day-end' && e.before.day === 2,
  );
  assert.ok(declared > 0 && ended > declared);
  void now;
  assert.deepEqual(
    outcome(replayByHand(table.events, dealtCopy(table))),
    outcome(g),
  );
});

void test('an executed Vengeful player declares from the next morning; an unused window leaves the declaration with them', async () => {
  const table = vengefulTable();
  const script: PlayScript = {
    nights: {
      1: { 2: [1, 3], 3: [1], 6: [4] },
      2: { 7: [4], 1: [2], 2: [1, 7], 3: [1], 4: [5], 6: [1] },
      3: { 7: [3], 1: [2], 2: [1, 7], 3: [1], 6: [1] },
    },
    days: { 1: [{ by: 1, target: 5, yes: [1, 2, 3, 4] }] },
  };
  let now = await play(table, script, { until: (t) => t.game.night === 2 });
  let g = table.game;
  assert.equal(player(g, 5).alive, false);
  // The day did not end before the executed player's window.
  const executed = steps(table).find(
    (e) => e.step.kind === 'death' && e.before.day === 1,
  )!.now;
  const ended = steps(table)
    .filter((e) => e.step.kind === 'day-end' && e.before.day === 1)
    .at(-1)!.now;
  assert.ok(ended >= executed + WINDOW);
  // No declaration by night: the game went on without discarding it.
  assert.ok(g.hms?.hag?.[seatId(5)] !== undefined);
  now = await play(table, script, {
    from: now,
    until: (t) => t.game.phase === 'dayReview' && t.game.day === 2,
  });
  g = table.game;
  const dawn = steps(table).find(
    (e) => e.step.kind === 'dawn' && e.before.night === 2,
  )!.now;
  assert.equal(g.hms?.owedSince?.[seatId(5)], dawn);
  // The window passes unused: the day ends and the declaration stays owed.
  now = await play(table, script, {
    from: now,
    until: (t) => t.game.night === 3,
  });
  g = table.game;
  assert.ok(
    steps(table).find((e) => e.step.kind === 'day-end' && e.before.day === 2)!
      .now >=
      dawn + WINDOW,
  );
  assert.ok(g.hms?.hag?.[seatId(5)] !== undefined);
  now = await play(table, script, {
    from: now,
    until: (t) => t.game.phase === 'dayReview' && t.game.day === 3,
  });
  const settle = declarationsSettle(table.game);
  await table.act(
    seat(5),
    { action: 'hagDeclare', target: seatId(7) },
    Math.max(now, settle - 1),
  );
  g = table.game;
  assert.equal(g.hms?.hag?.[seatId(5)], undefined);
  // The target is Evil: the server settles that by itself, and the day ends.
  // The table hears only that no one died.
  await play(table, script, {
    from: Math.max(now, settle - 1),
    until: (t) => t.game.phase === 'night',
  });
  g = table.game;
  assert.equal(player(g, 7).alive, true);
  assert.equal(g.director?.pause, undefined);
  assert.equal(g.night, 4);
  const said = g.messages.filter((m) => m.to === 'all').map((m) => m.text);
  const at = said.findIndex((text) => /I am Vengeful and I declare/.test(text));
  assert.equal(said[at + 1], 'No one died.');
  assert.ok(g.log.some((l) => l.public && l.text === 'No one died.'));
  assert.doesNotMatch(
    JSON.stringify([
      g.messages,
      g.log.filter((l) => l.public),
      g.decisions?.map((d) => d.text),
    ]),
    /they are Evil|survives/,
  );
});

// ---- Sinful Curse and the Detective's Sinful Villager -----------------------

void test('the Sinful Curse never lands on the Detective’s Sinful Villager, and a deal that puts them together is refused', () => {
  const id = 'horrors-10-fear-and-fire';
  let seen = 0;
  for (let i = 0; seen < 300; i++) {
    const s = `sinful-${i}`;
    if (chooseSetup(s, 10)?.id !== id) continue;
    seen++;
    const pins = dealPins(s, 10)!;
    const cursed = pins.curses.find((c) => c.curse === 'sinful')!;
    assert.notEqual(cursed.seat, pins.sinfulSeat);
    assert.notEqual(cursed.role, pins.sinfulRole);
  }
  const s = secretFor(id, 'sinful-together');
  const pins = dealPins(s, 10)!;
  const cursed = pins.curses.find((c) => c.curse === 'sinful')!;
  const together = dealCandidates(s, 10, {
    ...pins,
    sinfulRole: cursed.role,
    sinfulSeat: cursed.seat,
  });
  assert.ok(together.length);
  assert.equal(planDeal(standardLobby(10), s, NOW, undefined, together), null);
  // Both register as a Horror to the Detective; they are different seats.
  const good = planDeal(standardLobby(10), s, NOW)!;
  const g = good.dealt;
  const herring = g.players.find((p) => p.id === g.redHerring)!;
  const sinful = g.players.find((p) => p.curse === 'sinful')!;
  assert.notEqual(herring.id, sinful.id);
  assert.equal(herring.curse, undefined);
});

void test('the server always tells the Detective Yes about a Sinful player, and the clue counts as a misleading one', async () => {
  const roles = [
    'detective',
    'hoflibrarian',
    'judge',
    'apothecary',
    'mortician',
    'teacher',
    'watchman',
    'executioner',
    'basilisk',
    'monster',
  ];
  const table = dealt('horrors-10-fear-and-fire', roles, {
    curses: [curse('vengeful', 5, 'mortician'), curse('sinful', 7, 'watchman')],
    sinfulRole: 'teacher',
    sinfulSeat: 6,
    chargeRole: 'judge',
    masks: ['doctor', 'vigilante', 'pastor'],
  });
  await play(
    table,
    {
      nights: { 1: { 1: [2, 7], 3: [2, 4], 4: [2], 9: [5] } },
      days: {},
    },
    { until: (t) => t.game.phase !== 'night' },
  );
  const g = table.game;
  assert.equal(g.director?.pause, undefined);
  assert.equal(told(g, 1).at(-1), 'Seat 2 and Seat 7: Yes.');
  const fact = table.record.facts.find((f) => f.ability === 'detective')!;
  assert.deepEqual(fact.mistaken, [
    { seat: seatId(7), role: 'watchman', via: 'curse' },
  ]);
});

// ---- Tables outside the list stay manual ------------------------------------

void test('a dealt table whose roles or curses are not on the list cannot be handed to the server', () => {
  const g = planDeal(
    standardLobby(8),
    secretFor('horrors-8-lanterns', 'manual'),
    NOW,
  )!.dealt;
  assert.equal(automaticIssue(g), '');
  const swapped = structuredClone(g);
  swapped.players.find((p) => p.role === 'carpenter')!.role = 'judge';
  assert.equal(automaticIssue(swapped), 'roles');
  const plus = structuredClone(g);
  plus.players.find((p) => p.role === 'carpenter')!.role = 'mayor';
  assert.equal(automaticIssue(plus), 'roles');
  const cursed = structuredClone(g);
  cursed.players.find((p) => p.role === 'teacher')!.curse = 'drunk';
  assert.equal(automaticIssue(cursed), 'curses');
  for (const bad of [swapped, plus, cursed])
    assert.throws(
      () => enableAutomatic(bad, SEED),
      /cannot be run automatically/,
    );
});
