// The server's own deal at a table it runs: one complete setup from the
// positive list for the table's size, worked out from the match's secret
// and the seat numbers alone, dealt in private and only when every part of
// it passes the Storyteller's own setup rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { tasks } from '../lib/game/engine.ts';
import { bluffsNeeded, detectiveInPlay } from '../lib/game/hof.ts';
import {
  applyDeal,
  chooseSetup,
  DEAL_CANDIDATES,
  DEAL_WEIGHTS,
  dealCandidates,
  dealFeatures,
  dealPins,
  dealtAs,
  planDeal,
  spareVillagers,
  type Deal,
  type DealWeights,
} from '../lib/game/storyteller/deal.ts';
import { automaticIssue } from '../lib/game/storyteller/director.ts';
import {
  lanternsLobby,
  seatId,
  standardLobby,
} from '../lib/game/storyteller/fixture.ts';
import {
  AUTOMATIC_SETUPS,
  setupById,
  setupMatching,
  setupsFor,
} from '../lib/game/storyteller/setups.ts';
import {
  DEAL_FAILED,
  matchSecret,
  startAutomatic,
} from '../lib/game/storyteller/start.ts';
import { ORGANIZER_ONLY } from '../lib/game/storyteller/table.ts';
import {
  AUTOMATIC_MAX_SEATS,
  AUTOMATIC_MIN_SEATS,
  role,
  scriptRoles,
  type Actor,
  type Game,
} from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';
import { FakeTable } from './director-table.ts';

const NOW = 1_000;
const SIZES = Array.from(
  { length: AUTOMATIC_MAX_SEATS - AUTOMATIC_MIN_SEATS + 1 },
  (_, i) => AUTOMATIC_MIN_SEATS + i,
);
const seatsOf = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
const seat = (n: number): Actor => ({ id: seatId(n), host: false });
const host: Actor = { id: 'host', host: true };
const team = (id: string) => role(id)?.team;
const sorted = (ids: readonly string[]) => [...ids].sort();
const bySeat = (g: Game) => [...g.players].sort((a, b) => a.seat - b.seat);
const secrets = (n: number, word = 'secret') =>
  Array.from({ length: n }, (_, i) => `${word}-${i}`);
/** The first `count` secrets whose draw lands on the setup `id`. */
function secretsFor(id: string, count: number, word = 'setup') {
  const players = setupById(id)!.players;
  const out: string[] = [];
  for (let i = 0; out.length < count; i++) {
    const s = `${word}-${i}`;
    if (chooseSetup(s, players)?.id === id) out.push(s);
  }
  return out;
}
const villagerRoles = scriptRoles('horrors')
  .filter((r) => r.team === 'townsfolk')
  .map((r) => r.id);

/** The deal the server would make for `seed` at a table of `n` seats. */
function dealOf(seed: string, n: number, weights?: DealWeights) {
  const plan = planDeal(standardLobby(n), seed, NOW, weights);
  assert.ok(plan, `${seed} at ${n}`);
  return plan;
}
const turnSeat = (seat: number, by: number, n: number) =>
  ((seat - 1 + by) % n) + 1;
/** The same deal with every seat moved `by` seats round the table. */
const turned = (d: Deal, by: number): Deal => {
  const n = d.roles.length;
  return {
    ...d,
    roles: d.roles.map((_, i) => d.roles[(i - by + n) % n]),
    curses: d.curses.map((c) => ({ ...c, seat: turnSeat(c.seat, by, n) })),
    sinfulSeat: d.sinfulSeat ? turnSeat(d.sinfulSeat, by, n) : 0,
  };
};
/** The same deal with the seats counted the other way round. */
const mirrored = (d: Deal): Deal => {
  const n = d.roles.length;
  return {
    ...d,
    roles: [...d.roles].reverse(),
    curses: d.curses.map((c) => ({ ...c, seat: n + 1 - c.seat })),
    sinfulSeat: d.sinfulSeat ? n + 1 - d.sinfulSeat : 0,
  };
};
function featuresOf(d: Deal) {
  const g = standardLobby(d.roles.length);
  applyDeal(g, d, NOW);
  return dealFeatures(g);
}

void test('every deal at every size is a complete setup of the list with the picks the setup rules ask for', () => {
  for (const n of SIZES) {
    const dealt = new Set<string>();
    for (const [i, seed] of secrets(40, 'size-' + n).entries()) {
      const g = standardLobby(n);
      if (i % 2) g.unrated = true;
      const director = startAutomatic(g, seat(1), seed, NOW);
      const players = bySeat(g);
      const cursed = players.filter((p) => p.curse);
      const setup = setupMatching(
        players.map((p) => p.role),
        cursed.map((p) => p.curse!),
      );
      assert.ok(setup, `${seed}: ${players.map((p) => p.role).join()}`);
      assert.equal(setup.players, n);
      dealt.add(setup.id);
      assert.deepEqual(
        players.map((p) => p.seat),
        seatsOf(n),
      );
      // Each curse on a different Villager; none below seven seats.
      assert.ok(cursed.every((p) => team(p.role) === 'townsfolk'));
      assert.equal(cursed.length, n < 7 ? 0 : setup.curses.length);
      // The Fractured second role: an out-of-play Villager nobody wears.
      for (const p of cursed.filter((p) => p.curse === 'fractured')) {
        assert.ok(p.fractured && villagerRoles.includes(p.fractured));
        assert.ok(!players.some((q) => q.role === p.fractured));
        assert.ok(!g.bluffs.includes(p.fractured));
      }
      // The Detective's Sinful Villager: an uncursed Villager on another
      // seat, exactly when a Detective is in play.
      const sinful = players.find((p) => p.id === g.redHerring);
      if (detectiveInPlay(g)) {
        assert.ok(sinful && !sinful.curse, seed);
        assert.equal(team(sinful.role), 'townsfolk');
      } else assert.equal(g.redHerring, '');
      // The Executioner's target: another seat, never the Horror.
      for (const p of players.filter((p) => p.role === 'executioner')) {
        const charge = players.find((q) => q.id === p.charge);
        assert.ok(charge && charge.id !== p.id, seed);
        assert.notEqual(team(charge.role), 'demon');
      }
      // Masks: three different spare Villager roles at seven seats or
      // more, none below, and evil introductions only with them.
      const spare = spareVillagers(
        [...setup.roles, ...cursed.map((p) => p.fractured ?? '')],
        n,
      );
      assert.equal(g.bluffs.length, n < 7 ? 0 : 3);
      assert.equal(g.bluffs.length, bluffsNeeded(g, villagerRoles));
      assert.equal(new Set(g.bluffs).size, g.bluffs.length);
      for (const mask of g.bluffs) assert.ok(spare.includes(mask), mask);
      assert.equal(
        tasks(g).some((t) => t.role === 'minioninfo'),
        n >= 7,
      );
      // The first night has begun, rated or not as the lobby had it, as a
      // game the server can run.
      assert.deepEqual([g.phase, g.night, g.ranked], ['night', 1, !g.unrated]);
      assert.equal(g.progression, undefined);
      assert.equal(automaticIssue(g), '');
      assert.equal(director.seed, seed);
      assert.deepEqual(g.director && Object.keys(g.director).sort(), [
        'policy',
        'round',
      ]);
    }
    // Every setup of the size is dealt.
    assert.deepEqual(sorted([...dealt]), sorted(setupsFor(n).map((s) => s.id)));
  }
});

void test('a deal the setup rules refuse is never dealt and never overridden', () => {
  const [lanterns] = dealCandidates(
    secretsFor('horrors-8-lanterns', 1, 'refusals')[0],
    8,
  );
  const [locked] = dealCandidates(
    secretsFor('horrors-10-locked-doors', 1, 'refusals')[0],
    10,
  );
  const [fire] = dealCandidates(
    secretsFor('horrors-10-fear-and-fire', 1, 'refusals')[0],
    10,
  );
  const [small] = dealCandidates(
    secretsFor('horrors-5-fear-and-fire', 1, 'refusals')[0],
    5,
  );
  const at = (d: Deal, id: string) => d.roles.indexOf(id) + 1;
  const refused: Record<string, Deal> = {
    'the Sinful Villager is the cursed seat': {
      ...lanterns,
      sinfulSeat: lanterns.curses[0].seat,
    },
    'a mask somebody holds': {
      ...lanterns,
      masks: ['detective', lanterns.masks[1], lanterns.masks[2]],
    },
    'the same mask twice': {
      ...lanterns,
      masks: [lanterns.masks[0], lanterns.masks[0], lanterns.masks[2]],
    },
    'the curse on the Horror': {
      ...lanterns,
      curses: [{ ...lanterns.curses[0], seat: at(lanterns, 'monster') }],
    },
    'a Sinful Haunt': { ...lanterns, sinfulSeat: at(lanterns, 'succubus') },
    'a Sinful Traveler': { ...lanterns, sinfulSeat: at(lanterns, 'jester') },
    'two Horrors': {
      ...lanterns,
      roles: lanterns.roles.map((id) => (id === 'jester' ? 'monster' : id)),
    },
    'seven roles': { ...lanterns, roles: lanterns.roles.slice(1) },
    'a setup not on the list': { ...lanterns, setup: 'horrors-8-nope' },
    'two curses on one seat': {
      ...locked,
      curses: [
        locked.curses[0],
        { ...locked.curses[1], seat: locked.curses[0].seat },
      ],
    },
    'a second role somebody holds': { ...locked, fracturedRole: 'doctor' },
    'a Haunt as the second role': { ...locked, fracturedRole: 'banshee' },
    'a mask that is the second role': {
      ...locked,
      masks: [locked.fracturedRole, locked.masks[1], locked.masks[2]],
    },
    'the Horror as the Executioner’s target': {
      ...fire,
      chargeRole: 'monster',
    },
    'the Executioner as their own target': {
      ...fire,
      chargeRole: 'executioner',
    },
    'no target for the Executioner': { ...fire, chargeRole: '' },
    'masks below seven seats': {
      ...small,
      masks: ['judge', 'teacher', 'pastor'],
    },
  };
  for (const [name, deal] of Object.entries(refused)) {
    const n = setupById(deal.setup)?.players ?? 8;
    const g = standardLobby(n);
    const before = JSON.stringify(g);
    assert.equal(
      planDeal(standardLobby(n), 'refusals', NOW, undefined, [deal]),
      null,
      name,
    );
    assert.equal(JSON.stringify(g), before, name);
  }
  // The setup commands let a Storyteller swap a role for another of its
  // kind. The server's deal is checked against the setup afterwards.
  const swapped = {
    ...lanterns,
    roles: lanterns.roles.map((id) => (id === 'carpenter' ? 'doctor' : id)),
  };
  const g = standardLobby(8);
  applyDeal(g, lanterns, NOW);
  assert.equal(dealtAs(g, lanterns), true);
  assert.equal(dealtAs(g, swapped), false);
  assert.equal(
    planDeal(standardLobby(8), 'refusals', NOW, undefined, [swapped]),
    null,
  );
  // A legal deal among refused ones is still found.
  const plan = planDeal(standardLobby(8), 'refusals', NOW, undefined, [
    refused['a Sinful Haunt'],
    lanterns,
  ]);
  assert.deepEqual(plan?.chosen.deal, lanterns);
  assert.equal(plan?.compared.length, 1);
  // A size with no setup has no deal at all.
  assert.deepEqual(dealCandidates('refusals', 4), []);
  assert.deepEqual(dealCandidates('refusals', 11), []);
  assert.equal(dealPins('refusals', 11), null);
});

void test('the comparison is bounded and decided by the secret', () => {
  for (const n of SIZES)
    for (const seed of secrets(12, 'bounded-' + n)) {
      const candidates = dealCandidates(seed, n);
      assert.ok(candidates.length >= 1 && candidates.length <= DEAL_CANDIDATES);
      assert.equal(
        new Set(candidates.map((d) => d.roles.join())).size,
        candidates.length,
      );
      const plan = dealOf(seed, n);
      assert.equal(plan.compared.length, candidates.length);
      // The best total wins; the same secret always gives the same deal.
      assert.ok(plan.compared.every((c) => c.total <= plan.chosen.total));
      assert.deepEqual(dealOf(seed, n).chosen, plan.chosen);
      assert.equal(dealtAs(plan.dealt, plan.chosen.deal), true);
    }
  // A caller cannot make the server compare more.
  const many = secrets(30).flatMap((s) => dealCandidates(s, 8));
  const plan = planDeal(standardLobby(8), 'bounded', NOW, undefined, many);
  assert.equal(plan?.compared.length, DEAL_CANDIDATES);
  // Two secrets from the server are never the same.
  assert.match(matchSecret(), /^[0-9a-f]{64}$/);
  assert.notEqual(matchSecret(), matchSecret());
});

void test('no weight can move the setup, the curses, the second role, the Sinful Villager, the target or the masks', () => {
  const weightings: DealWeights[] = [
    DEAL_WEIGHTS,
    { connection: 1, coverage: 0 },
    { connection: 0, coverage: 1 },
    { connection: -1, coverage: -1 },
    { connection: 5, coverage: -3 },
  ];
  let moved = 0;
  for (const n of SIZES)
    for (const seed of secrets(20, 'pins-' + n)) {
      const pins = dealPins(seed, n)!;
      // Every arrangement compared carries the same pins.
      for (const d of dealCandidates(seed, n)) {
        const { roles: _roles, ...carried } = d;
        assert.deepEqual(carried, pins);
        for (const c of pins.curses) assert.equal(d.roles[c.seat - 1], c.role);
        if (pins.sinfulSeat)
          assert.equal(d.roles[pins.sinfulSeat - 1], pins.sinfulRole);
      }
      const usual = dealOf(seed, n);
      for (const weights of weightings) {
        const { chosen, dealt } = dealOf(seed, n, weights);
        if (chosen.deal.roles.join() !== usual.chosen.deal.roles.join())
          moved++;
        const players = bySeat(dealt);
        assert.deepEqual(
          players
            .filter((p) => p.curse)
            .map((p) => ({ curse: p.curse, role: p.role, seat: p.seat })),
          [...pins.curses].sort((a, b) => a.seat - b.seat),
        );
        assert.equal(
          players.find((p) => p.curse === 'fractured')?.fractured ?? '',
          pins.fracturedRole,
        );
        const sinful = players.find((p) => p.id === dealt.redHerring);
        assert.deepEqual(
          [sinful?.seat ?? 0, sinful?.role ?? ''],
          [pins.sinfulSeat, pins.sinfulRole],
        );
        const executioner = players.find((p) => p.role === 'executioner');
        assert.equal(
          players.find((p) => p.id === executioner?.charge)?.role ?? '',
          pins.chargeRole,
        );
        assert.deepEqual(dealt.bluffs, pins.masks);
      }
    }
  // The weights do decide something: where the other roles sit.
  assert.ok(moved > 0);
});

void test('names, accounts and who organizes change nothing about a deal', () => {
  for (const n of SIZES)
    for (const seed of secrets(6, 'who-' + n)) {
      const usual = planDeal(standardLobby(n, 1), seed, NOW);
      const other = planDeal(
        standardLobby(n, n, (k) => 'Somebody else ' + k * 7, 'another-account'),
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
  for (const n of SIZES)
    for (const seed of secrets(4, 'turn-' + n))
      for (const deal of dealCandidates(seed, n).slice(0, 3)) {
        const features = featuresOf(deal);
        for (const value of Object.values(features))
          if (value) ones++;
          else zeros++;
        for (let by = 1; by < n; by++)
          assert.deepEqual(featuresOf(turned(deal, by)), features);
        assert.deepEqual(featuresOf(mirrored(deal)), features);
      }
  // Both answers occur, so the comparison is not trivially the same.
  assert.ok(ones > 0 && zeros > 0);
  // A setup without both the Teacher and the Librarian scores nothing.
  const flat = dealCandidates(
    secretsFor('horrors-8-locked-doors', 1, 'flat')[0],
    8,
  );
  for (const deal of flat)
    assert.deepEqual(featuresOf(deal), { connection: 0, coverage: 0 });
});

// ---- Patterns over many secrets ----------------------------------------------
//
// A player who knew a seat or a neighbor was more likely to hold some role
// could play on it, so the deal must show none. `patterns` counts, over
// many deals of one setup, how often each role and each pinned pick lands
// on each seat and how often each pair sits each number of seats apart,
// and reports the counts furthest from even.
function patterns(deals: readonly Deal[]) {
  const n = deals[0].roles.length;
  const seats = new Map<string, number[]>();
  const apart = new Map<string, number[]>();
  const count = (m: Map<string, number[]>, key: string, i: number) => {
    const row = m.get(key) ?? Array<number>(n).fill(0);
    row[i]++;
    m.set(key, row);
  };
  for (const d of deals) {
    const at = new Map(d.roles.map((id, i) => [id, i]));
    for (const c of d.curses) at.set(`the ${c.curse} curse`, c.seat - 1);
    if (deals.every((x) => x.sinfulSeat))
      at.set('the Sinful Villager', d.sinfulSeat - 1);
    for (const [a, i] of at) {
      count(seats, a, i);
      for (const [b, j] of at)
        if (a < b && i !== j) count(apart, `${a} to ${b}`, (j - i + n) % n);
    }
  }
  const shares = (m: Map<string, number[]>, from: number) =>
    [...m].flatMap(([key, row]) => {
      const total = row.reduce((sum, x) => sum + x, 0);
      return row.slice(from).map((x, i) => ({
        what: `${key} @${i + from}`,
        share: x / total,
      }));
    });
  const range = (list: { what: string; share: number }[]) => {
    const order = [...list].sort((a, b) => a.share - b.share);
    return { least: order[0], most: order[order.length - 1] };
  };
  return {
    seats: range(shares(seats, 0)),
    apart: range(shares(apart, 1)),
    evenSeat: 1 / n,
    evenApart: 1 / (n - 1),
  };
}
const LANTERNS_8 = 'horrors-8-lanterns';
const MANY = secretsFor(LANTERNS_8, 1200, 'pattern');
let many: Deal[] | undefined;
const manyDeals = () => (many ??= MANY.map((s) => dealOf(s, 8).chosen.deal));

void test('over many secrets no seat and no neighbor of the eight-seat Lanterns deal is predictable', () => {
  const found = patterns(manyDeals());
  // Every role, the curse and the Sinful Villager land on every seat about
  // one time in eight.
  assert.ok(
    found.seats.least.share > found.evenSeat * 0.7,
    found.seats.least.what,
  );
  assert.ok(
    found.seats.most.share < found.evenSeat * 1.3,
    found.seats.most.what,
  );
  // Every pair sits every distance apart about one time in seven.
  assert.ok(
    found.apart.least.share > found.evenApart * 0.65,
    found.apart.least.what,
  );
  assert.ok(
    found.apart.most.share < found.evenApart * 1.35,
    found.apart.most.what,
  );
});

void test('the pattern check flags a deal that prefers where the evil seats are', () => {
  // The same deals with one rule added: the Horror and its Haunt never sit
  // side by side. The count sees it at once.
  const rigged = manyDeals().filter((d) => {
    const gap = Math.abs(
      d.roles.indexOf('monster') - d.roles.indexOf('succubus'),
    );
    return gap !== 1 && gap !== 7;
  });
  const found = patterns(rigged);
  assert.match(found.apart.least.what, /monster to succubus @[17]/);
  assert.ok(found.apart.least.share < found.evenApart * 0.65);
  // And a deal that always seats one role first.
  const first = patterns(
    manyDeals().map((d) => turned(d, 8 - d.roles.indexOf('teacher'))),
  );
  assert.ok(first.seats.most.share > found.evenSeat * 1.3);
});

void test('every other setup of the list shows no pattern of its own either [slow]', () => {
  for (const setup of AUTOMATIC_SETUPS) {
    if (setup.id === LANTERNS_8) continue;
    const deals = secretsFor(setup.id, 1200, 'ring-' + setup.id).map(
      (s) => dealOf(s, setup.players).chosen.deal,
    );
    const found = patterns(deals);
    const what = (x: { what: string; share: number }) =>
      `${setup.id}: ${x.what} ${x.share.toFixed(3)}`;
    // The comparison prefers a Teacher seated between a Villager and
    // somebody else, which a Lanterns table of six or seven seats shows
    // more plainly than a larger one: fewer seats, so the Teacher's
    // neighbors fix more of the ring.
    const small = setup.players < 8;
    assert.ok(
      found.seats.least.share > found.evenSeat * 0.55,
      what(found.seats.least),
    );
    assert.ok(
      found.seats.most.share < found.evenSeat * 1.45,
      what(found.seats.most),
    );
    assert.ok(
      found.apart.least.share > found.evenApart * (small ? 0.45 : 0.5),
      what(found.apart.least),
    );
    assert.ok(
      found.apart.most.share < found.evenApart * (small ? 1.9 : 1.5),
      what(found.apart.most),
    );
  }
});

void test('the pinned picks are spread evenly over what the rules allow', () => {
  const tally = (values: string[]) => {
    const counts = new Map<string, number>();
    for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
    return [...counts.entries()].map(
      ([k, x]) => [k, x / values.length] as const,
    );
  };
  const even = (
    shares: (readonly [string, number])[],
    options: number,
    slack: number,
    what: string,
  ) => {
    assert.equal(shares.length, options, what);
    for (const [k, share] of shares)
      assert.ok(Math.abs(share * options - 1) < slack, `${what} ${k} ${share}`);
  };
  // Each size's setups are drawn about equally often.
  for (const n of SIZES) {
    const picks = secrets(3000, 'spread-' + n).map(
      (s) => chooseSetup(s, n)!.id,
    );
    even(tally(picks), setupsFor(n).length, 0.15, `setups at ${n}`);
  }
  for (const setup of AUTOMATIC_SETUPS) {
    const pins = secretsFor(setup.id, 900, 'spread-' + setup.id).map((s) =>
      dealPins(s, setup.players)!,
    );
    const villagers = setup.roles.filter((id) => team(id) === 'townsfolk');
    // Each curse may land on any Villager role and any seat.
    for (const curse of setup.curses) {
      const mine = pins.map((p) => p.curses.find((c) => c.curse === curse)!);
      even(
        tally(mine.map((c) => c.role)),
        villagers.length,
        0.3,
        `${setup.id} ${curse} role`,
      );
      even(
        tally(mine.map((c) => String(c.seat))),
        setup.players,
        0.3,
        `${setup.id} ${curse} seat`,
      );
    }
    // Any Villager role may be the Sinful Villager, on any seat, whenever
    // a Detective is dealt or is the Fractured second role.
    const sinful = pins.filter((p) => p.sinfulSeat);
    assert.equal(
      sinful.length > 0,
      setup.roles.includes('detective') || setup.curses.includes('fractured'),
      `${setup.id} sinful`,
    );
    if (sinful.length === pins.length) {
      even(
        tally(sinful.map((p) => p.sinfulRole)),
        villagers.length,
        0.3,
        `${setup.id} sinful role`,
      );
      even(
        tally(sinful.map((p) => String(p.sinfulSeat))),
        setup.players,
        0.3,
        `${setup.id} sinful seat`,
      );
    }
    // Any spare Villager role may be the second role or a mask.
    if (pins[0].fracturedRole)
      even(
        tally(pins.map((p) => p.fracturedRole)),
        spareVillagers(setup.roles, setup.players).length,
        0.35,
        `${setup.id} second role`,
      );
    if (pins[0].masks.length) {
      const masks = tally(pins.flatMap((p) => p.masks));
      for (const [k, share] of masks)
        assert.ok(
          Math.abs(share * masks.length - 1) < 0.35,
          `${setup.id} mask ${k} ${share}`,
        );
    }
    // Any role but the Horror's and their own may be the Executioner's target.
    if (pins[0].chargeRole)
      even(
        tally(pins.map((p) => p.chargeRole)),
        setup.roles.filter((id) => id !== 'executioner' && team(id) !== 'demon')
          .length,
        0.3,
        `${setup.id} target`,
      );
  }
});

// ---- Starting ---------------------------------------------------------------

/** Everything a seat could see or be sent, for every seat and for nobody. */
const everyView = (g: Game) =>
  JSON.stringify(
    [
      ...g.players.map((p) => ({ id: p.id, host: false })),
      host,
      { id: 'nobody', host: false },
    ].map((a) => view(g, a, 1, NOW)),
  );

void test('a start that cannot be completed deals nothing and tells nobody anything', () => {
  const attempts: [string, number, (g: Game) => void, Actor, RegExp][] = [
    ['another player asks', 8, () => undefined, seat(2), /organizer/],
    ['a Storyteller credential asks', 8, () => undefined, host, /organizer/],
    [
      'a player left',
      5,
      (g) => void g.players.splice(3, 1),
      seat(1),
      /At least 5 players are needed: 4 are here/,
    ],
    [
      'a player stood up',
      8,
      (g) => void (g.players[5].seat = 0),
      seat(1),
      /Everyone needs a seat/,
    ],
    [
      'the organizer left',
      8,
      (g) => void (g.automatic!.organizer = ''),
      seat(1),
      /organizer/,
    ],
    ['a Sandbox table', 8, (g) => void (g.sandbox = true), seat(1), /Sandbox/],
  ];
  for (const [name, n, change, actor, message] of attempts) {
    const g = standardLobby(n);
    change(g);
    const before = JSON.stringify(g);
    const seen = everyView(g);
    assert.throws(() => startAutomatic(g, actor, 'abort', NOW), message, name);
    assert.equal(JSON.stringify(g), before, name);
    assert.equal(everyView(g), seen, name);
  }
  assert.equal(ORGANIZER_ONLY.includes('organizer'), true);
  // Every arrangement refused: the search is exhausted, not widened.
  const seed = secretsFor(LANTERNS_8, 1, 'abort')[0];
  const [good] = dealCandidates(seed, 8);
  const g = standardLobby(8);
  const before = JSON.stringify(g);
  assert.throws(
    () =>
      startAutomatic(g, seat(1), seed, NOW, true, [
        { ...good, sinfulSeat: good.curses[0].seat },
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
  for (const n of [5, 7, 8, 10]) {
    const table = FakeTable.lobby(n === 8 ? lanternsLobby() : standardLobby(n));
    const seats = seatsOf(n);
    const drawn: string[] = [];
    table.secret = () => {
      drawn.push(matchSecret());
      return drawn[drawn.length - 1];
    };
    // Before the start no view holds a role, a pick or a private message.
    const lobby = table.game;
    for (const k of seats) {
      const v = view(lobby, seat(k), 1, NOW);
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
    assert.ok(
      setupMatching(
        g.players.map((p) => p.role),
        g.players.flatMap((p) => (p.curse ? [p.curse] : [])),
      ),
    );

    // Right after: a private message for each seat, read by that seat only.
    // The Executioner also reads the charge, a Fractured player tonight's
    // role, and at seven seats or more Evil who they are with.
    assert.deepEqual(
      sorted([...new Set(g.messages.map((m) => m.to))]),
      sorted(seats.map(seatId)),
    );
    for (const k of seats) {
      const me = g.players.find((p) => p.id === seatId(k))!;
      const mine = view(g, seat(k), 1, NOW);
      assert.equal(mine.host, false);
      assert.equal(mine.roleSet, null);
      // An Amnesiac is told nothing and a Fractured player both roles by
      // name; every other curse leaves the role card.
      assert.equal(
        mine.character?.id,
        me.curse === 'amnesiac' || me.curse === 'fractured' ? '' : me.role,
      );
      const more = [
        me.role === 'executioner',
        me.curse === 'fractured',
        n >= 7 && ['minion', 'demon'].includes(team(me.role)!),
      ].filter(Boolean).length;
      assert.deepEqual(
        mine.messages.map((m) => m.to),
        Array.from({ length: 1 + more }, () => me.id),
      );
      assert.ok(mine.players.every((p) => !('role' in p)));
      // The match's secret is in no view.
      assert.ok(!JSON.stringify(mine).includes(table.director!.seed));
      // Moving two other uncursed Villagers' roles, the Sinful Villager or
      // (for all but the Horror, who is shown them) the masks changes
      // nothing this seat can see.
      const changed = structuredClone(g);
      const [a, b] = changed.players.filter(
        (p) => p.id !== me.id && team(p.role) === 'townsfolk' && !p.curse,
      );
      [a.role, b.role] = [b.role, a.role];
      if (g.redHerring)
        changed.redHerring = changed.players.find(
          (p) => p.id !== g.redHerring && p.id !== me.id,
        )!.id;
      if (team(me.role) !== 'demon')
        changed.bluffs = g.bluffs.length
          ? ['doctor', 'judge', 'vigilante']
          : [];
      assert.deepEqual(
        view(changed, seat(k), 1, NOW),
        mine,
        `seat ${k} of ${n} (${me.role})`,
      );
    }
    // A second start finds a game already started and deals nothing.
    await assert.rejects(
      table.act(seat(1), { action: 'startAutomatic' }, NOW + 1),
      /already started/,
    );
    assert.equal(table.director?.seed, g.director && drawn[1]);
    assert.equal(table.game, g);
  }
});
