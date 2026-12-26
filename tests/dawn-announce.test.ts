// The dawn in one action: the night's deaths with the Storyteller's changes,
// what each sets off, and the morning, in both scripts.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame,
  newPlayer,
  type Command,
  type Game,
  type RoleScript,
} from '../lib/game/types.ts';
import { execute } from '../lib/game/engine.ts';
import { dawnPlan } from '../lib/game/engine/announce.ts';
import {
  NO_CHOICES,
  type DawnChoices,
  type DawnPlan,
} from '../lib/game/dawn-plan.ts';
import { hms } from '../lib/game/hms.ts';
import { enqueueDeath, pendingDeath } from '../lib/game/rules/night.ts';
import { view } from '../lib/game/view.ts';

const host = { id: 'host', host: true };
const NOW = 5;
const PLUS = 'horrorsPlus',
  CELESTIAL = 'celestialsPlus';

/** The end of a second night: every task is done, and nobody has died. */
function night(script: RoleScript, roles: string[]) {
  const g = newGame('DAWN', 'Host');
  g.script = script;
  g.sandbox = true;
  g.players = roles.map((role, i) => ({
    ...newPlayer('P' + (i + 1), i + 1),
    id: 'p' + (i + 1),
    role,
    shown: role,
  }));
  g.phase = 'night';
  g.night = 2;
  g.day = 1;
  g.nightChoiceTasks = [];
  while (view(g, host, 1, NOW).tasks.some((t) => !t.done))
    execute(g, host, { action: 'nightSkip' }, NOW);
  g.history = [];
  g.decisions = [];
  return g;
}
const TOWN = [
  'monster',
  'succubus',
  'doctor',
  'judge',
  'apothecary',
  'tracker',
  'carpenter',
];
const STARS = [
  'supernova',
  'sunspot',
  'halo',
  'comet',
  'quasar',
  'oracle',
  'astronaut',
];
/** An attack of a Horror whose kills ask for nothing themselves. */
const attack = (g: Game, seat: number) =>
  g.script === PLUS
    ? enqueueDeath(g, 'p' + seat, 'Wraith', { by: 'wraith' })
    : enqueueDeath(g, 'p' + seat, 'Supernova');
const plan = (g: Game, choices: Partial<DawnChoices> = {}) =>
  dawnPlan(g, { ...NO_CHOICES, ...choices }, NOW)!;
const command = (
  g: Game,
  choices: Partial<DawnChoices> = {},
  announced = plan(g, choices).announced,
): Command => ({
  action: 'announceDawn',
  night: g.night,
  deaths: announced,
  ...NO_CHOICES,
  ...choices,
});
const announce = (g: Game, choices: Partial<DawnChoices> = {}) => {
  const copy = structuredClone(g);
  execute(copy, host, command(g, choices), NOW);
  return copy;
};
const alive = (g: Game) => g.players.filter((p) => p.alive).map((p) => p.id);
const why = (p: DawnPlan) => p.events.map((e) => [e.player, e.why, e.lives]);

/** Everything a dawn leaves behind, without ids that differ on every run. */
const outcome = (g: Game) =>
  JSON.parse(
    JSON.stringify(
      {
        phase: g.phase,
        announcement: g.dawnAnnouncement,
        players: g.players,
        state: g.hms,
        told: g.messages.map((m) => [m.to, m.text]),
        log: g.log.map((l) => [l.text, l.public]),
        decisions: g.decisions!.map((d) => [d.text, d.playerIds]),
        results: g.nightResults,
      },
      (key: string, value: unknown) => (key === 'id' ? undefined : value),
    ),
  ) as Record<string, unknown>;
/** The same dawn, resolved one death at a time. */
function stepByStep(g: Game, picks: Command[] = []) {
  const copy = structuredClone(g);
  execute(copy, host, { action: 'night', task: 'deaths' }, NOW);
  for (let d = pendingDeath(copy); d; d = pendingDeath(copy)) {
    const victim = d.player;
    execute(
      copy,
      host,
      {
        ...picks.find((p) => p.for === victim),
        action: 'resolveDeath',
        death: d.id,
      },
      NOW,
    );
  }
  execute(copy, host, { action: 'dawn' }, NOW);
  return copy;
}

for (const [script, roles] of [
  [PLUS, TOWN],
  [CELESTIAL, STARS],
] as const) {
  void test(`one attack and one protected player reach the day in one tap (${script})`, () => {
    const g = night(script, [...roles]);
    attack(g, 4);
    attack(g, 5);
    g.players[4].protected = true;
    const p = plan(g);
    assert.deepEqual(why(p), [
      [
        'p4',
        `Attacked by the ${script === PLUS ? 'Wraith' : 'Supernova'}`,
        undefined,
      ],
      [
        'p5',
        `Attacked by the ${script === PLUS ? 'Wraith' : 'Supernova'}`,
        'Storyteller protection',
      ],
    ]);
    assert.equal(p.missing, null);
    assert.deepEqual(p.announced, ['p4']);
    const done = announce(g);
    assert.equal(done.phase, 'discovery');
    assert.deepEqual(done.dawnAnnouncement!.names, ['P4']);
    assert.deepEqual(outcome(done), outcome(stepByStep(g)));
  });

  void test(`a quiet night, a death added and a death removed (${script})`, () => {
    const g = night(script, [...roles]);
    assert.deepEqual(plan(g).announced, []);
    assert.equal(announce(g).phase, 'discovery');
    attack(g, 4);
    const other = announce(g, { spare: ['p4'], kill: ['p6'] });
    assert.deepEqual(other.dawnAnnouncement!.names, ['P6']);
    assert.ok(alive(other).includes('p4'));
    const written = other.decisions!.map((d) => d.text).join('\n');
    assert.match(written, /P4 does not die\./);
    assert.match(written, /P6 dies/);
  });

  void test(`one undo takes the whole dawn back (${script})`, () => {
    const g = night(script, [...roles]);
    attack(g, 4);
    const done = announce(g, { kill: ['p6'] });
    assert.equal(done.history.length, 1);
    execute(done, host, { action: 'undo' }, NOW);
    assert.equal(done.phase, 'night');
    assert.deepEqual(alive(done), alive(g));
    assert.deepEqual(done.hms, g.hms);
    assert.deepEqual(plan(done).announced, ['p4']);
  });

  void test(`a refused dawn leaves nobody dead (${script})`, () => {
    const roles2 = [...roles];
    roles2[3] = script === PLUS ? 'hunter' : 'zealot';
    const g = night(script, roles2);
    attack(g, 5);
    attack(g, 4);
    const before = structuredClone(g);
    const missing = plan(g).missing!;
    for (const [c, says] of [
      // An answer is missing.
      [command(g), missing],
      // The night ends another way than the screen showed.
      [command(g, { spare: ['p4'] }, ['p5', 'p4']), /changed/],
      [{ ...command(g, { spare: ['p4'] }), night: 1 }, /night changed/],
      // An answer the rules do not allow.
      [
        command(
          g,
          { picks: { p4: { hunterHaunt: 'p3', zealotRole: 'nobody' } } },
          ['p4', 'p5'],
        ),
        /Choose/,
      ],
    ] as const) {
      const copy = structuredClone(g);
      assert.throws(
        () => execute(copy, host, c, NOW),
        typeof says === 'string' ? { message: says } : says,
      );
      assert.deepEqual(copy.players, before.players);
      assert.deepEqual(copy.hms, before.hms);
      assert.equal(copy.phase, 'night');
      assert.deepEqual(copy.messages, before.messages);
    }
  });

  void test(`players see no death, and no sign of one, before it is announced (${script})`, () => {
    const g = night(script, [...roles]);
    const quiet = g.players.map((p) =>
      JSON.stringify(view(g, { id: p.id, host: false }, 1, NOW)),
    );
    attack(g, 4);
    assert.ok(view(g, host, 1, NOW).dawnPlan);
    g.players.forEach((p, i) => {
      const theirs = view(g, { id: p.id, host: false }, 1, NOW);
      assert.equal(theirs.dawnPlan, null);
      assert.equal(JSON.stringify(theirs), quiet[i]);
    });
    const observer = view(g, { id: 'eyes', host: false }, 1, NOW);
    assert.equal(observer.dawnPlan, null);
  });
}

void test('a dying Hunter’s Haunt is asked for first and joins the same announcement', () => {
  const g = night(PLUS, [...TOWN, 'hunter']);
  attack(g, 8);
  const open = plan(g);
  assert.equal(open.missing, 'Choose the Haunt who dies with P8.');
  const ask = open.events[0].asks[0];
  assert.equal(ask.label, 'Which Haunt dies too?');
  assert.equal(ask.value, '', 'no name is filled in');
  assert.deepEqual(
    ask.options!.map((o) => o.value),
    ['p2'],
  );
  const picks = { p8: { hunterHaunt: 'p2' } };
  const settled = plan(g, { picks });
  assert.deepEqual(why(settled).at(-1), [
    'p2',
    'Taken by the Hunter',
    undefined,
  ]);
  assert.deepEqual(settled.announced, ['p2', 'p8']);
  const done = announce(g, { picks });
  assert.deepEqual(done.dawnAnnouncement!.names, ['P2', 'P8']);
  assert.deepEqual(
    outcome(done),
    outcome(stepByStep(g, [{ action: '', for: 'p8', hunterHaunt: 'p2' }])),
  );
  // The Storyteller may still keep the Haunt alive.
  assert.deepEqual(plan(g, { picks, spare: ['p2'] }).announced, ['p8']);
});

void test('a Monster’s kill asks which neighbor is feared', () => {
  const g = night(PLUS, TOWN);
  enqueueDeath(g, 'p4', 'Monster', { by: 'monster' });
  const open = plan(g);
  assert.equal(open.missing, 'Choose which neighbor of P4 is feared.');
  assert.deepEqual(open.events[0].asks[0].options!.map((o) => o.value).sort(), [
    'p3',
    'p5',
  ]);
  const picks = { p4: { monsterFear: 'p5' } };
  const done = announce(g, { picks });
  assert.equal(done.players[4].fearNight, 3);
  assert.deepEqual(
    outcome(done),
    outcome(stepByStep(g, [{ action: '', for: 'p4', monsterFear: 'p5' }])),
  );
});

void test('a Guardian dies in place of their ward unless the Storyteller says no', () => {
  const g = night(PLUS, [...TOWN, 'guardian']);
  g.players[7].charge = 'p4';
  attack(g, 4);
  const p = plan(g);
  assert.equal(p.missing, null, 'the rules decide this one');
  assert.deepEqual(
    p.events.map((e) => [e.player, e.instead]),
    [
      ['p4', 'p8'],
      ['p8', undefined],
    ],
  );
  assert.equal(p.events[0].asks[0].value, 'yes');
  assert.equal(p.events[1].why, 'Takes P4’s place as their Guardian');
  assert.deepEqual(p.announced, ['p8']);
  assert.deepEqual(outcome(announce(g)), outcome(stepByStep(g)));
  const picks = { p4: { guardian: 'no' } };
  assert.deepEqual(plan(g, { picks }).announced, ['p4']);
  assert.deepEqual(
    outcome(announce(g, { picks })),
    outcome(stepByStep(g, [{ action: '', for: 'p4', guardian: false }])),
  );
});

void test('a Fateweaver’s redirect is settled in so many words', () => {
  const g = night(CELESTIAL, [...STARS, 'fateweaver']);
  g.players[7].pref = 'p5';
  attack(g, 7);
  const open = plan(g);
  assert.equal(open.missing, 'Choose who dies instead of P7, or nobody.');
  const [ask] = open.events[0].asks;
  assert.equal(ask.value, '', 'their wish is named, never filled in');
  assert.match(ask.label, /They asked for P5\./);
  const moved = { p7: { fateweaver: 'p5' } };
  assert.deepEqual(why(plan(g, { picks: moved })).at(-1), [
    'p5',
    'Sent here by the Fateweaver',
    undefined,
  ]);
  assert.deepEqual(
    outcome(announce(g, { picks: moved })),
    outcome(stepByStep(g, [{ action: '', for: 'p7', fateweaver: 'p5' }])),
  );
  assert.deepEqual(
    outcome(announce(g, { picks: { p7: { fateweaver: 'none' } } })),
    outcome(stepByStep(g, [{ action: '', for: 'p7', fateweaver: '' }])),
  );
});

/** Every role and curse whose death by night sets something off. */
const TRIGGERS: {
  name: string;
  script: RoleScript;
  roles: string[];
  set?: (g: Game) => void;
  picks?: Record<string, string>;
  leaves: (g: Game) => unknown;
}[] = [
  {
    name: 'the Hunter takes a Haunt',
    script: PLUS,
    roles: [...TOWN, 'hunter'],
    picks: { hunterHaunt: 'p2' },
    leaves: (g) => !g.players[1].alive,
  },
  {
    name: 'the Guardian takes their ward’s place',
    script: PLUS,
    roles: [...TOWN.slice(0, 6), 'guardian', 'judge'],
    set: (g) => (g.players[6].charge = 'p8'),
    leaves: (g) => !g.players[6].alive && g.players[7].alive,
  },
  {
    name: 'a Vengeful player owes a declaration',
    script: PLUS,
    roles: [...TOWN, 'watchman'],
    set: (g) => (g.players[7].curse = 'vengeful'),
    leaves: (g) => 'p8' in hms(g).hag!,
  },
  {
    name: 'the retired Hag owes a declaration',
    script: PLUS,
    roles: [...TOWN, 'hag'],
    leaves: (g) => 'p8' in hms(g).hag!,
  },
  {
    name: 'the Zealot leaves the Storyteller an ability',
    script: CELESTIAL,
    roles: [...STARS, 'zealot'],
    picks: { zealotRole: 'halo' },
    leaves: (g) => hms(g).stRole === 'halo',
  },
  {
    name: 'the Fateweaver redirects the death',
    script: CELESTIAL,
    roles: [...STARS.slice(0, 6), 'fateweaver', 'astronaut'],
    picks: { fateweaver: 'p5' },
    leaves: (g) => !g.players[4].alive && g.players[7].alive,
  },
  {
    name: 'the Guardian Angel’s ward returns at dawn',
    script: CELESTIAL,
    roles: [...STARS.slice(0, 6), 'guardianangel', 'halo'],
    set: (g) => (g.players[6].charge = 'p8'),
    leaves: (g) => g.players[6].used && g.players[7].alive,
  },
  {
    name: 'a linked Constellation dies together',
    script: CELESTIAL,
    roles: [...STARS, 'eclipse'],
    set: (g) =>
      (hms(g).constellation = {
        owner: 'p3',
        members: ['p8', 'p5'],
        linked: true,
      } as never),
    picks: { link_p5: 'yes' },
    leaves: (g) => !g.players[4].alive,
  },
  {
    name: 'a Vengeful player owes a declaration',
    script: CELESTIAL,
    roles: [...STARS, 'eclipse'],
    set: (g) => (g.players[7].curse = 'vengeful'),
    leaves: (g) => 'p8' in hms(g).hag!,
  },
  {
    name: 'the Moonshiner',
    script: CELESTIAL,
    roles: [...STARS, 'moonshiner'],
    leaves: (g) => g.log.some((l) => l.text.includes('The Moonshiner died')),
  },
];
for (const t of TRIGGERS)
  void test(`added by hand, the death does what an attack does: ${t.name} (${t.script})`, () => {
    const quiet = night(t.script, t.roles);
    t.set?.(quiet);
    const attacked = structuredClone(quiet);
    attack(attacked, 8);
    const picks: DawnChoices['picks'] = t.picks ? { p8: t.picks } : {};
    const byHand = announce(quiet, { kill: ['p8'], picks });
    const byAttack = announce(attacked, { picks });
    assert.ok(t.leaves(byHand), 'the trigger went off');
    const same = (g: Game) => {
      const { players, state, told, announcement } = outcome(g);
      return { players, state, told, announcement };
    };
    assert.deepEqual(same(byHand), same(byAttack));
  });

void test('a death added to a player the Doctor saved goes ahead, and the save is named before', () => {
  const g = night(PLUS, TOWN);
  hms(g).saves = ['p4', 'p6'];
  attack(g, 4);
  const p = plan(g);
  assert.equal(p.events[0].lives, 'the Doctor’s save');
  assert.deepEqual(Object.keys(p.shields), ['p4', 'p6']);
  assert.deepEqual(plan(g, { kill: ['p4'] }).announced, ['p4']);
  assert.deepEqual(announce(g, { kill: ['p4'] }).dawnAnnouncement!.names, [
    'P4',
  ]);
});

void test('the screen knows who wins by these deaths, and who is back at dawn', () => {
  const g = night(PLUS, TOWN);
  assert.equal(plan(g).winner, '');
  assert.equal(plan(g, { kill: ['p1'] }).winner, 'Good');
  assert.equal(
    plan(g, { kill: ['p3', 'p4', 'p5', 'p6', 'p7'] }).winner,
    'Evil',
  );
  const c = night(CELESTIAL, [...STARS, 'guardianangel']);
  c.players[7].charge = 'p4';
  attack(c, 4);
  const back = plan(c);
  assert.deepEqual(back.returns, ['p4']);
  assert.deepEqual(back.announced, []);
});

void test('the dawn cannot be decided while another task is open', () => {
  const g = night(PLUS, TOWN);
  g.done = g.done.filter((key) => !key.startsWith('doctor'));
  assert.equal(dawnPlan(g, NO_CHOICES, NOW), null);
  assert.equal(view(g, host, 1, NOW).dawnPlan, null);
  assert.throws(
    () => execute(g, host, command(g, {}, []), NOW),
    /Night tasks remain/,
  );
  // Only the Storyteller announces it.
  assert.throws(
    () => execute(g, { id: 'p3', host: false }, command(g, {}, []), NOW),
    /Only the Storyteller/,
  );
});

void test('a preview answers with the plan and changes nothing', () => {
  const g = night(PLUS, [...TOWN, 'hunter']);
  attack(g, 8);
  const before = structuredClone({ ...g, history: [] });
  execute(g, host, { ...command(g), preview: true }, NOW);
  assert.deepEqual({ ...g, history: [] }, before);
});
