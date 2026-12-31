// Public evidence at the real table object, with the trial opened by hand:
// which notice the players agree under, when it may move a clue, that
// anything missing leaves the mechanics alone, and that a clue once given
// stands while what moved it is forgotten.
import test from 'node:test';
import assert from 'node:assert/strict';
import { tasks } from '../lib/game/engine.ts';
import { removeMember } from '../lib/game/membership.ts';
import { settleOnline } from '../lib/game/online.ts';
import {
  INFLUENCE_TERMS,
  LISTENING_CHANGED,
  LISTENING_TERMS,
  listens,
} from '../lib/game/online/listening.ts';
import type { Influence } from '../lib/game/signals/gate.ts';
import { listeningScope } from '../lib/game/signals/hearing.ts';
import type { Observation } from '../lib/game/signals/observe.ts';
import { clueOptions } from '../lib/game/storyteller/clues.ts';
import { LANTERNS_ROLES, seatId } from '../lib/game/storyteller/fixture.ts';
import { NEUTRAL_POLICY } from '../lib/game/storyteller/score.ts';
import type { Game } from '../lib/game/types.ts';
import { DEFAULT_CONFIG } from '../lib/rite/types.ts';
import { accountOf, readingTable, type ReadingTable } from './reading-table.ts';

const NAMES = ['Alex', 'Bo', 'Cyrus', 'Dana', 'Edda', 'Finn', 'Gale', 'Ines'];
const LIBRARIAN = 'hoflibrarian:' + seatId(1);
/** A secret under which the talk below moves the Librarian's clue. */
const SECRET = 'influence-3';

const held = (t: ReadingTable) =>
  (t.inside.signals as unknown as { kept: Observation[] }).kept;

type Setup = {
  /** Any part of what has to be in place, left out or changed. */
  influence?: Influence;
  terms?: string;
  switched?: boolean;
  /** The organizer leaves the game rated. */
  rated?: boolean;
  talk?: readonly [number, string][];
  before?: (t: ReadingTable) => Promise<unknown>;
};
const TALK: readonly [number, string][] = [
  [2, 'Gale is evil'],
  [3, 'Gale is evil'],
  [4, 'Gale is not evil'],
  [5, 'Gale is not evil'],
];
/**
 * The example's seats at a table everybody agreed at, after a day of talk
 * and a won Night Rite: only the Librarian's second clue is left to give.
 */
async function evening(o: Setup = {}): Promise<ReadingTable> {
  const t = await readingTable({ name: (n) => NAMES[n - 1] });
  // Asked as on staging, so that the players agree under its notice.
  t.inside.influence = 'trial';
  if (!o.rated)
    assert.equal(await t.act(1, { action: 'setRanked', ranked: false }), '');
  assert.deepEqual(await t.start(), []);
  assert.equal(t.game().online!.listening!.terms, INFLUENCE_TERMS);
  t.inside.influence = o.influence ?? 'trial';
  if (o.switched !== false) await t.flip('ai.text.influence', 'on');
  const day = structuredClone(t.game());
  day.players.forEach((p, i) => {
    p.role = p.shown = LANTERNS_ROLES[i];
    delete p.curse;
    delete p.fractured;
    delete p.fracturedTonight;
    delete p.charge;
  });
  if (o.terms) day.online!.listening!.terms = o.terms;
  Object.assign(day, { phase: 'discussion', day: 1 });
  day.deadline = Date.now() + 600_000;
  const director = { ...t.director()!, seed: SECRET, facts: [], receipts: [] };
  await t.inside.commit(
    day,
    undefined,
    'test',
    Date.now(),
    undefined,
    undefined,
    undefined,
    director,
  );
  for (const [n, text] of o.talk ?? TALK) assert.ok((await t.say(n, text)).ok);
  const night: Game = structuredClone(t.game());
  Object.assign(night, { phase: 'night', night: 2, deadline: null });
  night.rite = {
    config: { ...DEFAULT_CONFIG },
    seed: 'reward',
    epoch: 'reward',
    status: 'complete',
    plans: [],
    squads: [],
    resolvedNight: 1,
    completedNight: 1,
    infoNight: 2,
    rewardApplied: true,
  };
  // Nothing is left of the first night's own deal.
  night.done = [];
  night.nightChoices = {};
  night.nightChoiceTasks = [];
  night.nightResults = {};
  night.nightChoiceDeadline = 1;
  night.done = tasks(night)
    .map((task) => task.key)
    .filter((key) => key !== LIBRARIAN);
  await t.inside.commit(night, undefined, 'test', Date.now());
  await o.before?.(t);
  return t;
}
/** The clue the Librarian was given: the seats and the role it names. */
const given = (t: ReadingTable) => {
  const facts = t.director()!.facts.filter((f) => f.recipient === seatId(1));
  assert.equal(facts.length, 1);
  assert.equal(facts[0].sound, true);
  return `${facts[0].seats.join('+')}/${facts[0].role}`;
};
const stored = async (t: ReadingTable) => {
  await t.settled();
  return JSON.stringify([
    t.storage.sql.exec('SELECT * FROM parts').toArray(),
    t.storage.sql.exec('SELECT * FROM metadata').toArray(),
    await t.db.prepare('SELECT * FROM sessions').all(),
    await t.db.prepare('SELECT * FROM session_parts').all(),
  ]);
};
/**
 * Lets the server finish the evening: the clue it gives, and the rest of the
 * game as everybody else could tell it apart. One table at a time: the last
 * one opened owns the database.
 */
async function finish(o: Setup) {
  const t = await evening(o);
  const from = Date.now();
  await t.inside.direct(from);
  await t.settled();
  const g = t.game();
  assert.ok(g.done.includes(LIBRARIAN));
  return {
    t,
    clue: given(t),
    rest: {
      phase: g.phase,
      night: g.night,
      day: g.day,
      done: g.done,
      seats: g.players.map((p) => ({ ...p, avatar: '', name: '' })),
      lasts: g.deadline && Math.round((g.deadline - from) / 1000),
      told: g.messages.slice(-1).map((m) => m.to),
    },
  };
}
const plainly = () => finish({ talk: [] });

void test('with everything in place, talk moves a near tie and nothing else', async () => {
  const waiting = await evening({ talk: [] });
  const legal = clueOptions(waiting.game(), LIBRARIAN).candidates.map(
    (c) => `${c.proposition.seats.join('+')}/${c.proposition.role}`,
  );
  await waiting.settled();
  const plain = await plainly();
  const moved = await finish({});
  assert.notEqual(moved.clue, plain.clue);
  assert.ok(legal.includes(moved.clue));
  assert.ok(moved.clue.includes(seatId(7)));
  assert.ok(!plain.clue.includes(seatId(7)));
  assert.deepEqual(moved.rest, plain.rest);
  // Why is told to nobody and kept nowhere.
  assert.doesNotMatch(
    await stored(moved.t),
    /controversy|watermark|leaning|accusation|claims-rules/,
  );
});

void test('anything missing leaves exactly the mechanical clue', async () => {
  const plain = await plainly();
  const missing: [string, Setup][] = [
    ['no release', { influence: 'closed' }],
    // Released, it still weighs only what people's messages have proven.
    ['a release with nothing proven', { influence: 'released' }],
    ['the switch is off', { switched: false }],
    ['the notice promised no effect', { terms: LISTENING_TERMS }],
    ['the game is rated', { rated: true }],
    ['one player takes it back', { before: (t) => t.agree(8, false) }],
    [
      'an account leaves the test',
      {
        before: async (t) => {
          await t.run(
            'DELETE FROM claim_testers WHERE account=?',
            accountOf(4),
          );
          await t.table.notify(t.code);
        },
      },
    ],
    ['reading is switched off', { before: (t) => t.flip('ai.text', 'off') }],
    ['the table restarted', { before: async (t) => t.inside.signals.clear() }],
    [
      'it cannot be worked out',
      {
        before: async (t) => {
          t.inside.signals.of = () => {
            throw new Error('no memory');
          };
        },
      },
    ],
  ];
  const logged: unknown[] = [];
  const log = console.error;
  console.error = (entry: unknown) => void logged.push(entry);
  try {
    for (const [what, setup] of missing) {
      const t = await finish(setup);
      assert.equal(t.clue, plain.clue, what);
      assert.deepEqual(t.rest, plain.rest, what);
    }
  } finally {
    console.error = log;
  }
  // Only the one that failed is logged, by its place and no more.
  assert.ok(logged.length);
  for (const entry of logged)
    assert.match(JSON.stringify(entry), /GameTable\.evidence/);
  assert.doesNotMatch(JSON.stringify(logged), /Gale|controversy|no memory/);
});

void test('whatever ends it leaves the clue to the mechanics at the very next step', async () => {
  const flip = (key: string) => (t: ReadingTable) => t.flip(key, 'off');
  /** Whether the talk itself is forgotten, or only not allowed to count. */
  const changes: [string, boolean, (t: ReadingTable) => Promise<unknown>][] = [
    ['a player stops it', true, (t) => t.agree(5, false)],
    [
      'a player blocks another',
      true,
      async (t) => {
        await t.run(
          "INSERT INTO friendships (requester,addressee,status,created,updated) VALUES (?,?,'blocked',0,0)",
          accountOf(2),
          accountOf(7),
        );
        await t.table.notify(t.code);
      },
    ],
    [
      'a seat leaves the table',
      true,
      async (t) => {
        const g = structuredClone(t.game());
        const now = Date.now();
        const left = removeMember(
          g,
          { id: 'host', host: true },
          seatId(8),
          now,
        );
        settleOnline(g, now);
        await t.inside.commit(g, undefined, 'remove', now, left);
      },
    ],
    [
      'the AI Storyteller is switched off',
      true,
      async (t) => {
        await flip('ai')(t);
        await t.table.notify(t.code);
      },
    ],
    [
      'reading is switched off',
      true,
      async (t) => {
        await flip('ai.text')(t);
        await t.table.notify(t.code);
      },
    ],
    // The table is told of none of these: its next step reads the switch.
    ['the AI Storyteller is switched off, untold', false, flip('ai')],
    ['reading is switched off, untold', false, flip('ai.text')],
    ['influence is switched off', false, flip('ai.text.influence')],
    ['scoring is switched off', false, flip('ai.scoring')],
  ];
  for (const [what, forgotten, before] of changes) {
    // The same change at a table where nobody had said a word.
    const quiet = await finish({ talk: [], before });
    const loud = await finish({ before });
    assert.equal(loud.clue, quiet.clue, what);
    assert.deepEqual(loud.rest, quiet.rest, what);
    assert.equal(listens(loud.t.game()), !forgotten, what);
    if (forgotten) assert.equal(held(loud.t).length, 0, what);
  }
});

void test('only a trial asks under the notice that says what it may do', async () => {
  const asked = (t: ReadingTable) => t.seen(2).online!.listening?.terms;
  const offer = (t: ReadingTable, enabled = true) =>
    t.act(1, { action: 'automaticListening', enabled, terms: INFLUENCE_TERMS });
  const t = await readingTable();
  // As in production: the organizer's device cannot name another notice.
  assert.equal(await offer(t), '');
  assert.equal(asked(t), undefined);
  assert.equal(t.game().online!.listening!.terms, LISTENING_TERMS);
  assert.equal(await t.agree(2), '');
  // The trial opens. Whoever agreed is asked again, and an answer to the
  // earlier notice, from a page that still shows it, does not count.
  t.inside.influence = 'trial';
  const { transcript } = t.game().online!;
  const early = { action: 'agreeListening', agree: true, transcript };
  for (const terms of [undefined, LISTENING_TERMS])
    assert.equal(await t.act(3, { ...early, terms }), LISTENING_CHANGED);
  assert.equal(asked(t), INFLUENCE_TERMS);
  assert.deepEqual(t.game().online!.listening!.agreed, []);
  assert.equal(await t.agree(3), '');
  assert.deepEqual(t.game().online!.listening!.agreed, [seatId(3)]);
  // It closes: nobody is left with a notice of something that cannot happen.
  t.inside.influence = 'closed';
  assert.equal(
    await t.act(4, { ...early, terms: INFLUENCE_TERMS }),
    LISTENING_CHANGED,
  );
  assert.equal(asked(t), undefined);
  assert.deepEqual(t.game().online!.listening!.agreed, []);
});

void test('a table opens it by the settings of its deployment alone', async () => {
  const t = await readingTable();
  const GameTable = t.table.constructor as new (
    ctx: DurableObjectState,
    env: unknown,
  ) => typeof t.table;
  const level = (env: unknown) =>
    (new GameTable(t.inside.ctx, env) as unknown as typeof t.inside).influence;
  const vars = { PUBLIC_INFLUENCE_TRIAL: 'on' };
  assert.equal(level({ ...vars, ENVIRONMENT: 'staging' }), 'trial');
  assert.equal(level({ ...vars, ENVIRONMENT: 'production' }), 'closed');
  assert.equal(level({}), 'closed');
});

void test('switches that cannot be read allow nothing', async () => {
  const plain = await plainly();
  const t = await evening();
  const { forgetFlags } = await import('../lib/flags/flags.ts');
  const prepare = t.db.prepare.bind(t.db);
  forgetFlags();
  t.db.prepare = (sql: string) => {
    if (sql.includes('feature_flags')) throw Error('D1 is away');
    return prepare(sql);
  };
  await t.inside.direct(Date.now());
  t.db.prepare = prepare;
  assert.equal(given(t), plain.clue);
});

void test('scored choices off leaves the neutral clue, whatever was said', async () => {
  const off = (talk: Setup['talk']) =>
    finish({ talk, before: (t) => t.flip('ai.scoring', 'off') });
  const quiet = await off([]);
  const loud = await off(TALK);
  assert.equal(loud.t.director()!.policy, NEUTRAL_POLICY);
  assert.equal(loud.clue, quiet.clue);
});

void test('a clue once given stands, once, and what moved it never comes back', async () => {
  const t = await evening();
  await t.inside.direct(Date.now());
  const clue = given(t);
  const told = t.game().messages.length;
  // The same moment again, from the alarm or a second delivery.
  await t.inside.direct(Date.now());
  await t.table.alarm();
  assert.equal(given(t), clue);
  // Somebody takes their agreement back.
  assert.equal(await t.agree(3, false), '');
  assert.equal(held(t).length, 0);
  assert.equal(given(t), clue);
  // The object is evicted and wakes from its storage.
  await t.settled();
  const GameTable = t.table.constructor as new (
    ctx: DurableObjectState,
    env: unknown,
  ) => typeof t.table;
  const again = new GameTable(t.inside.ctx, {}) as unknown as typeof t.inside;
  again.influence = 'trial';
  await again.current(t.code);
  assert.equal(listeningScope(again.game, again.meta!.director), null);
  assert.equal(
    (again.signals as unknown as { kept: unknown[] }).kept.length,
    0,
  );
  await again.direct(Date.now());
  assert.deepEqual(
    again.meta!.director!.facts.map(
      (f) => `${f.recipient} ${f.seats.join('+')}/${f.role}`,
    ),
    [`${seatId(1)} ${clue}`],
  );
  assert.equal(again.game!.messages.length, told);
});

void test('a table that wakes before the clue is due gives the mechanical one', async () => {
  const plain = await plainly();
  const t = await evening();
  await t.settled();
  const GameTable = t.table.constructor as new (
    ctx: DurableObjectState,
    env: unknown,
  ) => typeof t.table;
  const again = new GameTable(t.inside.ctx, {}) as unknown as typeof t.inside;
  again.influence = 'trial';
  await again.current(t.code);
  // The agreement still stands, but nothing that was heard under it does.
  assert.ok(listeningScope(again.game, again.meta!.director));
  await again.direct(Date.now());
  const [fact] = again.meta!.director!.facts;
  assert.equal(`${fact.seats.join('+')}/${fact.role}`, plain.clue);
});
