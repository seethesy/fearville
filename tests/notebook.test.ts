// A player's notes: the Maybe and Confirmed wording, the role list behind a
// guess, and the server's check of a saved notebook.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, newPlayer, scriptRoles } from '../lib/game/types.ts';
import { execute } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import type { Notebook } from '../lib/game/types.ts';
import {
  confidenceLabel,
  guessableRoles,
  markName,
  marksOf,
  editFits,
  NOTEBOOK_LIMIT,
  NOTES_TEXT_LIMIT,
  notebookProblem,
  notebookSize,
  PLAYER_NOTE_LIMIT,
  shortNights,
  toggleMark,
} from '../lib/game/notebook.ts';

const host = { id: 'host', host: true };
// Players a, b and c at the table; two nights played.
const scope = { players: ['a', 'b', 'c'], nights: 2 };
const actor = (id: string) => ({ id, host: false });

function started() {
  const g = newGame('NOTES1', 'Storyteller');
  g.sandbox = true;
  g.players = ['mortician', 'teacher', 'judge', 'basilisk', 'monster'].map(
    (r, i) => ({ ...newPlayer(`Player ${i + 1}`, i + 1), role: r, shown: r }),
  );
  execute(g, host, { action: 'start' }, 1000);
  return g;
}

void test('a guess reads Maybe or Confirmed while the stored values stay the same', () => {
  assert.equal(confidenceLabel('suspected'), 'Maybe');
  assert.equal(confidenceLabel('confirmed'), 'Confirmed');
  assert.equal(confidenceLabel(''), '');
});

void test('a notebook saved before player notes still passes, and a note about a player is checked', () => {
  const old = {
    text: 'Claims',
    roles: { monster: 2 },
    players: { a: { role: 'judge', confidence: 'suspected' } },
  };
  assert.equal(notebookProblem(old, scope), null);
  assert.equal(
    notebookProblem(
      {
        ...old,
        players: {
          a: { role: 'judge', confidence: 'confirmed', note: 'Quiet' },
        },
      },
      scope,
    ),
    null,
  );
  assert.equal(
    notebookProblem(
      {
        ...old,
        players: {
          a: {
            role: '',
            confidence: '',
            note: 'x'.repeat(PLAYER_NOTE_LIMIT + 1),
          },
        },
      },
      scope,
    ),
    'Invalid player notes.',
  );
  assert.equal(
    notebookProblem(
      { ...old, players: { a: { role: 'judge', confidence: 'sure' } } },
      scope,
    ),
    'Invalid player notes.',
  );
  assert.equal(
    notebookProblem({ ...old, text: 'x'.repeat(12001) }, scope),
    'Notes are too long.',
  );
  assert.equal(notebookProblem({ text: '' }, scope), 'Invalid notebook.');
});

void test('the role list leaves out ruled out roles, counts them and keeps the current guess', () => {
  const all = scriptRoles('horrors');
  const [a, b, c] = all;
  const notes = { roles: { [a.id]: 0, [b.id]: 0, [c.id]: 2 } };
  const none = guessableRoles('horrors', notes, '');
  assert.equal(none.hidden, 2);
  assert.equal(none.listed.length, all.length - 2);
  assert.ok(!none.listed.some((r) => r.id === a.id || r.id === b.id));
  assert.ok(none.listed.some((r) => r.id === c.id));
  const kept = guessableRoles('horrors', notes, a.id);
  assert.equal(kept.hidden, 1);
  assert.ok(kept.listed.some((r) => r.id === a.id));
});

void test('a note about a player saves to the server and only its owner sees it during play', () => {
  const g = started();
  const [me, other] = g.players.map((p) => p.id);
  const notebook = {
    text: '',
    roles: {},
    players: {
      [other]: {
        role: 'judge',
        confidence: 'suspected',
        note: 'Claimed Judge',
      },
    },
  };
  execute(
    g,
    actor(me),
    { action: 'saveNotebook', started: 1000, notebook },
    2000,
  );
  assert.deepEqual(view(g, actor(me), 1, 3000).notebook, notebook);
  for (const who of [host, actor(other)])
    assert.ok(!JSON.stringify(view(g, who, 1, 3000)).includes('Claimed Judge'));
});

void test('marks name nights from 1 to the last night played and players at the table', () => {
  const book = (marks: unknown, id = 'b') => ({
    text: '',
    roles: {},
    players: { [id]: { role: '', confidence: '', marks } },
  });
  assert.equal(
    notebookProblem(book({ cursed: [1, 2], feared: [2] }), scope),
    null,
  );
  assert.equal(
    notebookProblem(book({ cursed: [3] }), scope),
    'That night has not happened yet.',
  );
  assert.equal(
    notebookProblem(book({ feared: [0] }), scope),
    'That night has not happened yet.',
  );
  assert.equal(
    notebookProblem(book({ cursed: [1, 1] }), scope),
    'That night has not happened yet.',
  );
  assert.equal(
    notebookProblem(book({ cursed: [1] }, 'stranger'), scope),
    'That player is not at this table.',
  );
  assert.equal(
    notebookProblem(book({ hexed: [1] }), scope),
    'Invalid player notes.',
  );
});

void test('a night toggles on and off one mark and leaves the others', () => {
  let marks = toggleMark(undefined, 'cursed', 2);
  marks = toggleMark(marks, 'cursed', 1);
  marks = toggleMark(marks, 'feared', 2);
  assert.deepEqual(marks, { cursed: [1, 2], feared: [2] });
  marks = toggleMark(marks, 'cursed', 2);
  assert.deepEqual(marks, { cursed: [1], feared: [2] });
  assert.deepEqual(
    marksOf(marks).map((m) => [m.label, shortNights(m.nights)]),
    [
      ['Cursed', 'N1'],
      ['Feared', 'N2'],
    ],
  );
  marks = toggleMark(toggleMark(marks, 'cursed', 1), 'feared', 2);
  assert.equal(marks, undefined);
  assert.equal(markName('Cursed', [1]), 'Cursed on night 1');
  assert.equal(markName('Feared', [1, 2, 3]), 'Feared on nights 1, 2 and 3');
});

void test('marks save with the notebook, reload for the owner and stay out of every other view', () => {
  const g = started();
  const [me, other, third] = g.players.map((p) => p.id);
  g.night = 2;
  const notebook = {
    text: '',
    roles: {},
    players: {
      [other]: {
        role: '',
        confidence: '',
        marks: { cursed: [1, 2], feared: [2] },
      },
    },
  };
  execute(
    g,
    actor(me),
    { action: 'saveNotebook', started: 1000, notebook },
    2000,
  );
  assert.deepEqual(view(g, actor(me), 1, 3000).notebook?.players[other].marks, {
    cursed: [1, 2],
    feared: [2],
  });
  for (const who of [host, actor(other), actor(third)]) {
    const seen = view(g, who, 1, 3000);
    assert.equal(seen.notebook?.players?.[other]?.marks, undefined);
  }
  assert.throws(
    () =>
      execute(
        g,
        actor(me),
        {
          action: 'saveNotebook',
          started: 1000,
          notebook: {
            ...notebook,
            players: {
              [other]: { role: '', confidence: '', marks: { cursed: [3] } },
            },
          },
        },
        4000,
      ),
    /That night has not happened yet\./,
  );
});

void test('notes that name a later night still save after the Storyteller rewinds', () => {
  const g = started();
  const [me, other] = g.players.map((p) => p.id);
  g.night = 3;
  const marked = (nights: number[]) => ({
    text: '',
    roles: {},
    players: {
      [other]: { role: '', confidence: '', marks: { cursed: nights } },
    },
  });
  execute(
    g,
    actor(me),
    { action: 'saveNotebook', started: 1000, notebook: marked([3]) },
    2000,
  );
  // A rewind goes back to an earlier night and leaves notebooks as they are.
  g.night = 2;
  execute(
    g,
    actor(me),
    {
      action: 'saveNotebook',
      started: 1000,
      notebook: { ...marked([3]), text: 'Still saving' },
    },
    3000,
  );
  assert.equal(view(g, actor(me), 1, 4000).notebook?.text, 'Still saving');
  // The mark can be taken off, and a night beyond it is still refused.
  execute(
    g,
    actor(me),
    { action: 'saveNotebook', started: 1000, notebook: marked([]) },
    5000,
  );
  assert.throws(
    () =>
      execute(
        g,
        actor(me),
        { action: 'saveNotebook', started: 1000, notebook: marked([4]) },
        6000,
      ),
    /That night has not happened yet\./,
  );
});

void test('text and player notes share one limit, and a full notebook can still shrink', () => {
  // Full notes text plus twelve full player notes, and one more note sized
  // to bring the notebook to its limit exactly.
  const note = (length: number) => ({
    role: '',
    confidence: '',
    note: 'x'.repeat(length),
  });
  const book = (last: number): Notebook => ({
    text: 'x'.repeat(NOTES_TEXT_LIMIT),
    roles: {},
    players: {
      ...Object.fromEntries(
        Array.from({ length: 12 }, (_, i) => [
          `p${i}`,
          note(PLAYER_NOTE_LIMIT),
        ]),
      ),
      last: note(last),
    },
  });
  const room = NOTEBOOK_LIMIT - notebookSize(book(0));
  const full = book(room);
  assert.equal(notebookSize(full), NOTEBOOK_LIMIT);
  assert.equal(notebookProblem(full, scope), null);
  assert.equal(editFits(book(0), full), true);
  // One more character is refused, here and by the server.
  const over = book(room + 1);
  assert.equal(editFits(full, over), false);
  assert.equal(notebookProblem(over, scope), 'Notes are too long.');
  // An edit that shrinks an over-full notebook is kept.
  assert.equal(editFits(over, full), true);
});
