// A table that goes back to the lobby, or back to an earlier decision,
// carries nothing over from the game it left.
import test from 'node:test';
import assert from 'node:assert/strict';
import { canApplyLatest } from '../lib/game/concurrency.ts';
import { execute } from '../lib/game/engine.ts';
import { UNSAVED } from '../lib/game/engine/lifecycle.ts';
import { newGame, newPlayer, type Game } from '../lib/game/types.ts';

const host = { id: 'host', host: true };
function table() {
  const g = newGame('RESET', 'Storyteller');
  g.sandbox = true;
  g.players = ['mortician', 'teacher', 'judge', 'basilisk', 'monster'].map(
    (r, i) => ({ ...newPlayer(`Player ${i + 1}`, i + 1), role: r, shown: r }),
  );
  return g;
}
/** The table as a snapshot holds it. */
const saved = (g: Game) =>
  Object.fromEntries(Object.entries(g).filter(([key]) => !UNSAVED.has(key)));

void test('a second game starts with no limited uses or copied ability left from the first', () => {
  const g = table();
  execute(g, host, { action: 'start' }, 1000);
  const [spent, copier, donor] = g.players;
  spent.uses = 2;
  copier.copy = { role: 'teacher', from: donor.id };
  // A field no reset names yet is cleared too.
  (spent as unknown as Record<string, unknown>).later = 'kept by mistake';
  spent.avatar = 'wizard:ember';
  spent.dummy = true;
  execute(g, host, { action: 'end', winner: 'good' }, 2000);
  execute(g, host, { action: 'returnLobby' }, 3000);
  for (const p of g.players) {
    assert.equal(p.uses, undefined);
    assert.equal(p.copy, undefined);
    assert.equal('later' in p, false);
  }
  const back = g.players.find((p) => p.id === spent.id)!;
  assert.deepEqual(
    [back.name, back.seat, back.avatar, back.dummy],
    ['Player 1', 1, 'wizard:ember', true],
  );
  // A table restored from an older saved copy can still hold them in the
  // lobby: dealing clears them as well.
  g.players[0].uses = 1;
  g.players[1].copy = { role: 'teacher', from: g.players[2].id };
  for (const [i, r] of [
    'mortician',
    'teacher',
    'judge',
    'basilisk',
    'monster',
  ].entries())
    g.players[i].role = g.players[i].shown = r;
  execute(g, host, { action: 'start' }, 4000);
  assert.equal(g.players[0].uses, undefined);
  assert.equal(g.players[1].copy, undefined);
});

void test('undoing the start of a ranked game leaves the lobby exactly as it was', () => {
  const g = table();
  g.sandbox = false;
  g.ranked = true;
  const before = structuredClone(saved(g));
  execute(g, host, { action: 'start' }, 1000);
  // What the table object adds once the deal is accepted.
  g.progression = { players: {} } as unknown as Game['progression'];
  assert.ok(g.gameStartedAt);
  assert.ok(g.deferredNightTasks);
  execute(g, host, { action: 'undo' }, 2000);
  assert.equal(g.phase, 'lobby');
  assert.deepEqual(Object.keys(saved(g)).sort(), Object.keys(before).sort());
  assert.deepEqual(saved(g), before);
  for (const key of ['progression', 'gameStartedAt', 'deferredNightTasks'])
    assert.equal(key in g, false, key);
  assert.equal(g.ranked, true);
});

void test('a rewind keeps what players wrote and what earlier games left', () => {
  const g = table();
  execute(g, host, { action: 'start' }, 1000);
  g.notebooks = {
    [g.players[0].id]: { text: 'mine' },
  } as unknown as Game['notebooks'];
  const recaps = (g.recaps = [
    { id: 'earlier' } as NonNullable<Game['recaps']>[number],
  ]);
  const messages = g.messages.length;
  execute(g, host, { action: 'undo' }, 2000);
  assert.ok(g.notebooks?.[g.players[0].id]);
  assert.deepEqual(g.recaps, recaps);
  assert.ok(g.messages.length >= messages);
});

void test('setup and lifecycle commands always need the current revision', () => {
  const phaseToken = '0:0:lobby';
  for (const action of [
    'configure',
    'start',
    'setScript',
    'setRoleDistribution',
    'randomAssign',
    'shuffleRoles',
    'end',
    'overridePhase',
  ])
    assert.equal(canApplyLatest(host, { action, phaseToken }), false, action);
  // Controls that run the current phase, or name what they act on, still
  // apply to the table as it is; a role set names every role it holds.
  for (const action of ['advance', 'dawn', 'pause', 'addDummy', 'setRoleSet'])
    assert.equal(canApplyLatest(host, { action, phaseToken }), true, action);
  assert.equal(canApplyLatest(host, { action: 'choosePreset' }), true);
});
