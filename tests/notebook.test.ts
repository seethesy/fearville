// A player's notes: the Maybe and Confirmed wording, the role list behind a
// guess, and the server's check of a saved notebook.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, newPlayer, scriptRoles } from '../lib/game/types.ts';
import { execute } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import {
  confidenceLabel,
  guessableRoles,
  notebookProblem,
  PLAYER_NOTE_LIMIT,
} from '../lib/game/notebook.ts';

const host = { id: 'host', host: true };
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
  assert.equal(notebookProblem(old), null);
  assert.equal(
    notebookProblem({
      ...old,
      players: { a: { role: 'judge', confidence: 'confirmed', note: 'Quiet' } },
    }),
    null,
  );
  assert.equal(
    notebookProblem({
      ...old,
      players: {
        a: {
          role: '',
          confidence: '',
          note: 'x'.repeat(PLAYER_NOTE_LIMIT + 1),
        },
      },
    }),
    'Invalid player notes.',
  );
  assert.equal(
    notebookProblem({
      ...old,
      players: { a: { role: 'judge', confidence: 'sure' } },
    }),
    'Invalid player notes.',
  );
  assert.equal(
    notebookProblem({ ...old, text: 'x'.repeat(12001) }),
    'Notes are too long.',
  );
  assert.equal(notebookProblem({ text: '' }), 'Invalid notebook.');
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
