// The server's own deal at a table it runs: the complete Lanterns setup,
// worked out from the match's secret and the seat numbers alone, dealt in
// private and only when every part of it passes the Storyteller's own
// setup rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { presetById } from '../lib/game/hof/presets.ts';
import {
  applyDeal,
  DEAL_CANDIDATES,
  DEAL_WEIGHTS,
  dealCandidates,
  dealFeatures,
  dealPins,
  dealtAs,
  planDeal,
  type Deal,
  type DealWeights,
} from '../lib/game/storyteller/deal.ts';
import { automaticIssue } from '../lib/game/storyteller/director.ts';
import { lanternsLobby, seatId } from '../lib/game/storyteller/fixture.ts';
import {
  DEAL_FAILED,
  matchSecret,
  startAutomatic,
} from '../lib/game/storyteller/start.ts';
import {
  AUTOMATIC_PRESET,
  ORGANIZER_ONLY,
} from '../lib/game/storyteller/table.ts';
import {
  fitsTable,
  HOF_RETIRED_ROLES,
  role,
  scriptRoles,
  type Actor,
  type Game,
} from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';
import { FakeTable } from './director-table.ts';

const NOW = 1_000;
const SEATS = [1, 2, 3, 4, 5, 6, 7, 8];
const LANTERNS = presetById(AUTOMATIC_PRESET)!.roles;
const seat = (n: number): Actor => ({ id: seatId(n), host: false });
const host: Actor = { id: 'host', host: true };
const team = (id: string) => role(id)?.team;
const sorted = (ids: readonly string[]) => [...ids].sort();
const bySeat = (g: Game) => [...g.players].sort((a, b) => a.seat - b.seat);
const secrets = (n: number, word = 'secret') =>
  Array.from({ length: n }, (_, i) => `${word}-${i}`);

/** The deal the server would make for `seed`. */
function dealOf(seed: string, weights?: DealWeights) {
  const plan = planDeal(lanternsLobby(), seed, NOW, weights);
  assert.ok(plan, seed);
  return plan;
}
/** The same deal with every seat moved `by` seats round the table. */
const turned = (d: Deal, by: number): Deal => ({
  ...d,
  roles: d.roles.map((_, i) => d.roles[(i - by + 8) % 8]),
  cursedSeat: ((d.cursedSeat - 1 + by) % 8) + 1,
  sinfulSeat: ((d.sinfulSeat - 1 + by) % 8) + 1,
});
/** The same deal with the seats counted the other way round. */
const mirrored = (d: Deal): Deal => ({
  ...d,
  roles: [...d.roles].reverse(),
  cursedSeat: 9 - d.cursedSeat,
  sinfulSeat: 9 - d.sinfulSeat,
});
function featuresOf(d: Deal) {
  const g = lanternsLobby();
  applyDeal(g, d, NOW);
  return dealFeatures(g);
}

void test('every deal is the complete Lanterns setup with the picks the setup rules ask for', () => {
  const spare = scriptRoles('horrors')
    .filter(
      (r) =>
        r.team === 'townsfolk' &&
        fitsTable(r, 8) &&
        !LANTERNS.includes(r.id) &&
        !HOF_RETIRED_ROLES.some((x) => x.id === r.id),
    )
    .map((r) => r.id);
  for (const seed of secrets(60)) {
    const g = lanternsLobby();
    const director = startAutomatic(g, seat(1), seed, NOW);
    const players = bySeat(g);
    assert.deepEqual(sorted(players.map((p) => p.role)), sorted(LANTERNS));
    assert.deepEqual(
      players.map((p) => p.seat),
      SEATS,
    );
    // One curse, the Amnesiac, on a Villager.
    const cursed = players.filter((p) => p.curse);
    assert.deepEqual(
      cursed.map((p) => p.curse),
      ['amnesiac'],
    );
    assert.equal(team(cursed[0].role), 'townsfolk');
    // The Detective's Sinful Villager: an uncursed Villager on another seat.
    const sinful = players.find((p) => p.id === g.redHerring);
    assert.ok(sinful && sinful.id !== cursed[0].id && !sinful.curse, seed);
    assert.equal(team(sinful.role), 'townsfolk');
    // Three different masks: Villager roles of this script nobody holds.
    assert.equal(new Set(g.bluffs).size, 3);
    for (const mask of g.bluffs) assert.ok(spare.includes(mask), mask);
    // The first night has begun, as a casual game the server can run.
    assert.deepEqual([g.phase, g.night, g.ranked], ['night', 1, false]);
    assert.equal(g.progression, undefined);
    assert.equal(automaticIssue(g), '');
    assert.equal(director.seed, seed);
    assert.deepEqual(g.director && Object.keys(g.director).sort(), [
      'policy',
      'round',
    ]);
  }
});

void test('a deal the setup rules refuse is never dealt and never overridden', () => {
  const [good] = dealCandidates('refusals');
  const at = (id: string) => good.roles.indexOf(id) + 1;
  const refused: Record<string, Deal> = {
    'the Sinful Villager is the cursed seat': {
      ...good,
      sinfulSeat: good.cursedSeat,
    },
    'a mask somebody holds': {
      ...good,
      masks: ['detective', good.masks[1], good.masks[2]],
    },
    'the same mask twice': {
      ...good,
      masks: [good.masks[0], good.masks[0], good.masks[2]],
    },
    'the curse on the Horror': { ...good, cursedSeat: at('monster') },
    'a Sinful Haunt': { ...good, sinfulSeat: at('sphinx') },
    'a Sinful Traveler': { ...good, sinfulSeat: at('drifter') },
    'two Horrors': {
      ...good,
      roles: good.roles.map((id) => (id === 'drifter' ? 'monster' : id)),
    },
    'seven roles': { ...good, roles: good.roles.slice(1) },
  };
  for (const [name, deal] of Object.entries(refused)) {
    const g = lanternsLobby();
    assert.throws(() => applyDeal(g, deal, NOW), name);
    assert.equal(
      planDeal(lanternsLobby(), 'refusals', NOW, undefined, [deal]),
      null,
      name,
    );
  }
  // The setup commands let a Storyteller swap a role for another of its
  // kind. The server's deal is checked against the preset afterwards.
  const swapped = {
    ...good,
    roles: good.roles.map((id) => (id === 'carpenter' ? 'doctor' : id)),
  };
  const g = lanternsLobby();
  applyDeal(g, good, NOW);
  assert.equal(dealtAs(g, good), true);
  assert.equal(dealtAs(g, swapped), false);
  assert.equal(
    planDeal(lanternsLobby(), 'refusals', NOW, undefined, [swapped]),
    null,
  );
  // A legal deal among refused ones is still found.
  const plan = planDeal(lanternsLobby(), 'refusals', NOW, undefined, [
    refused['a Sinful Haunt'],
    good,
  ]);
  assert.deepEqual(plan?.chosen.deal, good);
  assert.equal(plan?.compared.length, 1);
});

void test('the comparison is bounded and decided by the secret', () => {
  for (const seed of secrets(40)) {
    const candidates = dealCandidates(seed);
    assert.ok(candidates.length >= 1 && candidates.length <= DEAL_CANDIDATES);
    assert.equal(
      new Set(candidates.map((d) => d.roles.join())).size,
      candidates.length,
    );
    const plan = dealOf(seed);
    assert.equal(plan.compared.length, candidates.length);
    // The best total wins; the same secret always gives the same deal.
    assert.ok(plan.compared.every((c) => c.total <= plan.chosen.total));
    assert.deepEqual(dealOf(seed).chosen, plan.chosen);
    assert.equal(dealtAs(plan.dealt, plan.chosen.deal), true);
  }
  // A caller cannot make the server compare more.
  const many = secrets(30).flatMap((s) => dealCandidates(s));
  const plan = planDeal(lanternsLobby(), 'bounded', NOW, undefined, many);
  assert.equal(plan?.compared.length, DEAL_CANDIDATES);
  // Two secrets from the server are never the same.
  assert.match(matchSecret(), /^[0-9a-f]{64}$/);
  assert.notEqual(matchSecret(), matchSecret());
});

void test('no weight can move the curse, the Sinful Villager or the masks', () => {
  const weightings: DealWeights[] = [
    DEAL_WEIGHTS,
    { connection: 1, coverage: 0 },
    { connection: 0, coverage: 1 },
    { connection: -1, coverage: -1 },
    { connection: 5, coverage: -3 },
  ];
  let moved = 0;
  for (const seed of secrets(60, 'pins')) {
    const pins = dealPins(seed);
    // Every arrangement compared carries the same pins.
    for (const d of dealCandidates(seed)) {
      assert.deepEqual(
        [d.cursedRole, d.cursedSeat, d.sinfulRole, d.sinfulSeat, d.masks],
        [
          pins.cursedRole,
          pins.cursedSeat,
          pins.sinfulRole,
          pins.sinfulSeat,
          pins.masks,
        ],
      );
      assert.equal(d.roles[pins.cursedSeat - 1], pins.cursedRole);
      assert.equal(d.roles[pins.sinfulSeat - 1], pins.sinfulRole);
    }
    const usual = dealOf(seed);
    for (const weights of weightings) {
      const { chosen, dealt } = dealOf(seed, weights);
      if (chosen.deal.roles.join() !== usual.chosen.deal.roles.join()) moved++;
      const players = bySeat(dealt);
      const cursed = players.filter((p) => p.curse);
      assert.deepEqual(
        cursed.map((p) => [p.seat, p.role, p.curse]),
        [[pins.cursedSeat, pins.cursedRole, 'amnesiac']],
      );
      const sinful = players.find((p) => p.id === dealt.redHerring);
      assert.deepEqual(
        [sinful?.seat, sinful?.role],
        [pins.sinfulSeat, pins.sinfulRole],
      );
      assert.deepEqual(dealt.bluffs, pins.masks);
    }
  }
  // The weights do decide something: where the other six roles sit.
  assert.ok(moved > 0);
});

void test('names, accounts and who organizes change nothing about a deal', () => {
  for (const seed of secrets(25, 'who')) {
    const usual = planDeal(lanternsLobby(1), seed, NOW);
    const other = planDeal(
      lanternsLobby(5, (n) => 'Somebody else ' + n * 7, 'another-account'),
      seed,
      NOW + 500,
    );
    assert.ok(usual && other);
    assert.deepEqual(other.compared, usual.compared);
    assert.deepEqual(other.chosen, usual.chosen);
    assert.deepEqual(
      bySeat(other.dealt).map((p) => [p.seat, p.role, p.curse]),
      bySeat(usual.dealt).map((p) => [p.seat, p.role, p.curse]),
    );
    assert.deepEqual(other.dealt.bluffs, usual.dealt.bluffs);
  }
});

void test('turning or mirroring the whole table changes no score', () => {
  let ones = 0;
  let zeros = 0;
  for (const seed of secrets(12, 'turn'))
    for (const deal of dealCandidates(seed).slice(0, 3)) {
      const features = featuresOf(deal);
      for (const value of Object.values(features))
        if (value) ones++;
        else zeros++;
      for (let by = 1; by < 8; by++)
        assert.deepEqual(featuresOf(turned(deal, by)), features);
      assert.deepEqual(featuresOf(mirrored(deal)), features);
    }
  // Both answers occur, so the comparison is not trivially the same.
  assert.ok(ones > 0 && zeros > 0);
});

// ---- Patterns over many secrets ----------------------------------------------
//
// A player who knew a seat or a neighbor was more likely to hold some role
// could play on it, so the deal must show none. `patterns` counts, over
// many deals, how often each role and each pinned pick lands on each seat
// and how often each pair sits each number of seats apart, and reports the
// counts furthest from even.
const EVEN_SEAT = 1 / 8;
const EVEN_APART = 1 / 7;
function patterns(deals: readonly Deal[]) {
  const seats = new Map<string, number[]>();
  const apart = new Map<string, number[]>();
  const count = (m: Map<string, number[]>, key: string, i: number) => {
    const row = m.get(key) ?? Array<number>(8).fill(0);
    row[i]++;
    m.set(key, row);
  };
  for (const d of deals) {
    const at = new Map(d.roles.map((id, i) => [id, i]));
    at.set('the curse', d.cursedSeat - 1);
    at.set('the Sinful Villager', d.sinfulSeat - 1);
    for (const [a, i] of at) {
      count(seats, a, i);
      for (const [b, j] of at)
        if (a < b && i !== j) count(apart, `${a} to ${b}`, (j - i + 8) % 8);
    }
  }
  const shares = (m: Map<string, number[]>, from: number) =>
    [...m].flatMap(([key, row]) => {
      const total = row.reduce((sum, n) => sum + n, 0);
      return row.slice(from).map((n, i) => ({
        what: `${key} @${i + from}`,
        share: n / total,
      }));
    });
  const range = (list: { what: string; share: number }[]) => {
    const order = [...list].sort((a, b) => a.share - b.share);
    return { least: order[0], most: order[order.length - 1] };
  };
  return { seats: range(shares(seats, 0)), apart: range(shares(apart, 1)) };
}
const MANY = secrets(1200, 'pattern');
let many: Deal[] | undefined;
const manyDeals = () => (many ??= MANY.map((s) => dealOf(s).chosen.deal));

void test('over many secrets no seat and no neighbor is predictable', () => {
  const found = patterns(manyDeals());
  // Every role, the curse and the Sinful Villager land on every seat about
  // one time in eight.
  assert.ok(found.seats.least.share > EVEN_SEAT * 0.7, found.seats.least.what);
  assert.ok(found.seats.most.share < EVEN_SEAT * 1.3, found.seats.most.what);
  // Every pair sits every distance apart about one time in seven.
  assert.ok(
    found.apart.least.share > EVEN_APART * 0.65,
    found.apart.least.what,
  );
  assert.ok(found.apart.most.share < EVEN_APART * 1.35, found.apart.most.what);
});

void test('the pattern check flags a deal that prefers where the evil seats are', () => {
  // The same deals with one rule added: the Horror and its Haunt never sit
  // side by side. The count sees it at once.
  const rigged = manyDeals().filter((d) => {
    const gap = Math.abs(
      d.roles.indexOf('monster') - d.roles.indexOf('sphinx'),
    );
    return gap !== 1 && gap !== 7;
  });
  const found = patterns(rigged);
  assert.match(found.apart.least.what, /monster to sphinx @[17]/);
  assert.ok(found.apart.least.share < EVEN_APART * 0.65);
  // And a deal that always seats one role first.
  const first = patterns(
    manyDeals().map((d) => turned(d, 8 - d.roles.indexOf('teacher'))),
  );
  assert.ok(first.seats.most.share > EVEN_SEAT * 1.3);
});

void test('the pinned picks are spread evenly over what the rules allow', () => {
  const tally = (values: string[]) => {
    const counts = new Map<string, number>();
    for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
    return [...counts.values()].map((n) => n / MANY.length);
  };
  const pins = MANY.map((s) => dealPins(s));
  const villagers = LANTERNS.filter((id) => team(id) === 'townsfolk').length;
  // Any Villager role may be Amnesiac; any other may be the Sinful Villager.
  for (const shares of [
    tally(pins.map((p) => p.cursedRole)),
    tally(pins.map((p) => p.sinfulRole)),
  ]) {
    assert.equal(shares.length, villagers);
    for (const share of shares)
      assert.ok(Math.abs(share * villagers - 1) < 0.25, String(share));
  }
  // Every spare Villager role is a mask about as often as any other.
  const masks = tally(pins.flatMap((p) => p.masks));
  for (const share of masks)
    assert.ok(Math.abs((share * masks.length) / 3 - 1) < 0.3, String(share));
});

// ---- Starting ---------------------------------------------------------------

/** Everything a seat could see or be sent, for every seat and for nobody. */
const everyView = (g: Game) =>
  JSON.stringify(
    [...SEATS.map(seat), host, { id: 'nobody', host: false }].map((a) =>
      view(g, a, 1, NOW),
    ),
  );

void test('a start that cannot be completed deals nothing and tells nobody anything', () => {
  const attempts: [string, (g: Game) => void, Actor, RegExp][] = [
    ['another player asks', () => undefined, seat(2), /organizer/],
    ['a Storyteller credential asks', () => undefined, host, /organizer/],
    [
      'a player left',
      (g) => void g.players.splice(3, 1),
      seat(1),
      /Exactly 8 players are needed: 7 are here/,
    ],
    [
      'a player stood up',
      (g) => void (g.players[5].seat = 0),
      seat(1),
      /Everyone needs a seat/,
    ],
    [
      'the organizer left',
      (g) => void (g.automatic!.organizer = ''),
      seat(1),
      /organizer/,
    ],
    ['a Sandbox table', (g) => void (g.sandbox = true), seat(1), /Sandbox/],
  ];
  for (const [name, change, actor, message] of attempts) {
    const g = lanternsLobby();
    change(g);
    const before = JSON.stringify(g);
    const seen = everyView(g);
    assert.throws(() => startAutomatic(g, actor, 'abort', NOW), message, name);
    assert.equal(JSON.stringify(g), before, name);
    assert.equal(everyView(g), seen, name);
  }
  assert.equal(ORGANIZER_ONLY.includes('organizer'), true);
  // Every arrangement refused: the search is exhausted, not widened.
  const [good] = dealCandidates('abort');
  const g = lanternsLobby();
  const before = JSON.stringify(g);
  assert.throws(
    () =>
      startAutomatic(g, seat(1), 'abort', NOW, true, [
        { ...good, sinfulSeat: good.cursedSeat },
        { ...good, masks: ['detective', 'watchman', 'teacher'] },
      ]),
    (e: Error) => e.message === DEAL_FAILED,
  );
  assert.equal(JSON.stringify(g), before);
  assert.deepEqual(
    [g.phase, g.messages.length, g.players.some((p) => p.role)],
    ['lobby', 0, false],
  );
});

void test('the organizer starts the game once: every seat is told its own character and nothing else', async () => {
  const table = FakeTable.lobby(lanternsLobby());
  const drawn: string[] = [];
  table.secret = () => {
    drawn.push(matchSecret());
    return drawn[drawn.length - 1];
  };
  // Before the start no view holds a role, a pick or a private message.
  const lobby = table.game;
  for (const n of SEATS) {
    const v = view(lobby, seat(n), 1, NOW);
    assert.equal(v.character, null);
    assert.deepEqual(v.messages, []);
    assert.equal(v.tasks.length, 0);
  }
  // Somebody else asking changes nothing, and draws no secret that stays.
  await assert.rejects(
    table.act(seat(4), { action: 'startAutomatic' }, NOW),
    /organizer/,
  );
  assert.deepEqual([table.commits, table.director], [[], undefined]);
  assert.equal(JSON.stringify(table.game), JSON.stringify(lobby));

  await table.act(seat(1), { action: 'startAutomatic' }, NOW);
  const g = table.game;
  assert.equal(table.commits[0], 'startAutomatic');
  assert.equal(table.director?.seed, drawn[drawn.length - 1]);
  assert.deepEqual(
    [g.phase, g.night, g.director?.pause],
    ['night', 1, undefined],
  );
  assert.deepEqual(sorted(g.players.map((p) => p.role)), sorted(LANTERNS));

  // Right after: one private message for each seat, read by that seat only.
  assert.deepEqual(
    sorted(g.messages.map((m) => m.to)),
    sorted(SEATS.map(seatId)),
  );
  for (const n of SEATS) {
    const me = g.players.find((p) => p.id === seatId(n))!;
    const mine = view(g, seat(n), 1, NOW);
    assert.equal(mine.host, false);
    assert.equal(mine.roleSet, null);
    assert.equal(mine.character?.id, me.curse ? '' : me.role);
    assert.deepEqual(
      mine.messages.map((m) => m.to),
      [me.id],
    );
    assert.ok(mine.players.every((p) => !('role' in p)));
    // The match's secret is in no view.
    assert.ok(!JSON.stringify(mine).includes(table.director!.seed));
    // Moving two other Villagers' roles, the Sinful Villager or (for all
    // but the Horror, who is shown them) the masks changes nothing this
    // seat can see. The Gargoyle's glimpse is the one view of every role.
    if (me.role === 'sphinx') continue;
    const changed = structuredClone(g);
    const [a, b] = changed.players.filter(
      (p) => p.id !== me.id && team(p.role) === 'townsfolk' && !p.curse,
    );
    [a.role, b.role] = [b.role, a.role];
    changed.redHerring = changed.players.find(
      (p) => p.id !== g.redHerring && p.id !== me.id,
    )!.id;
    if (me.role !== 'monster') changed.bluffs = ['doctor', 'judge', 'hunter'];
    assert.deepEqual(
      view(changed, seat(n), 1, NOW),
      mine,
      `seat ${n} (${me.role})`,
    );
  }

  // Asking again deals nothing new, with a new secret or the old one.
  const dealt = JSON.stringify(g.players.map((p) => [p.id, p.role, p.curse]));
  const messages = g.messages.length;
  const seed = table.director!.seed;
  for (const actor of [seat(1), seat(2)])
    await assert.rejects(
      table.act(actor, { action: 'startAutomatic' }, NOW + 5),
      /already started|organizer/,
    );
  assert.equal(
    JSON.stringify(table.game.players.map((p) => [p.id, p.role, p.curse])),
    dealt,
  );
  assert.equal(table.game.messages.length, messages);
  assert.equal(table.director?.seed, seed);
});
