// The end of a day at a Storyteller's table: execute the leader, somebody
// else or nobody. An execution settles its death in the same step, with every
// pick it needs, and does what the separate steps do; a day without one says
// so to the table and nothing about a spared leader; the game ends only when
// the Storyteller announces it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame,
  newPlayer,
  type Command,
  type Game,
} from '../lib/game/types.ts';
import { automaticWinner, execute, finishDay } from '../lib/game/engine.ts';
import { targetCount } from '../lib/game/rules/shared.ts';
import { hms, pendingDeath } from '../lib/game/hms.ts';
import { view } from '../lib/game/view.ts';
import {
  executionPayload,
  executionPicks,
  executionWinner,
  picksMissing,
} from '../app/table/page/execution.ts';
import { doomedPlayer } from '../app/table/page/doomed.ts';
import { tellerTitle } from '../app/table/page/teller-text.ts';

const host = { id: 'host', host: true };
const NOW = 1_800_000_000_000;

type Setup = {
  script?: Game['script'];
  roles: string[];
  /** The seat the votes name, or none. */
  leader?: number;
  patch?: (g: Game) => void;
};
const id = (seat: number) => 'p' + seat;
const P = (g: Game, seat: number) => g.players.find((p) => p.seat === seat)!;

/** A day review in which everyone but the leader voted yes. */
function review({ script = 'horrors', roles, leader = 1, patch }: Setup) {
  const g = newGame('RULING', 'Host');
  g.script = script;
  g.players = roles.map((role, i) => ({
    ...newPlayer('P' + (i + 1), i + 1),
    id: id(i + 1),
    role,
    shown: role,
  }));
  g.phase = 'dayReview';
  g.day = 1;
  g.night = 1;
  g.gameStartedAt = NOW - 1000;
  Object.assign(hms(g), { travelerWins: [], executed: [] });
  if (leader)
    g.ballots = [
      {
        id: 'ballot',
        by: id(leader === 1 ? 2 : 1),
        target: id(leader),
        votes: Object.fromEntries(
          g.players
            .filter((p) => p.seat !== leader)
            .map((p) => [p.id, true as const]),
        ),
        voterState: g.players.map((p) => ({
          id: p.id,
          alive: p.alive,
          ghost: p.ghost,
          role: p.role,
          poisoned: p.poisoned,
          master: p.master,
        })),
        spentGhosts: [],
        invalid: [],
        threshold: Math.ceil(roles.length / 2),
        count: roles.length - 1,
      },
    ];
  patch?.(g);
  return g;
}
const run = (g: Game, c: Command, at = NOW) => execute(g, host, c, at);
const look = (g: Game, actor = host) => view(g, actor, 1, NOW);
const player = (seat: number) => ({ id: id(seat), host: false });
/** Everything a ruling can change, without the ids made on the way. */
const outcome = (g: Game) => ({
  players: g.players,
  execution: g.execution,
  hms: JSON.parse(
    JSON.stringify(g.hms, (key, value) =>
      key === 'id' ? undefined : (value as unknown),
    ),
  ) as unknown,
  messages: g.messages.map((m) => [m.to, m.text]),
  log: g.log.map((l) => [l.public, l.text]),
  winner: automaticWinner(g),
});

const HORRORS = [
  'banshee',
  'doctor',
  'watchman',
  'judge',
  'hunter',
  'basilisk',
  'monster',
];
const CELESTIALS = [
  'celestial',
  'astronaut',
  'eclipse',
  'comet',
  'quasar',
  'neutronstar',
  'nova',
  'supernova',
];
const swap = (roles: string[], seat: number, role: string) =>
  roles.map((r, i) => (i === seat - 1 ? role : r));

const EXECUTIONS: [
  name: string,
  setup: Setup,
  picks: Record<string, string | boolean>,
  check: (g: Game) => void,
][] = [
  [
    'a Banshee fears every Villager tonight',
    { roles: HORRORS },
    {},
    (g) => assert.equal(P(g, 2).fearNight, 2),
  ],
  [
    'an Executioner’s target wins it for them',
    {
      roles: swap(HORRORS, 6, 'executioner'),
      leader: 3,
      patch: (g) => (P(g, 6).charge = id(3)),
    },
    {},
    (g) => assert.deepEqual(g.hms!.travelerWins, [id(6)]),
  ],
  [
    'a Juror counts the execution they voted for',
    { roles: swap(HORRORS, 6, 'juror'), leader: 3, script: 'horrorsPlus' },
    {},
    (g) => assert.deepEqual(g.hms!.juror, { [id(6)]: [id(3)] }),
  ],
  [
    'a Guardian takes the place of their ward',
    {
      roles: swap(HORRORS, 6, 'guardian'),
      leader: 3,
      script: 'horrorsPlus',
      patch: (g) => (P(g, 6).charge = id(3)),
    },
    { guardian: true },
    (g) => assert.deepEqual([P(g, 3).alive, P(g, 6).alive], [true, false]),
  ],
  [
    'a Guardian held back by the Storyteller',
    {
      roles: swap(HORRORS, 6, 'guardian'),
      leader: 3,
      script: 'horrorsPlus',
      patch: (g) => (P(g, 6).charge = id(3)),
    },
    { guardian: false },
    (g) => assert.deepEqual([P(g, 3).alive, P(g, 6).alive], [false, true]),
  ],
  [
    'a Vengeful player owes a declaration',
    { roles: HORRORS, leader: 3, patch: (g) => (P(g, 3).curse = 'vengeful') },
    {},
    (g) => assert.ok(id(3) in g.hms!.hag!),
  ],
  [
    'a Hunter executed by day takes nobody along',
    { roles: HORRORS, leader: 5 },
    {},
    (g) => assert.equal(P(g, 6).alive, true),
  ],
  [
    'the Horror dies and Good has won',
    { roles: HORRORS, leader: 7 },
    {},
    (g) => assert.equal(automaticWinner(g), 'Good'),
  ],
  [
    'an executed Celestial makes a Villager Drunk',
    { script: 'holyMoonStars', roles: CELESTIALS },
    { celestialDrunk: id(2) },
    (g) => assert.equal(P(g, 2).curse, 'drunk'),
  ],
  [
    'a Celestial’s shield saves another Good player',
    { script: 'holyMoonStars', roles: CELESTIALS, leader: 2 },
    {},
    (g) => assert.deepEqual([P(g, 2).alive, P(g, 1).used], [true, true]),
  ],
  [
    'an extra life is spent instead',
    {
      script: 'holyMoonStars',
      roles: swap(CELESTIALS, 1, 'halo'),
      leader: 2,
      patch: (g) => (P(g, 2).extraLife = 1),
    },
    {},
    (g) => assert.deepEqual([P(g, 2).alive, P(g, 2).extraLife], [true, 0]),
  ],
  [
    'an executed Red Giant fears their pick',
    {
      script: 'celestialsPlus',
      roles: swap(CELESTIALS, 1, 'redgiant'),
    },
    { redGiantFear: id(4) },
    (g) => assert.equal(P(g, 4).poisoned, true),
  ],
  [
    'an executed Nightmare haunts from the next night',
    { script: 'celestialsPlus', roles: swap(CELESTIALS, 1, 'nightmare') },
    {},
    (g) => assert.equal(g.hms!.nightmare!.player, id(1)),
  ],
  [
    'a linked Constellation takes a member along',
    {
      script: 'celestialsPlus',
      roles: swap(CELESTIALS, 1, 'halo'),
      leader: 2,
      patch: (g) =>
        (g.hms!.constellation = {
          owner: id(6),
          members: [id(2), id(4)],
          linked: true,
        }),
    },
    { link_p4: true },
    (g) => assert.deepEqual([P(g, 2).alive, P(g, 4).alive], [false, false]),
  ],
  [
    'the Guardian Angel’s ward returns at dawn',
    {
      script: 'celestialsPlus',
      roles: swap(swap(CELESTIALS, 1, 'halo'), 5, 'guardianangel'),
      leader: 2,
      patch: (g) => (P(g, 5).charge = id(2)),
    },
    {},
    (g) => assert.equal(g.hms!.dawnChanges[0].player, id(2)),
  ],
];

for (const [name, setup, picks, check] of EXECUTIONS)
  void test(`executing the leader in one step does what the separate steps do: ${name}`, () => {
    const [once, steps] = [review(setup), review(setup)];
    const target = id(setup.leader ?? 1);
    // The page asks for exactly these picks, with none filled in.
    const { ruling } = look(once);
    const form = ruling!.executions.find((e) => e.player === target)!;
    assert.equal(ruling!.leader, target);
    const values = Object.fromEntries(
      Object.entries(picks).map(([key, value]) => [
        key,
        key === 'guardian' ? (value ? form.guardian : target) : value,
      ]),
    );
    const asked = executionPicks(form, {}, (p) => p);
    assert.deepEqual(asked.map((f) => f.key).sort(), Object.keys(picks).sort());
    assert.ok(asked.every((f) => !f.value));
    assert.equal(
      picksMissing(asked, {}),
      asked.some((f) => f.required),
    );
    const chosen = executionPicks(form, values, (p) => p);
    assert.equal(picksMissing(chosen, values), false);
    const payload = executionPayload(form, chosen, values);
    assert.deepEqual(payload, { target, resolve: true, ...picks });

    run(once, { action: 'execute', ...payload });
    run(steps, { action: 'execute', target });
    while (pendingDeath(steps))
      run(steps, {
        action: 'resolveDeath',
        death: pendingDeath(steps)!.id,
        ...picks,
      });
    check(once);
    assert.equal(pendingDeath(once), null);
    assert.deepEqual(outcome(once), outcome(steps));
    // What the page said of the winner before is how it came out, and it
    // says nothing while it is open who dies.
    const before = review(setup);
    if (form.guardian)
      assert.equal(executionWinner(look(before), form, asked, {}), '');
    assert.equal(
      executionWinner(look(before), form, chosen, values),
      automaticWinner(once),
    );
    // One step is one decision to go back on.
    assert.equal(once.history.length, 1);
  });

void test('nothing an execution needs is left out or guessed', () => {
  const guarded = review(EXECUTIONS[3][1]);
  assert.throws(
    () => run(guarded, { action: 'execute', target: id(3), resolve: true }),
    /Choose who dies: P3 or their Guardian P6/,
  );
  const celestial = review({ script: 'holyMoonStars', roles: CELESTIALS });
  assert.throws(
    () => run(celestial, { action: 'execute', target: id(1), resolve: true }),
    /Choose an uncursed Villager/,
  );
});

void test('a Fateweaver’s redirect is asked, and a redirected death may ask again', () => {
  const setup: Setup = {
    script: 'holyMoonStars',
    roles: swap(swap(CELESTIALS, 1, 'fateweaver'), 5, 'zealot'),
    leader: 2,
    patch: (g) => (P(g, 1).pref = id(5)),
  };
  const g = review(setup);
  const form = look(g).ruling!.executions.find((e) => e.player === id(2))!;
  const [field] = executionPicks(form, {}, (p) => p);
  assert.equal(field.key, 'fateweaver');
  assert.equal(field.value, '', 'the wish is told, not filled in');
  assert.match(field.hint!, /asked for P5/);
  assert.throws(
    () => run(g, { action: 'execute', target: id(2), resolve: true }),
    /moves this death/,
  );
  // Nobody: the leader dies.
  const stays = review(setup);
  const none = { fateweaver: 'none' };
  run(stays, {
    action: 'execute',
    ...executionPayload(form, executionPicks(form, none, String), none),
  });
  assert.equal(P(stays, 2).alive, false);
  // To the Zealot: their death needs a pick of its own, so it waits.
  const moved = review(setup);
  const to = { fateweaver: id(5) };
  run(moved, {
    action: 'execute',
    ...executionPayload(form, executionPicks(form, to, String), to),
  });
  assert.equal(P(moved, 2).alive, true);
  assert.equal(pendingDeath(moved)?.player, id(5));
  run(moved, {
    action: 'resolveDeath',
    death: pendingDeath(moved)!.id,
    zealotRole: 'halo',
  });
  assert.equal(P(moved, 5).alive, false);
  assert.equal(P(moved, 1).used, true);
});

void test('“No execution” with a clear leader kills nobody, and the day counts as one without an execution', () => {
  const g = review({
    script: 'horrorsPlus',
    roles: swap(HORRORS, 7, 'ghoul'),
    leader: 3,
  });
  run(g, { action: 'noExecution' });
  assert.ok(g.players.every((p) => p.alive));
  assert.equal(g.execution, '');
  run(g, { action: 'finishDay' });
  assert.equal(g.phase, 'night');
  assert.equal(targetCount('ghoul', g), 2, 'the Revenant kills twice');
  // After an execution they kill once.
  const executed = review({
    script: 'horrorsPlus',
    roles: swap(HORRORS, 7, 'ghoul'),
    leader: 3,
  });
  run(executed, { action: 'execute', target: id(3), resolve: true });
  run(executed, { action: 'finishDay' });
  assert.equal(targetCount('ghoul', executed), 1);
});

void test('nobody at the table is told that the Storyteller spared someone, until the game is over', () => {
  for (const script of ['horrorsPlus', 'celestialsPlus'] as const) {
    const roles = script === 'horrorsPlus' ? HORRORS : CELESTIALS;
    const [spared, short] = [
      review({ script, roles, leader: 3 }),
      review({ script, roles, leader: 3, patch: (g) => (g.ballots = []) }),
    ];
    const seen = [spared, short].map((g) => {
      assert.equal(look(g, player(1)).noExecution, false);
      run(g, { action: 'noExecution' });
      const own = look(g, player(1));
      assert.equal(own.noExecution, true);
      assert.ok(!('ruling' in own));
      assert.doesNotMatch(JSON.stringify(own), /spare/i);
      assert.equal(doomedPlayer(own), '');
      return own.log.map((l) => l.text);
    });
    // The words are the same whether or not somebody had enough votes.
    assert.deepEqual(seen[0], seen[1]);
    assert.ok(seen[0].includes('No one was executed today.'));
    // The Storyteller reads it back, and so does everyone in the recap.
    assert.equal(look(spared).ruling!.spared, id(3));
    assert.equal(look(short).ruling!.spared, '');
    const decision = spared.decisions!.at(-1)!;
    assert.match(decision.text, /The Storyteller spared P3/);
    assert.ok(decision.playerIds!.includes(id(3)));
    run(spared, { action: 'end', winner: 'evil' });
    run(spared, { action: 'returnLobby' });
    const recap = spared.recaps!.at(-1)!;
    assert.ok(recap.decisions.some((d) => /spared P3/.test(d.text)));
  }
});

void test('executing the Horror tells only the Storyteller who has won, and the game waits for them', () => {
  const g = review({ roles: HORRORS, leader: 7 });
  const before = look(g);
  const form = before.ruling!.executions.find((e) => e.player === id(7))!;
  assert.equal(before.rulesWinner, null);
  assert.equal(executionWinner(before, form, [], {}), 'Good');
  run(g, { action: 'execute', target: id(7), resolve: true });
  assert.equal(g.phase, 'dayReview');
  assert.equal(g.winner, '');
  assert.equal(look(g).rulesWinner, 'Good');
  for (const p of g.players) {
    const own = look(g, { id: p.id, host: false });
    assert.ok(!('rulesWinner' in own));
    assert.equal(own.winner, '');
    assert.doesNotMatch(JSON.stringify([own.log, own.messages]), /wins?\b/i);
  }
  // The Storyteller can go on, or announce it.
  const goesOn = structuredClone(g);
  run(goesOn, { action: 'finishDay' });
  assert.equal(goesOn.phase, 'night');
  run(g, { action: 'end', winner: 'good' });
  assert.equal(g.phase, 'ended');
  assert.equal(g.winner, 'Good');
});

void test('Undo after either ruling returns to the choice with the votes as they were', () => {
  for (const command of [
    { action: 'noExecution' },
    { action: 'execute', target: id(3), resolve: true },
  ]) {
    const g = review({ roles: HORRORS, leader: 3 });
    const { ballots, players } = structuredClone(g);
    run(g, command);
    assert.ok(look(g).ruling!.ruled);
    run(g, { action: 'undo', history: g.history.at(-1)!.id }, NOW + 5);
    assert.equal(g.phase, 'dayReview');
    assert.deepEqual(g.ballots, ballots);
    assert.deepEqual(g.players, players);
    const again = look(g);
    assert.equal(again.ruling!.ruled, '');
    assert.equal(again.ruling!.leader, id(3));
    assert.equal(again.noExecution, false);
    assert.ok(again.controls.some((c) => c.action === 'execute'));
  }
});

void test('the ruling is made once, and more nominations open it again', () => {
  const g = review({ roles: HORRORS, leader: 3 });
  assert.throws(
    () => run(g, { action: 'finishDay' }),
    /Execute P3 or choose “No execution” first/,
  );
  run(g, { action: 'noExecution' });
  for (const action of ['noExecution', 'execute'])
    assert.throws(
      () => run(g, { action, target: id(3), resolve: true }),
      /decided once/,
    );
  assert.throws(
    () =>
      run(g, {
        action: 'correctVote',
        ballot: 'ballot',
        player: id(2),
        yes: false,
      }),
    /latest completed ballot/,
  );
  assert.equal(look(g).ballots[0].correctable, false);
  run(g, { action: 'overridePhase', phase: 'nomination' });
  assert.equal(look(g).noExecution, false);
  run(g, { action: 'overridePhase', phase: 'dayReview' });
  assert.equal(look(g).ruling!.ruled, '');
});

void test('a tie, too few votes, a pardon, a shield and a dead leader offer only “No execution”', () => {
  const plus = { script: 'horrorsPlus', roles: HORRORS, leader: 3 } as const;
  const stars = {
    script: 'celestialsPlus',
    roles: CELESTIALS,
    leader: 3,
  } as const;
  const cases: [string, Setup, string][] = [
    [
      'tied',
      {
        ...plus,
        patch: (g) => g.ballots.push({ ...g.ballots[0], target: id(4) }),
      },
      'A tie',
    ],
    [
      'none',
      { ...plus, patch: (g) => (g.ballots[0].count = 1) },
      'Not enough votes',
    ],
    ['none', { ...plus, patch: (g) => (g.ballots = []) }, 'End of the day'],
    [
      'pardoned',
      {
        ...plus,
        patch: (g) =>
          (g.hms!.pardon = { player: id(1), target: id(3), day: 1 }),
      },
      'P3 is pardoned',
    ],
    [
      'shielded',
      {
        ...stars,
        patch: (g) =>
          (g.hms!.polestar = { player: id(1), target: id(3), day: 1 }),
      },
      'P3 is shielded',
    ],
    [
      'dead',
      { ...plus, patch: (g) => (P(g, 3).alive = false) },
      'P3 is already dead',
    ],
  ];
  for (const [why, setup, title] of cases) {
    const g = review(setup);
    const v = look(g);
    assert.equal(v.ruling!.why, why);
    assert.equal(v.ruling!.leader, '');
    assert.equal(tellerTitle(v), title);
    assert.ok(!v.controls.some((c) => c.action === 'execute'), title);
    assert.ok(
      v.controls.some((c) => c.action === 'noExecution'),
      title,
    );
    run(g, { action: 'noExecution' });
    assert.equal(tellerTitle(look(g)), 'No execution');
    assert.equal(look(g).ruling!.spared, '', title);
  }
});

void test('somebody the votes did not name can be executed, and the decision says so', () => {
  const g = review({ roles: HORRORS, leader: 3 });
  assert.equal(tellerTitle(look(g)), 'Enough votes');
  run(g, { action: 'execute', target: id(4), resolve: true });
  assert.equal(P(g, 4).alive, false);
  assert.equal(P(g, 3).alive, true);
  assert.match(g.decisions!.at(-1)!.text, /The votes did not decide it/);
  assert.equal(tellerTitle(look(g)), 'P4 is dead');
  const named = review({ roles: HORRORS, leader: 3 });
  run(named, { action: 'execute', target: id(3), resolve: true });
  assert.doesNotMatch(named.decisions!.at(-1)!.text, /did not decide/);
});

void test('a table the server runs executes its leader and ends by itself, with no ruling', () => {
  const g = review({ roles: HORRORS, leader: 7 });
  g.automatic = {} as Game['automatic'];
  g.director = {} as Game['director'];
  assert.match(finishDay(g, NOW), /Resolve the execution death/);
  assert.equal(g.execution, id(7));
  g.hms!.deathQueue = [];
  P(g, 7).alive = false;
  P(g, 7).publicAlive = false;
  finishDay(g, NOW);
  assert.equal(g.phase, 'ended');
  assert.equal(g.winner, 'Good');
  // A day without an execution is told as before: nothing is recorded.
  const quiet = review({ roles: HORRORS, leader: 0 });
  quiet.director = {} as Game['director'];
  finishDay(quiet, NOW);
  assert.equal(quiet.phase, 'night');
  assert.equal(quiet.noExecution, undefined);
  assert.ok(!quiet.log.some((l) => /No one was executed/.test(l.text)));
});
