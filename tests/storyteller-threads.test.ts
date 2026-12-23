import test from 'node:test';
import assert from 'node:assert/strict';
import { nightChoiceTask } from '../lib/game/engine.ts';
import type { StoredFact } from '../lib/game/storyteller/facts.ts';
import { seatId } from '../lib/game/storyteller/fixture.ts';
import {
  LAB_FIXTURES,
  LAB_SEED,
  LIBRARIAN,
  type LabCase,
} from '../lib/game/storyteller/lab.ts';
import { rankFor } from '../lib/game/storyteller/score.ts';
import {
  bookFor,
  comparable,
  incompatible,
  isOpen,
  relate,
  revealing,
  THREAD_SETTINGS,
  threadBook,
  type ThreadBook,
} from '../lib/game/storyteller/threads.ts';
import { FakeTable } from './director-table.ts';

const s = (n: number) => seatId(n);
let revision = 0;
/** A delivered result, as the server keeps it. */
function fact(f: Partial<StoredFact> & { id: string }): StoredFact {
  const seats = [...(f.seats ?? [s(2), s(4)])].sort();
  return {
    night: 1,
    ability: 'hoflibrarian',
    recipient: s(1),
    sound: true,
    chosen: f.ability !== 'detective',
    rev: ++revision,
    truth: Object.fromEntries(seats.map((id) => [id, 'drifter'])),
    ...f,
    seats,
  };
}
const clue = (
  id: string,
  role: string,
  seats: number[],
  more: Partial<StoredFact> = {},
) => fact({ id, role, seats: seats.map(s), ...more });
const answer = (
  id: string,
  yes: boolean,
  seats: number[],
  more: Partial<StoredFact> = {},
) =>
  fact({
    id,
    ability: 'detective',
    recipient: s(5),
    answer: yes ? 'Yes' : 'No',
    seats: seats.map(s),
    ...(yes && { mistaken: [] }),
    ...more,
  });
// A Detective told Yes about seats 2 and 4 because seat 2, the Watchman,
// is their designated Sinful Villager.
const wrongYes = (id = 'n1:detective', night = 1, rev?: number) =>
  answer(id, true, [2, 4], {
    night,
    ...(rev && { rev }),
    mistaken: [{ seat: s(2), role: 'watchman', via: 'designated' }],
    truth: { [s(2)]: 'watchman', [s(4)]: 'drifter' },
  });
const book = (facts: StoredFact[], cycle = 1, more = {}) =>
  threadBook(facts, { cycle, ...more });
const kinds = (b: ThreadBook) => b.threads.map((t) => t.kind);

// Two results told on night 1 that cannot both hold: a working Teacher
// told the Monster sits among seats 2 and 4, and the same player, impaired
// that night in this made-up pair, told No about the same seats.
const teacherMonster = () =>
  clue('n1:teacher', 'monster', [2, 4], {
    ability: 'teacher',
    recipient: s(3),
    truth: { [s(2)]: 'monster', [s(4)]: 'drifter' },
  });
const impairedNo = (more: Partial<StoredFact> = {}) =>
  answer('n1:detective-no', false, [2, 4], {
    recipient: s(3),
    sound: false,
    truth: { [s(2)]: 'monster', [s(4)]: 'drifter' },
    ...more,
  });

void test('two comparable results that cannot both hold make one thread', () => {
  const a = teacherMonster();
  const b = impairedNo();
  assert.ok(comparable(a, b));
  assert.ok(incompatible(a, b));
  const once = book([a, b]);
  assert.deepEqual(kinds(once), ['contradiction']);
  const [t] = once.threads;
  assert.deepEqual(t.sources, [a.id, b.id]);
  assert.equal(t.cause, 'impairment');
  assert.deepEqual(t.subject, { seat: s(2), role: 'monster' });
  // The same results supplied twice and in reverse order: one thread.
  assert.deepEqual(book([b, a, b, a]).threads, once.threads);
  // Two working results never disagree: nothing is made up to explain one.
  assert.deepEqual(kinds(book([a, impairedNo({ sound: true })])), []);
});

void test('a role change, another night, a redirection or a registration is never a lie', () => {
  const a = teacherMonster();
  const cases: [string, Partial<StoredFact>][] = [
    // Seat 2 held another role when the second result was told.
    ['role change', { truth: { [s(2)]: 'watchman', [s(4)]: 'drifter' } }],
    // The results describe different nights.
    ['another night', { night: 2 }],
    // The engine answered about other seats than the player chose.
    ['redirection', { asked: [s(6), s(7)] }],
  ];
  for (const [name, edit] of cases) {
    const b = impairedNo(edit);
    assert.equal(comparable(a, b), false, name);
    assert.deepEqual(kinds(book([a, b], 2)), [], name);
  }
  // A Yes explained by the designated Sinful Villager is a Red Herring.
  const yes = wrongYes();
  const no = answer('n1:no', false, [2, 4], {
    recipient: s(5),
    sound: false,
    truth: yes.truth,
  });
  assert.equal(comparable(yes, no), false);
  assert.deepEqual(kinds(book([yes, no])), ['red-herring']);
  const [t] = book([yes]).threads;
  assert.deepEqual(t.subject, { seat: s(2), role: 'watchman' });
  assert.equal(t.cause, 'designated');
});

void test('results told privately to different players never count as known together', () => {
  // One Watchman, placed among seats 2 and 4 for one player and among 6
  // and 7 for another, one of them impaired.
  const a = clue('n1:lib', 'watchman', [2, 4], { recipient: s(1) });
  const b = clue('n1:teacher', 'watchman', [6, 7], {
    ability: 'teacher',
    recipient: s(3),
    sound: false,
  });
  assert.equal(comparable(a, b), false);
  assert.deepEqual(kinds(book([a, b])), []);
  // Once one of them is made public, everyone holds it next to the other.
  assert.ok(incompatible({ ...a, shared: true }, b));
  assert.deepEqual(kinds(book([{ ...a, shared: true }, b])), ['contradiction']);
});

void test('a new matching result advances a thread once and a delivery only offers it', () => {
  const first = wrongYes('n1:detective', 1);
  // The next night the Detective is again told Yes because of seat 2.
  const again = wrongYes('n2:detective', 2);
  const b = book([first, again, again], 2);
  assert.equal(b.threads.length, 1);
  assert.deepEqual(b.threads[0].developments, ['n2:detective']);
  assert.equal(b.threads[0].stage, 'developed');
  // A clue placing seat 2's real role reaches the Librarian: offered,
  // never resolved by delivery alone.
  const placed = clue('n2:lib', 'watchman', [2, 6], {
    night: 2,
    truth: { [s(2)]: 'watchman', [s(6)]: 'carpenter' },
  });
  const offered = book([first, placed], 2);
  assert.equal(offered.threads[0].stage, 'offered');
  assert.deepEqual(offered.threads[0].offered, [
    { fact: 'n2:lib', recipient: s(1), cycle: 2 },
  ]);
  // A clue told to an impaired Librarian offers nothing.
  assert.equal(
    book([first, { ...placed, sound: false }], 2).threads[0].stage,
    'open',
  );
  // A clue told before the Detective's answer existed offers nothing.
  const earlier = clue('n1:lib', 'watchman', [2, 6], { rev: 0 });
  assert.equal(book([earlier, first], 1).threads[0].stage, 'open');
});

void test('only a recorded event resolves a thread; a death or a departure never does', () => {
  const first = wrongYes();
  const placed = clue('n2:lib', 'watchman', [2, 6], { night: 2 });
  // The recipient made the clue public: a recorded public act.
  const shared = book([first, { ...placed, shared: true }], 2);
  assert.equal(shared.threads[0].stage, 'resolved');
  assert.equal(shared.threads[0].resolvedBy, 'shared:n2:lib');
  // Seat 2 dying changes nothing: the book never reads deaths.
  const g = FakeTable.automatic().game;
  g.night = 2;
  g.players.find((p) => p.id === s(2))!.alive = false;
  assert.equal(bookFor(g, [first, placed]).threads[0].stage, 'offered');
  // Seat 2 leaving the table makes the thread impossible.
  g.players.find((p) => p.id === s(2))!.departed = true;
  assert.equal(bookFor(g, [first, placed]).threads[0].stage, 'abandoned');
});

void test('limits, fading and expiry hold over a long replay', () => {
  // Standard keeps two threads open at once, Plus three.
  const yes = [2, 3, 4, 6].map((n) =>
    answer(`n1:yes-${n}`, true, [n, 8], {
      recipient: s(5),
      mistaken: [{ seat: s(n), role: 'watchman', via: 'designated' }],
    }),
  );
  const standard = book(yes);
  assert.equal(standard.threads.filter(isOpen).length, 2);
  assert.equal(standard.declined, 2);
  assert.equal(book(yes, 1, { plus: true }).threads.filter(isOpen).length, 3);
  // A thread fades after a full cycle with nothing new and expires after
  // two.
  const first = wrongYes();
  assert.equal(book([first], 2).threads[0].salience, 1);
  assert.equal(book([first], 3).threads[0].salience, 0.5);
  assert.equal(book([first], 4).threads[0].stage, 'expired');
  // Thirty nights of wrong answers, contradictions and clues: the book
  // stays within its limits and every thread ends.
  const long: StoredFact[] = [];
  for (let night = 1; night <= 30; night++) {
    long.push(
      answer(`n${night}:yes`, true, [2 + (night % 5), 8], {
        night,
        mistaken: [
          { seat: s(2 + (night % 5)), role: 'watchman', via: 'designated' },
        ],
      }),
      clue(`n${night}:lib`, 'watchman', [2 + ((night + 1) % 5), 7], {
        night,
      }),
    );
  }
  const replay = book(long, 34);
  assert.ok(replay.threads.length <= THREAD_SETTINGS.limit);
  assert.equal(replay.threads.filter(isOpen).length, 0);
  assert.equal(replay.delivered, 60);
  for (let night = 1; night <= 30; night++)
    assert.ok(
      book(long, night).threads.filter(isOpen).length <=
        THREAD_SETTINGS.standard,
    );
});

void test('a corrected delivery stays recorded but opens and offers nothing', () => {
  const first = wrongYes();
  const placed = clue('n2:lib', 'watchman', [2, 6], { night: 2 });
  // The Detective's answer was on a branch that was thrown away.
  const gone = book([{ ...first, corrected: 9 }, placed], 2);
  assert.deepEqual(gone.threads, []);
  assert.equal(gone.delivered, 2);
  assert.equal(gone.corrected, 1);
  // The clue was withdrawn instead: the thread stays open, unoffered.
  const late = book([first, { ...placed, corrected: 9 }], 2);
  assert.equal(late.threads[0].stage, 'open');
  assert.equal(late.corrected, 1);
  // A reload withdrew the answer and the server gave the same answer again
  // afterwards: the delivery that stands counts, once.
  const again = book(
    [{ ...first, rev: 3, corrected: 9 }, placed, { ...first, rev: 12 }],
    2,
  );
  assert.deepEqual(
    again.threads,
    book([{ ...first, rev: 12 }, placed], 2).threads,
  );
  assert.deepEqual(kinds(again), ['red-herring']);
  assert.equal(again.delivered, 2);
  assert.equal(again.corrected, 0);
});

void test('a revelation needs two earlier facts and a clue that tells them apart', () => {
  // The Librarian was told the Watchman is among 2 and 6, the Teacher the
  // Drifter among 2 and 4. A Watchman clue among 2 and 7 settles seat 2.
  const a = clue('n1:lib', 'watchman', [2, 6]);
  const b = clue('n1:teacher', 'drifter', [2, 4], {
    ability: 'teacher',
    recipient: s(3),
  });
  const c = clue('n2:lib', 'watchman', [2, 7], { night: 2 });
  assert.equal(revealing(c, [a, b])?.seat, s(2));
  const b2 = book([a, b, c], 2);
  assert.deepEqual(kinds(b2), ['revelation']);
  assert.equal(b2.threads[0].stage, 'offered');
  assert.deepEqual(b2.threads[0].sources, ['n1:lib', 'n1:teacher']);
  // With one earlier fact there is nothing to tell apart.
  assert.equal(revealing(c, [a]), null);
  assert.deepEqual(kinds(book([a, c], 2)), []);
  // A seat already settled is never revealed twice.
  const settledAlready = clue('n1:lib2', 'watchman', [2, 4], {
    recipient: s(6),
  });
  assert.equal(revealing(c, [a, b, settledAlready]), null);
  // The candidate relation the scorer reads agrees.
  const candidate = { seats: c.seats, role: c.role!, recipient: c.recipient };
  assert.equal(
    relate(candidate, [a, b], book([a, b], 2), { cycle: 2 }).how,
    'reveals',
  );
});

// The named replays: a second night of clues after the first night's
// Detective answer, with and without a seat to clear.
const lab = (name: string): LabCase =>
  LAB_FIXTURES.find((f) => f.name === name)!.build();

void test('two nights with and without a real distinguishing clue', () => {
  const mistaken = lab('detective-pair-mistaken');
  const clear = lab('detective-pair-clear');
  const rank = (c: LabCase) => rankFor(c.g, c.task, c.facts, LAB_SEED);
  // Seat 2 was wrongly answered for: placing its real role develops the
  // thread.
  const top = rank(mistaken).ranked[0];
  assert.equal(top.features.connection.reason, 'develops-thread');
  assert.equal(
    bookFor(mistaken.g, mistaken.facts).threads[0].kind,
    'red-herring',
  );
  // A No opens no Red Herring.
  assert.equal(
    bookFor(clear.g, clear.facts).threads.some((t) => t.kind === 'red-herring'),
    false,
  );
  // Deleting the Detective's answer removes the thread and its lift.
  const without = mistaken.facts.filter((f) => f.ability !== 'detective');
  assert.deepEqual(bookFor(mistaken.g, without).threads, []);
  assert.notEqual(
    rankFor(mistaken.g, LIBRARIAN, without, LAB_SEED).ranked[0].features
      .connection.reason,
    'develops-thread',
  );
  // Reordering the facts changes nothing.
  assert.deepEqual(
    bookFor(mistaken.g, [...mistaken.facts].reverse()),
    bookFor(mistaken.g, mistaken.facts),
  );
});

void test('each fact the server delivers records where it came from', async () => {
  const table = FakeTable.automatic();
  await table.act(
    { id: s(5), host: false },
    {
      action: 'nightChoice',
      task: 'detective:' + s(5),
      round: nightChoiceTask(table.game, s(5))!.round,
      target: s(2),
      target2: s(4),
    },
    10,
  );
  await table.alarm(60_001);
  const facts = table.director!.facts;
  assert.ok(facts.length >= 3);
  for (const f of facts) {
    const receipt = table.director!.receipts.find((r) => r.id === f.receipt);
    assert.ok(receipt, f.id);
    assert.equal(f.source, receipt.key);
    assert.equal(f.rev, receipt.revision);
    assert.equal(f.epoch, table.director!.epoch);
    assert.equal(f.corrected, undefined);
    assert.deepEqual(Object.keys(f.truth ?? {}).sort(), f.seats);
  }
  const detective = facts.find((f) => f.ability === 'detective')!;
  assert.equal(
    detective.choice,
    table.game.nightChoices?.['detective:' + s(5)]?.id,
  );
  assert.deepEqual(detective.mistaken, [
    { seat: s(2), role: 'watchman', via: 'designated' },
  ]);
  // The server's book holds the Red Herring the first night made.
  const b = bookFor(table.game, facts);
  assert.deepEqual(kinds(b), ['red-herring']);
});
