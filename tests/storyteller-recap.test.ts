import test from 'node:test';
import assert from 'node:assert/strict';
import { anonymiseSeat, FORMER_PLAYER } from '../lib/accounts/deletion.ts';
import { recapOf } from '../lib/game/lobby.ts';
import { noteText, storyLines } from '../lib/game/story-notes.ts';
import type { StoredFact } from '../lib/game/storyteller/facts.ts';
import {
  lanternsFixture,
  ORGANIZER,
  seatId,
} from '../lib/game/storyteller/fixture.ts';
import { NOTE_LIMIT, storyNotes } from '../lib/game/storyteller/recap.ts';
import { THREAD_SETTINGS } from '../lib/game/storyteller/threads.ts';
import type { Game, StoryNote } from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';
import { GOOD, play } from './director-play.ts';
import { FakeTable } from './director-table.ts';
import { pilot, playOut, start } from './pilot-table.ts';

const s = (n: number) => seatId(n);
let revision = 0;
/** A result the server delivered through an applied step. */
function fact(f: Partial<StoredFact> & { id: string }): StoredFact {
  const seats = [...(f.seats ?? [s(2), s(4)])].sort();
  return {
    night: 1,
    ability: 'hoflibrarian',
    recipient: s(1),
    sound: true,
    chosen: f.ability !== 'detective',
    rev: ++revision,
    receipt: `receipt-${f.id}`,
    truth: Object.fromEntries(seats.map((id) => [id, 'drifter'])),
    ...f,
    seats,
  };
}
// The Detective on seat 5 was told Yes about seats 2 and 4 because seat 2,
// the Watchman, is their designated Sinful Villager.
const wrongYes = (more: Partial<StoredFact> = {}) =>
  fact({
    id: 'n1:detective',
    ability: 'detective',
    recipient: s(5),
    answer: 'Yes',
    seats: [s(2), s(4)],
    mistaken: [{ seat: s(2), role: 'watchman', via: 'designated' }],
    truth: { [s(2)]: 'watchman', [s(4)]: 'drifter' },
    ...more,
  });
const RED_HERRING: StoryNote = {
  kind: 'red-herring',
  night: 1,
  seats: [s(2), s(4), s(5)],
  detective: s(5),
  asked: [s(2), s(4)],
  seat: s(2),
  role: 'watchman',
  via: 'designated',
};
const RED_HERRING_TEXT =
  'Night 1: Seat 5 was told Yes about Seat 2 and Seat 4. Neither is a Horror: Seat 2, the Watchman, is the Detective’s Sinful Villager and registers as a Horror to them.';
/** The example game at the end of its first night. */
const ended = (more: Partial<Game> = {}): Game => ({
  ...lanternsFixture(),
  night: 2,
  ...more,
});
const lastRecap = (g: Game, id: string, now: number, compact = false) =>
  view(g, { id, host: false }, 1, now, false, compact).recaps.at(-1)!;

void test('a finished game the server ran explains its Red Herring in its recap', async () => {
  const table = FakeTable.automatic();
  // While the game runs there is nothing to explain, to anybody.
  let now = await play(table, GOOD, { until: (t) => t.game.night >= 2 });
  assert.notEqual(table.game.phase, 'ended');
  assert.equal(table.game.storyNotes, undefined);
  assert.ok(
    !JSON.stringify(
      view(table.game, { id: s(5), host: false }, 1, now),
    ).includes('storyNotes'),
  );
  now = await play(table, GOOD, { from: now });
  const g = table.game;
  assert.equal(g.phase, 'ended');
  assert.deepEqual(g.storyNotes, [RED_HERRING]);
  const lines = storyLines(recapOf(g, now));
  assert.deepEqual(lines, [RED_HERRING_TEXT]);
  // The note is a fact of the game, never a guess at what anyone believed,
  // and it is not something the players were told along the way.
  for (const line of lines)
    assert.ok(!/believ|thought|suspect|felt/i.test(line));
  const told = JSON.stringify([g.messages, g.log, g.decisions]);
  assert.ok(!told.includes('registers as a Horror to them'));
});

void test('only the players of the game see its story notes', async () => {
  const table = FakeTable.automatic();
  const now = await play(table, GOOD);
  const g = table.game;
  for (const p of g.players) {
    assert.deepEqual(lastRecap(g, p.id, now).storyNotes, [RED_HERRING], p.id);
    // The compact table view keeps them: they are not deferred details.
    assert.deepEqual(lastRecap(g, p.id, now, true).storyNotes, [RED_HERRING]);
  }
  // Somebody with no seat, and a Storyteller's credential, which at a
  // table the server runs is nobody.
  assert.equal(lastRecap(g, 'stranger', now).storyNotes, undefined);
  const credential = view(g, { id: 'host', host: true }, 1, now).recaps.at(-1)!;
  assert.equal(credential.storyNotes, undefined);
  // Back in the lobby the earlier game's recap keeps them for its players,
  // and the next game starts with none.
  await table.act(
    { id: ORGANIZER, host: false },
    { action: 'returnLobby' },
    now + 1,
  );
  const lobby = table.game;
  assert.equal(lobby.phase, 'lobby');
  assert.equal(lobby.storyNotes, undefined);
  assert.deepEqual(lobby.recaps?.at(-1)?.storyNotes, [RED_HERRING]);
  assert.deepEqual(lastRecap(lobby, s(5), now + 2).storyNotes, [RED_HERRING]);
  assert.equal(lastRecap(lobby, 'stranger', now + 2).storyNotes, undefined);
});

void test('the game record in D1 keeps the story notes with the recap', async () => {
  const p = pilot({ secret: (round) => `notes0-${round}` });
  await playOut(p, await start(p, 1_000), { execute: 'monster' });
  const notes = p.table.game.storyNotes;
  assert.equal(notes?.length, 1);
  assert.equal(notes?.[0].kind, 'red-herring');
  const row = p.sqlite.prepare('SELECT recap FROM games').get() as {
    recap: string;
  };
  assert.deepEqual(JSON.parse(row.recap).storyNotes, notes);
});

void test('deleting an account removes every note that names its seat', () => {
  const other: StoryNote = {
    ...RED_HERRING,
    seats: [s(1), s(6), s(7)],
    detective: s(7),
    asked: [s(1), s(6)],
    seat: s(6),
  };
  const recap = {
    players: [2, 4, 5].map((n) => ({ id: s(n), name: `Seat ${n}` })),
    storyNotes: [RED_HERRING, other],
  };
  const out = anonymiseSeat(recap, s(4), 'Seat 4') as typeof recap;
  assert.deepEqual(out.storyNotes, [other]);
  assert.equal(out.players[1].name, FORMER_PLAYER);
});

void test('a note rests only on delivered results that still stand', () => {
  const g = ended();
  assert.deepEqual(storyNotes(g, [wrongYes()]), [RED_HERRING]);
  // A result with no receipt of an applied step, or one later withdrawn.
  const { receipt: _none, ...unapplied } = wrongYes();
  assert.deepEqual(storyNotes(g, [unapplied]), []);
  assert.deepEqual(storyNotes(g, [wrongYes({ corrected: 9 })]), []);
  // A seat the note names has left the table.
  const departed = ended({
    players: g.players.map((p) =>
      p.id === s(4) ? { ...p, departed: true } : p,
    ),
  });
  assert.deepEqual(storyNotes(departed, [wrongYes()]), []);
  // The cursed Sinful seat reads as a curse.
  const curse = storyNotes(g, [
    wrongYes({ mistaken: [{ seat: s(2), role: 'watchman', via: 'curse' }] }),
  ]);
  assert.equal(curse[0].kind === 'red-herring' && curse[0].via, 'curse');
  assert.match(
    noteText(curse[0], (id) => id) ?? '',
    /carries the Sinful curse and registers as a Horror\.$/,
  );
});

void test('contradictions and revelations read as fixed sentences', () => {
  // On night 2 the Librarian on seat 1 was told, and shared, that the
  // Watchman is among seats 2 and 4; the Teacher on seat 3, impaired, was
  // told it is among seats 6 and 7.
  const truth = {
    [s(2)]: 'watchman',
    [s(4)]: 'drifter',
    [s(6)]: 'drifter',
    [s(7)]: 'drifter',
  };
  const shared = fact({
    id: 'n2:lib-shared',
    night: 2,
    role: 'watchman',
    shared: true,
    truth,
  });
  const impaired = fact({
    id: 'n2:teacher',
    night: 2,
    ability: 'teacher',
    recipient: s(3),
    role: 'watchman',
    seats: [s(6), s(7)],
    sound: false,
    truth,
  });
  const [contradiction] = storyNotes(ended({ night: 3 }), [shared, impaired]);
  assert.equal(contradiction?.kind, 'contradiction');
  const name = (id: string) => `Seat ${id.slice(1)}`;
  assert.equal(
    noteText(contradiction, name),
    'Night 2: Seat 3’s result and Seat 1’s cannot both be true. Seat 1’s matches the deal: Seat 2 was the Watchman.',
  );
  // One player's two results read as theirs.
  assert.equal(
    noteText(
      {
        ...contradiction,
        wrong: { recipient: s(3), night: 2 },
        right: { recipient: s(3), night: 2 },
      } as StoryNote,
      name,
    ),
    'Night 2: Seat 3’s two results cannot both be true. Only one matches the deal: Seat 2 was the Watchman.',
  );
  // The Librarian placed the Watchman among 2 and 6, the Teacher the
  // Drifter among 2 and 4; a second Watchman clue among 2 and 7 settles
  // seat 2.
  const a = fact({ id: 'n1:lib', role: 'watchman', seats: [s(2), s(6)] });
  const b = fact({
    id: 'n1:teacher-drifter',
    ability: 'teacher',
    recipient: s(3),
    role: 'drifter',
  });
  const c = fact({
    id: 'n2:lib',
    night: 2,
    role: 'watchman',
    seats: [s(2), s(7)],
  });
  const [revelation] = storyNotes(ended({ night: 3 }), [a, b, c]);
  assert.equal(revelation.kind, 'revelation');
  assert.equal(
    noteText(revelation, name),
    'Night 2: Seat 1’s clue, read with Seat 1’s and Seat 3’s earlier clues, places the Watchman on Seat 2.',
  );
});

void test('a recap shows only the notes whose seats it shows, at most six', () => {
  const recap = {
    players: [2, 5].map((n) => ({ id: s(n), name: `Seat ${n}` })),
    storyNotes: [RED_HERRING],
  };
  // Seat 4 is not in this recap: the note is left out, not shown in part.
  assert.deepEqual(storyLines(recap), []);
  assert.deepEqual(storyLines({ players: recap.players }), []);
  // Nine nights, each with a Detective's Yes explained by another seat,
  // and room for every thread: the six earliest are kept.
  const pairs = [
    [1, 2],
    [3, 4],
    [5, 6],
    [7, 8],
    [1, 3],
    [2, 4],
    [5, 7],
    [6, 8],
    [1, 4],
  ];
  const many = pairs.map(([x, y], i) =>
    wrongYes({
      id: `n${i + 1}:detective`,
      night: i + 1,
      recipient: s(((i + 4) % 8) + 1),
      seats: [s(x), s(y)],
      mistaken: [{ seat: s(x), role: 'watchman', via: 'designated' }],
      truth: { [s(x)]: 'watchman', [s(y)]: 'drifter' },
    }),
  );
  const roomy = { ...THREAD_SETTINGS, standard: 20 };
  const notes = storyNotes(ended({ night: 10 }), many, roomy);
  assert.equal(notes.length, NOTE_LIMIT);
  assert.deepEqual(
    notes.map((n) => n.night),
    [1, 2, 3, 4, 5, 6],
  );
});
