import test from 'node:test';
import assert from 'node:assert/strict';
import { execute, tasks } from '../lib/game/engine.ts';
import { presetsFor } from '../lib/game/hof/presets.ts';
import { newGame, newPlayer, role, type Game } from '../lib/game/types.ts';
import {
  clueOptions,
  librarianRefusal,
  previewClue,
  propositionText,
  type ClueCandidate,
} from '../lib/game/storyteller/clues.ts';
import {
  lanternsFixture,
  resolveUntil,
  seatId,
} from '../lib/game/storyteller/fixture.ts';
import { fillRequiredPicks, seeded } from './setup-picks.ts';

const host = { id: 'host', host: true };
const LIBRARIAN = 'hoflibrarian:' + seatId(1);
const AFTER_WINDOW = 100_000;

// The example on its first night with the Librarian's task next.
function atLibrarian() {
  const g = lanternsFixture();
  resolveUntil(g, LIBRARIAN, AFTER_WINDOW);
  return g;
}
// Gives the clue as the Storyteller does, with no override.
function give(g: Game, c: ClueCandidate, fields = c.fields) {
  return execute(
    g,
    host,
    { action: 'night', task: c.task, night: g.night, ...fields },
    AFTER_WINDOW,
  );
}
const lastTo = (g: Game, id: string) =>
  g.messages.findLast((m) => m.to === id)?.text;

void test('every Librarian candidate in the eight-seat example is given by the ordinary rules, as previewed', () => {
  const g = atLibrarian();
  const { candidates, refused } = clueOptions(g, LIBRARIAN);
  assert.equal(refused, undefined);
  // Seven other seats: 21 pairs, and each of the four other Villagers
  // (Watchman, Teacher, Detective, Carpenter) sits in six of them.
  assert.equal(candidates.length, 24);
  assert.equal(new Set(candidates.map((c) => c.id)).size, 24);
  for (const c of candidates) {
    assert.equal(role(c.proposition.role)?.team, 'townsfolk');
    assert.notEqual(c.proposition.role, 'hoflibrarian');
    assert.ok(!c.proposition.seats.includes(seatId(1)));
    const preview = previewClue(g, c, AFTER_WINDOW);
    const copy = structuredClone(g);
    give(copy, c);
    const sent = copy.messages.slice(g.messages.length);
    assert.deepEqual(
      sent.map((m) => m.to),
      [preview.recipient],
    );
    assert.equal(preview.recipient, seatId(1));
    assert.equal(sent[0].text, preview.text);
    assert.equal(preview.text, propositionText(g, c));
    assert.deepEqual(preview.proposition, c.proposition);
    assert.ok(copy.done.includes(LIBRARIAN));
  }
  // The worked example's clue is among them.
  assert.ok(
    candidates.some(
      (c) =>
        c.proposition.role === 'watchman' &&
        c.proposition.seats.join() === [seatId(2), seatId(6)].join(),
    ),
  );
});

void test('same-seat pairs, wrong role types and roles nobody in the pair holds are refused', () => {
  const g = atLibrarian();
  const librarian = g.players[0];
  const base = clueOptions(g, LIBRARIAN).candidates[0];
  const cases: [string, Record<string, string>, RegExp][] = [
    [
      'same-seat',
      { target: seatId(2), target2: seatId(2), reveal: 'watchman' },
      /two different players/,
    ],
    [
      'wrong-role-type',
      { target: seatId(7), target2: seatId(8), reveal: 'monster' },
      /Villager character/,
    ],
    [
      'wrong-role-type',
      { target: seatId(3), target2: seatId(4), reveal: 'drifter' },
      /Villager character/,
    ],
    [
      'no-holder',
      { target: seatId(3), target2: seatId(4), reveal: 'watchman' },
      /Neither player has that character/,
    ],
    [
      'no-holder',
      { target: seatId(3), target2: seatId(4), reveal: 'doctor' },
      /Neither player has that character/,
    ],
  ];
  for (const [reason, fields, error] of cases) {
    assert.equal(
      librarianRefusal(
        g,
        librarian,
        fields.target,
        fields.target2,
        fields.reveal,
      ),
      reason,
    );
    assert.throws(() => give(structuredClone(g), base, fields), error);
    assert.throws(
      () => previewClue(g, { ...base, fields }, AFTER_WINDOW),
      error,
    );
  }
  assert.equal(
    librarianRefusal(g, librarian, seatId(1), seatId(2), 'watchman'),
    'own-seat',
  );
  assert.equal(
    librarianRefusal(g, librarian, 'nobody', seatId(2), 'watchman'),
    'unknown-seat',
  );
});

void test('an impaired Librarian and tasks without a truthful choice have no candidates', () => {
  const feared = atLibrarian();
  feared.players[0].feared = true;
  assert.deepEqual(
    [
      clueOptions(feared, LIBRARIAN).refused,
      clueOptions(feared, LIBRARIAN).candidates,
    ],
    ['impaired', []],
  );
  const drunk = atLibrarian();
  drunk.players[0].curse = 'drunk';
  assert.equal(clueOptions(drunk, LIBRARIAN).refused, 'impaired');
  const g = atLibrarian();
  assert.equal(
    clueOptions(g, 'carpenter:' + seatId(6)).refused,
    'unsupported-task',
  );
  assert.equal(
    clueOptions(g, 'detective:' + seatId(5)).refused,
    'unsupported-task',
  );
  assert.equal(clueOptions(g, 'demoninfo').refused, 'task-done');
  assert.equal(clueOptions(g, 'hoflibrarian:nobody').refused, 'no-task');
  const gone = atLibrarian();
  gone.players[0].departed = true;
  assert.equal(clueOptions(gone, LIBRARIAN).refused, 'no-task');
  const dead = atLibrarian();
  dead.players[0].alive = false;
  assert.equal(clueOptions(dead, LIBRARIAN).refused, 'no-task');
  const day = atLibrarian();
  day.phase = 'discussion';
  assert.equal(clueOptions(day, LIBRARIAN).refused, 'not-night');
  const other = atLibrarian();
  other.script = 'holyMoonStars';
  assert.equal(clueOptions(other, LIBRARIAN).refused, 'not-horrors');
});

void test('listing and previewing clues changes nothing and draws no random value', (t) => {
  const g = atLibrarian();
  const before = structuredClone(g);
  const uuids = t.mock.method(crypto, 'randomUUID');
  const randoms = t.mock.method(Math, 'random');
  const options = clueOptions(g, LIBRARIAN);
  assert.equal(uuids.mock.callCount() + randoms.mock.callCount(), 0);
  t.mock.restoreAll();
  for (const c of options.candidates) previewClue(g, c, AFTER_WINDOW);
  assert.deepEqual(g, before);

  // The same table with its players and messages listed in another order
  // and other names gives the same candidates.
  const shuffled = structuredClone(g);
  shuffled.players.reverse();
  shuffled.messages.reverse();
  shuffled.players.forEach((p, i) => (p.name = 'Renamed ' + i));
  const again = clueOptions(shuffled, LIBRARIAN);
  assert.deepEqual(
    again.candidates.map((c) => c.id),
    options.candidates.map((c) => c.id),
  );
  assert.equal(again.digest, options.digest);
  assert.deepEqual(
    again.candidates.map((c) => c.fields),
    options.candidates.map((c) => c.fields),
  );
  // A different deal has other options.
  const moved = structuredClone(g);
  [moved.players[1].role, moved.players[3].role] = [
    moved.players[3].role,
    moved.players[1].role,
  ];
  assert.notEqual(clueOptions(moved, LIBRARIAN).digest, options.digest);
});

void test('sampled candidates on larger Standard deals resolve without an override', () => {
  const pick = seeded('larger-deals');
  let checked = 0;
  for (const size of [9, 10])
    for (const preset of presetsFor('horrors', size)) {
      if (!preset.roles.includes('hoflibrarian')) continue;
      const g = newGame('LARGER', 'Host');
      g.players = preset.roles.map((id, i) => ({
        ...newPlayer('P' + (i + 1), i + 1),
        role: id,
        shown: id,
      }));
      fillRequiredPicks(g);
      execute(g, host, { action: 'start', override: true }, 1);
      const librarian = g.players.find((p) => p.role === 'hoflibrarian')!;
      // A curse placed by the deal can impair the Librarian; this path needs
      // a working one.
      delete librarian.curse;
      const key = 'hoflibrarian:' + librarian.id;
      for (;;) {
        const task = tasks(g).find((t) => !t.done)!;
        if (task.key === key) break;
        execute(g, host, { action: 'nightSkip', task: task.key }, AFTER_WINDOW);
      }
      const before = structuredClone(g);
      const { candidates } = clueOptions(g, key);
      const villagers = g.players.filter(
        (p) => role(p.role)?.team === 'townsfolk' && p.id !== librarian.id,
      ).length;
      assert.equal(candidates.length, villagers * (size - 2));
      for (let n = 0; n < 12; n++) {
        const c = candidates[Math.floor(pick() * candidates.length)];
        const preview = previewClue(g, c, AFTER_WINDOW);
        const copy = structuredClone(g);
        give(copy, c);
        assert.equal(lastTo(copy, librarian.id), preview.text);
        checked++;
      }
      assert.deepEqual(g, before);
    }
  assert.ok(checked >= 24);
});
