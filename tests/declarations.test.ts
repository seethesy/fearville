// Declarations anybody may make by day (lib/game/rules/claims.ts): whose are
// true, what the Storyteller is told and rules, and that nobody else ever
// learns whether one was true or why it failed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execute } from '../lib/game/engine.ts';
import { setPhase } from '../lib/game/engine/phase.ts';
import { hms, waitingClaims } from '../lib/game/rules/shared.ts';
import { savedGame } from '../lib/game/saved-state.ts';
import {
  newGame,
  newPlayer,
  type Game,
  type Phase,
  type Player,
} from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';
import { FakeTable } from './director-table.ts';
import { fixedIds } from './fixed-ids.ts';
import { seat } from './pilot-table.ts';

const NOW = 1_800_000_000_000;
const host = { id: 'host', host: true };

// Seat 1 Vigilante, 2 Judge, 3 Magistrate, 4 Doctor, 5 Watchman, 6 Teacher,
// 7 Basilisk, 8 Monster.
const TOWN = [
  'vigilante',
  'judge',
  'magistrate',
  'doctor',
  'watchman',
  'teacher',
  'basilisk',
  'monster',
];
/** A table by day; seat n is P<n>. */
function table(
  roles = TOWN,
  phase: Phase = 'discussion',
  script: Game['script'] = 'horrorsPlus',
) {
  const g = newGame('CLAIMS', 'Host');
  g.script = script;
  g.players = roles.map((role, i) => ({
    ...newPlayer(`P${i + 1}`, i + 1),
    role,
    shown: role,
  }));
  g.night = g.day = 1;
  hms(g);
  setPhase(g, phase, NOW);
  return g;
}
const P = (g: Game, n: number) => g.players[n - 1];
const as = (g: Game, n: number) => ({ id: P(g, n).id, host: false });
const seen = (g: Game, n: number) => view(g, as(g, n), 1, NOW);
const told = (g: Game) =>
  g.messages.filter((m) => m.to === 'all').map((m) => m.text);
/** The votes name this player: they are about to be executed. */
function doom(g: Game, n: number) {
  g.ballots.push({
    id: `ballot-${n}`,
    by: P(g, 5).id,
    target: P(g, n).id,
    threshold: 4,
    count: 4,
    votes: {},
  });
}
const ACTION = {
  vigilante: 'vigilanteDeclare',
  magistrate: 'magistrateDeclare',
  polestar: 'polestar',
};
function declare(
  g: Game,
  by: number,
  role: keyof typeof ACTION,
  target?: number,
) {
  return execute(
    g,
    as(g, by),
    {
      action: ACTION[role],
      ...(target && { target: P(g, target).id }),
      confirm: true,
    },
    NOW,
  );
}
const rule = (g: Game, extra: object = {}) =>
  execute(g, host, { action: 'ruleClaim', ...extra }, NOW);
/** What the Storyteller reads beside the button. */
const asked = (g: Game) => {
  const claim = view(g, host, 1, NOW).waitingClaim!;
  return `${claim.text} ${claim.result}`;
};

void test('every player, living or dead, has the same declarations by day, whoever holds the roles', () => {
  const g = table();
  Object.assign(P(g, 4), { alive: false, publicAlive: false });
  const offered = (n: number) =>
    seen(g, n)
      .controls.filter((c) => c.claim)
      .map(({ title, description, claim, reason }) => ({
        title,
        description,
        claim,
        reason,
      }));
  assert.deepEqual(
    offered(2).map((c) => [c.title, c.reason]),
    [
      ['Vigilante', undefined],
      ['Magistrate', 'Nobody is about to be executed.'],
    ],
  );
  for (let n = 1; n <= 8; n++) assert.deepEqual(offered(n), offered(2));
  // The same without either role in play.
  const without = table(TOWN.map((r) => (/mag|vig/.test(r) ? 'judge' : r)));
  assert.deepEqual(
    seen(without, 1)
      .controls.filter((c) => c.claim)
      .map((c) => c.title),
    ['Vigilante', 'Magistrate'],
  );
  doom(g, 8);
  for (let n = 1; n <= 8; n++) assert.equal(offered(n)[1].reason, undefined);
  // None at night.
  setPhase(g, 'night', NOW);
  assert.deepEqual(offered(1), []);
  assert.throws(() => declare(g, 1, 'vigilante', 2), /during the day/);
});

void test('a Judge’s declared kill is told to all like any other, and comes to nothing', () => {
  const g = table();
  assert.equal(declare(g, 2, 'vigilante', 4), 'Your declaration is made.');
  assert.deepEqual(told(g), [
    'P2 declares: I am the Vigilante, and I kill P4.',
  ]);
  for (let n = 1; n <= 8; n++)
    assert.equal(
      seen(g, n).messages.at(-1)!.text,
      'P2 declares: I am the Vigilante, and I kill P4.',
    );
  assert.ok(P(g, 4).alive, 'nothing happens before the ruling');
  const claim = view(g, host, 1, NOW).waitingClaim!;
  assert.equal(claim.verdict, 'false');
  assert.equal(asked(g), 'P2 is the Judge. Nothing happens.');
  rule(g);
  assert.equal(told(g).at(-1), 'Nothing happens.');
  assert.ok(g.players.every((p) => p.alive));
  assert.ok(!P(g, 2).used, 'their own ability is untouched');
  assert.equal(view(g, host, 1, NOW).waitingClaim, null);
});

void test('a Vigilante’s kill works after the ruling; a Drunk or feared one’s comes to nothing and is spent', () => {
  const g = table();
  declare(g, 1, 'vigilante', 4);
  assert.ok(P(g, 4).alive);
  assert.equal(asked(g), 'P1 is the Vigilante. P4 dies.');
  rule(g);
  assert.ok(!P(g, 4).alive && !P(g, 4).publicAlive);
  assert.equal(told(g).at(-1), 'P4 dies.');
  for (const [state, why] of [
    [{ curse: 'drunk' }, 'Drunk'],
    [{ feared: true }, 'feared'],
  ] as [Partial<Player>, string][]) {
    const h = table();
    Object.assign(P(h, 1), state);
    declare(h, 1, 'vigilante', 4);
    assert.equal(
      asked(h),
      `P1 is the Vigilante but is ${why}. Nothing happens.`,
    );
    assert.equal(view(h, host, 1, NOW).waitingClaim!.verdict, 'fails');
    rule(h);
    assert.equal(told(h).at(-1), 'Nothing happens.');
    assert.ok(P(h, 4).alive);
    assert.ok(P(h, 1).used, 'spent all the same');
  }
});

void test('the true Magistrate’s pardon saves the player about to be executed; a false one does not', () => {
  for (const [by, saved] of [
    [3, true],
    [2, false],
  ] as const) {
    const g = table(TOWN, 'dayReview');
    doom(g, 8);
    declare(g, by, 'magistrate');
    assert.equal(
      told(g).at(-1),
      `P${by} declares: I am the Magistrate, and I pardon P8.`,
    );
    // The execution, and every other way the day can go on, waits for it.
    for (const c of [
      { action: 'execute', target: P(g, 8).id },
      { action: 'noExecution' },
      { action: 'finishDay' },
    ])
      assert.throws(
        () => execute(g, host, c, NOW),
        /Rule on the waiting declaration first/,
      );
    rule(g);
    if (saved) {
      assert.equal(told(g).at(-1), 'P8 is not executed today.');
      assert.throws(
        () => execute(g, host, { action: 'execute', target: P(g, 8).id }, NOW),
        /nobody is executed today/,
      );
    } else {
      assert.equal(told(g).at(-1), 'Nothing happens.');
      execute(g, host, { action: 'execute', target: P(g, 8).id }, NOW);
      assert.equal(g.execution, P(g, 8).id);
    }
  }
});

void test('a role is declared once per player and game, and another role may still be', () => {
  const g = table(TOWN, 'dayReview');
  doom(g, 8);
  declare(g, 2, 'vigilante', 4);
  assert.throws(() => declare(g, 2, 'vigilante', 5), /already declared/);
  rule(g);
  assert.throws(() => declare(g, 2, 'vigilante', 5), /already declared/);
  const vigilante = seen(g, 2).controls.find(
    (c) => c.claim?.role === 'vigilante',
  )!;
  assert.equal(vigilante.reason, 'You have already declared this.');
  declare(g, 2, 'magistrate');
  // Somebody else may declare the same role.
  declare(g, 4, 'vigilante', 5);
  assert.equal(waitingClaims(g).length, 2);
});

void test('declarations are ruled on in the order they were made', () => {
  const g = table();
  declare(g, 2, 'vigilante', 4);
  declare(g, 1, 'vigilante', 5);
  const [first, second] = waitingClaims(g);
  assert.equal(view(g, host, 1, NOW).waitingClaim!.id, first.id);
  assert.equal(view(g, host, 1, NOW).waitingClaim!.count, 2);
  assert.throws(() => rule(g, { claim: second.id }), /Another declaration/);
  rule(g, { claim: first.id });
  assert.equal(asked(g), 'P1 is the Vigilante. P5 dies.');
  rule(g, { claim: second.id });
  assert.deepEqual(told(g).slice(2), ['Nothing happens.', 'P5 dies.']);
});

void test('two true kills of one player: the second comes to nothing', () => {
  const g = table(['vigilante', 'vigilante', ...TOWN.slice(2)]);
  declare(g, 1, 'vigilante', 4);
  declare(g, 2, 'vigilante', 4);
  rule(g);
  assert.equal(
    asked(g),
    'P2 is the Vigilante, but P4 is already dead. Nothing happens.',
  );
  rule(g);
  assert.equal(told(g).at(-1), 'Nothing happens.');
});

void test('truth follows the role a player really has at that moment', () => {
  // An Amnesiac who names their real role uses it.
  const amnesiac = table();
  P(amnesiac, 1).curse = 'amnesiac';
  declare(amnesiac, 1, 'vigilante', 4);
  assert.equal(asked(amnesiac), 'P1 is the Vigilante. P4 dies.');
  // A Fractured player has the role they were given last night. The one that
  // is not theirs works like fear.
  for (const [given, text] of [
    ['vigilante', 'P1 is the Vigilante. P4 dies.'],
    ['judge', 'P1 is the Judge. Nothing happens.'],
  ]) {
    const g = table();
    Object.assign(P(g, 1), { curse: 'fractured', fractured: 'judge' });
    g.hms!.dayRoles = { [P(g, 1).id]: given };
    declare(g, 1, 'vigilante', 4);
    assert.equal(asked(g), text);
  }
  const second = table();
  Object.assign(P(second, 2), { curse: 'fractured', fractured: 'vigilante' });
  second.hms!.dayRoles = { [P(second, 2).id]: 'vigilante' };
  declare(second, 2, 'vigilante', 4);
  assert.equal(
    asked(second),
    'P2 is the Vigilante today, but that is not their real role. Nothing happens.',
  );
  // The dead: only when the Medium woke them last night.
  for (const woken of [false, true]) {
    const g = table();
    Object.assign(P(g, 1), { alive: false, publicAlive: false });
    if (woken)
      g.hms!.woken = {
        medium: P(g, 5).id,
        target: P(g, 1).id,
        night: g.night,
      };
    declare(g, 1, 'vigilante', 4);
    assert.equal(
      asked(g),
      woken
        ? 'P1 is the Vigilante. P4 dies.'
        : 'P1 is the Vigilante but is dead. Nothing happens.',
    );
  }
});

void test('the Storyteller may overrule a declaration, and only with the override', () => {
  const g = table();
  declare(g, 2, 'vigilante', 4);
  assert.throws(() => rule(g, { outcome: 'works' }), /suggested outcome/);
  rule(g, { outcome: 'works', override: true });
  assert.ok(!P(g, 4).alive);
  assert.equal(told(g).at(-1), 'P4 dies.');
  assert.throws(
    () => execute(g, as(g, 2), { action: 'ruleClaim' }, NOW),
    /Only the Storyteller/,
  );
});

void test('a Guardian takes the place of a ward killed by a declaration, and the table hears who died', () => {
  const g = table([...TOWN.slice(0, 5), 'guardian', ...TOWN.slice(6)]);
  P(g, 6).charge = P(g, 4).id;
  declare(g, 1, 'vigilante', 4);
  assert.equal(asked(g), 'P1 is the Vigilante. P6 dies.');
  rule(g);
  assert.ok(P(g, 4).alive && !P(g, 6).alive);
  assert.equal(told(g).at(-1), 'P6 dies.');
  for (let n = 1; n <= 8; n++)
    assert.doesNotMatch(
      JSON.stringify([seen(g, n).messages, seen(g, n).log]),
      /Guardian/,
    );
});

/** One declaration by seat 2, before and after its ruling, with the same ids
 * whoever they are. */
function claimed(role: string, state: Partial<Player> = {}) {
  return fixedIds(7, () => {
    const roles = [...TOWN];
    roles[0] = 'doctor';
    roles[2] = 'teacher';
    roles[1] = role;
    const g = table(roles, 'dayReview');
    Object.assign(P(g, 2), state);
    doom(g, 8);
    const pages = () => g.players.map((_, i) => seen(g, i + 1));
    const reply = declare(g, 2, 'vigilante', 4);
    const before = pages();
    rule(g);
    return { reply, before, after: pages(), g };
  });
}
/** A page without what its own player knows of their own character. */
const plain = (page: ReturnType<typeof seen>) =>
  JSON.stringify({ ...page, character: null });

void test('no page tells a true declaration from a false one, before or after the ruling', () => {
  const lie = claimed('judge');
  const drunk = claimed('vigilante', { curse: 'drunk' });
  const feared = claimed('vigilante', { feared: true });
  const spent = claimed('vigilante', { used: true });
  const works = claimed('vigilante');
  assert.equal(works.g.players[3].alive, false, 'this one kills');
  for (const other of [drunk, feared, spent, works]) {
    assert.equal(other.reply, lie.reply);
    // Every page is the same until the ruling, the claimant's own too.
    lie.before.forEach((page, i) =>
      assert.equal(plain(other.before[i]), plain(page), `P${i + 1} before`),
    );
  }
  for (const other of [drunk, feared, spent])
    lie.after.forEach((page, i) =>
      assert.equal(plain(other.after[i]), plain(page), `P${i + 1} after`),
    );
});

void test('why a declaration failed is in the Storyteller’s log alone', () => {
  for (const g of [
    claimed('judge').g,
    claimed('vigilante', { curse: 'drunk' }).g,
    claimed('vigilante', { feared: true }).g,
  ]) {
    const why = g.log.filter((l) => /’s declaration: /.test(l.text));
    assert.equal(why.length, 1);
    assert.ok(why.every((l) => !l.public));
    assert.ok(
      !g.messages.some((m) => /is the Judge|Drunk|feared/.test(m.text)),
    );
    for (let n = 1; n <= 8; n++) {
      const page = seen(g, n);
      assert.ok(!('waitingClaim' in page));
      assert.doesNotMatch(
        JSON.stringify([page.messages, page.log, page.controls]),
        /is the Judge|but is|’s declaration: /,
      );
    }
    assert.match(
      JSON.stringify(view(g, host, 1, NOW).log),
      /P2’s declaration: P2 is the/,
    );
  }
});

void test('a refusal says nothing about anybody’s role', () => {
  const refusals = ['judge', 'vigilante'].map((role) => {
    const g = table([TOWN[2], role, ...TOWN.slice(2)]);
    const tries = [
      () => declare(g, 2, 'vigilante', 2),
      () => declare(g, 2, 'magistrate'),
      () =>
        execute(
          g,
          as(g, 2),
          { action: 'vigilanteDeclare', target: P(g, 4).id },
          NOW,
        ),
    ];
    return tries.map((attempt) => {
      try {
        attempt();
        return 'accepted';
      } catch (e) {
        return (e as Error).message;
      }
    });
  });
  assert.ok(!refusals[0].includes('accepted'));
  assert.deepEqual(refusals[0], refusals[1]);
});

void test('a table saved with a declaration of its earlier form opens, waits for it and goes on', () => {
  for (const role of ['vigilante', 'magistrate'] as const) {
    const old = table(TOWN, 'dayReview');
    doom(old, 8);
    const n = role === 'vigilante' ? 1 : 3;
    // The player had the role, and spent it as they declared.
    P(old, n).used = true;
    old.hms![role] = { player: P(old, n).id, target: P(old, 8).id };
    const g = savedGame(JSON.stringify(old));
    assert.throws(
      () => execute(g, host, { action: 'noExecution' }, NOW),
      /waiting declaration/,
    );
    assert.equal(
      asked(g),
      role === 'vigilante'
        ? 'P1 is the Vigilante. P8 dies.'
        : 'P3 is the Magistrate. P8 is not executed today.',
    );
    // A page opened before still sends the older ruling.
    execute(g, host, { action: role }, NOW);
    assert.equal(waitingClaims(g).length, 0);
    assert.equal(P(g, 8).alive, role === 'magistrate');
    assert.throws(() => declare(g, n, role, 5), /already declared/);
    declare(g, 2, 'vigilante', 5);
    rule(g);
    execute(g, host, { action: 'noExecution' }, NOW);
    execute(g, host, { action: 'finishDay' }, NOW);
    assert.equal(g.phase, 'night');
  }
});

void test('a Polestar’s shield is anybody’s to declare in Divine Celestials', () => {
  const g = table(
    ['polestar', 'halo', 'comet', 'eclipse', 'prophet', 'werewolf'],
    'discussion',
    'holyMoonStars',
  );
  declare(g, 2, 'polestar', 4);
  assert.equal(
    told(g).at(-1),
    'P2 declares: I am the Polestar, and P4 can’t be executed today.',
  );
  assert.equal(asked(g), 'P2 is the Halo. Nothing happens.');
  rule(g);
  assert.ok(!g.hms!.polestar);
  declare(g, 1, 'polestar', 4);
  rule(g);
  assert.equal(hms(g).polestar?.target, P(g, 4).id);
  assert.equal(told(g).at(-1), 'P4 is not executed today.');
  setPhase(g, 'dayReview', NOW);
  assert.throws(() => declare(g, 3, 'polestar', 5), /before the day’s votes/);
});

void test('a day that ends early takes the declarations nobody ruled on with it, in public', () => {
  const g = table(
    ['polestar', 'astrophage', 'comet', 'eclipse', 'prophet', 'werewolf'],
    'discussion',
    'holyMoonStars',
  );
  declare(g, 1, 'polestar', 4);
  execute(g, as(g, 2), { action: 'astrophage', confirm: true }, NOW);
  assert.equal(waitingClaims(g).length, 0);
  assert.deepEqual(told(g).slice(1, 3), [
    'Nothing happens.',
    'The day ends early.',
  ]);
});

void test('a table the server runs rules at once, by the same rules and in the same words', async () => {
  const run = async (by: number) => {
    const t = FakeTable.automatic();
    const g = t.game;
    g.script = 'horrorsPlus';
    g.automatic!.plus = true;
    g.players = TOWN.map((role, i) => ({
      ...newPlayer(`Seat ${i + 1}`, i + 1),
      id: `s${i + 1}`,
      role,
      shown: role,
    }));
    g.day = g.night = 1;
    setPhase(g, 'discussion', 1000);
    await t.act(
      seat(by),
      { action: 'vigilanteDeclare', target: 's4', confirm: true },
      2000,
    );
    assert.equal(waitingClaims(t.game).length, 0);
    assert.ok(!t.game.director?.pause);
    return t.game;
  };
  const lie = await run(2);
  assert.ok(lie.players[3].alive);
  assert.deepEqual(told(lie), [
    'Seat 2 declares: I am the Vigilante, and I kill Seat 4.',
    'Nothing happens.',
  ]);
  const real = await run(1);
  assert.ok(!real.players[3].alive);
  assert.deepEqual(told(real), [
    'Seat 1 declares: I am the Vigilante, and I kill Seat 4.',
    'Seat 4 dies.',
  ]);
});

void test('a jump to the night answers the declarations that wait, and none is ruled on by night', () => {
  const g = table();
  declare(g, 2, 'vigilante', 5);
  execute(g, host, { action: 'overridePhase', phase: 'night' }, NOW);
  assert.equal(told(g).at(-1), 'Nothing happens.');
  assert.deepEqual(waitingClaims(g), []);
  assert.throws(() => rule(g), /during the day/);
});

void test('nobody can be pardoned once the leader has died of a declaration', () => {
  const g = table();
  doom(g, 6);
  declare(g, 1, 'vigilante', 6);
  rule(g);
  assert.equal(P(g, 6).publicAlive, false);
  assert.throws(
    () => declare(g, 3, 'magistrate'),
    /Nobody is about to be executed/,
  );
});
