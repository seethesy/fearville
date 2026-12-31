// The players' say in whether the AI Storyteller reads public claims, apart
// from any storage: who can agree to what and when, and what ends it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execute } from '../lib/game/engine.ts';
import {
  askListening,
  beginListening,
  closeListening,
  enforceListening,
  listens,
  resetOnline,
  INFLUENCE_TERMS,
  LISTENING_TERMS,
  settleOnline,
  type Standing,
} from '../lib/game/online.ts';
import { returnToLobby } from '../lib/game/lobby.ts';
import { seatId, standardLobby } from '../lib/game/storyteller/fixture.ts';
import { startAutomatic } from '../lib/game/storyteller/start.ts';
import { tableNotice } from '../lib/game/storyteller/table.ts';
import {
  newOnline,
  newPlayer,
  type Actor,
  type Command,
  type Game,
} from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';

const SEATS = [1, 2, 3, 4, 5, 6, 7, 8];
const seat = (n: number): Actor => ({ id: seatId(n), host: false });
function lobby() {
  const g = standardLobby(SEATS.length);
  g.online = newOnline();
  return g;
}
const act = (g: Game, n: number, c: Command) => execute(g, seat(n), c, 10);
const offer = (g: Game, enabled = true) =>
  act(g, 1, { action: 'automaticListening', enabled });
const answer = (g: Game, n: number, agree = true, terms?: string) =>
  act(g, n, {
    action: 'agreeListening',
    agree,
    transcript: g.online!.transcript,
    terms,
  });
const everyone = (over: Partial<Standing> = {}): Standing => ({
  open: true,
  eligible: SEATS.map(seatId),
  blocked: false,
  ...over,
});
function started(standing = everyone(), who = SEATS) {
  const g = lobby();
  offer(g);
  for (const n of who) answer(g, n);
  beginListening(g, standing);
  startAutomatic(g, seat(1), 'match-secret', 20);
  settleOnline(g, 20);
  return g;
}
const mine = (g: Game, n: number) => view(g, seat(n), 1, 30).online?.listening;

void test('it is on for a game only when every player agreed before it began', () => {
  const g = started();
  assert.ok(listens(g));
  assert.deepEqual(g.online!.listening!.seats, SEATS.map(seatId));
  for (const n of SEATS)
    assert.deepEqual(mine(g, n), { state: 'on', agreed: true });

  const missing = started(everyone(), SEATS.slice(0, 7));
  assert.ok(!listens(missing));
  assert.ok(missing.online!.listening!.closed);
  // Nobody is told who was missing, the one who did not agree included.
  for (const n of SEATS)
    assert.deepEqual(mine(missing, n), { state: 'off', agreed: false });
});

void test('agreement of the seats is worth nothing where the table’s records do not bear it out', () => {
  for (const [why, standing] of Object.entries({
    'the switch is off': everyone({ open: false }),
    'one player blocked another': everyone({ blocked: true }),
    'one seat has no account in the test': everyone({
      eligible: SEATS.slice(1).map(seatId),
    }),
  }))
    assert.ok(!listens(started(standing)), why);
});

void test('one player taking it back ends it for the whole game, for good', () => {
  const g = started();
  const before = structuredClone(g);
  answer(g, 5, false);
  assert.ok(!listens(g));
  // The game itself did not move: the same roles, night and choices.
  assert.deepEqual({ ...g, online: null }, { ...before, online: null });
  for (const n of SEATS)
    assert.deepEqual(mine(g, n), { state: 'off', agreed: false });
  // Nothing brings it back in this game.
  assert.throws(() => answer(g, 5), /agreed in the lobby/);
  assert.throws(() => offer(g), /agreed in the lobby/);
  beginListening(g, everyone());
  assert.ok(!listens(g));
});

void test('a seat that leaves or appears during the game ends it', () => {
  const left = started();
  left.players[3].departed = true;
  settleOnline(left, 30);
  assert.ok(!listens(left));

  const joined = started();
  joined.players.push({ ...newPlayer('Late', 9), id: seatId(9) });
  settleOnline(joined, 30);
  assert.ok(!listens(joined));
});

void test('the records of the table are asked again during the game', () => {
  const g = started();
  assert.ok(!enforceListening(g, everyone()));
  assert.ok(listens(g));
  assert.ok(enforceListening(g, everyone({ blocked: true })));
  assert.ok(!listens(g));
  // It ends once: there is nothing left to end.
  assert.ok(!enforceListening(g, everyone({ blocked: true })));
});

void test('in the lobby an answer is the player’s own, counts once and can be changed', () => {
  const g = lobby();
  assert.throws(() => answer(g, 2), /has not asked/);
  assert.equal(mine(g, 2), undefined);
  assert.throws(
    () => act(g, 2, { action: 'automaticListening', enabled: true }),
    /organizer/,
  );
  offer(g);
  offer(g);
  answer(g, 2);
  answer(g, 2);
  answer(g, 3);
  assert.deepEqual(mine(g, 2), {
    state: 'asking',
    agreed: true,
    count: 2,
    players: 8,
  });
  assert.deepEqual(mine(g, 4), {
    state: 'asking',
    agreed: false,
    count: 2,
    players: 8,
  });
  answer(g, 3, false);
  assert.equal(mine(g, 4)!.count, 1);
  // A player who leaves the lobby takes their answer with them.
  g.players = g.players.filter((p) => p.id !== seatId(2));
  settleOnline(g, 10);
  assert.deepEqual(g.online!.listening!.agreed, []);
  // Taking the offer away drops every answer.
  answer(g, 3);
  offer(g, false);
  offer(g);
  assert.deepEqual(g.online!.listening!.agreed, []);
});

void test('an answer meant for an earlier game counts for no other', () => {
  const g = lobby();
  offer(g);
  assert.throws(
    () =>
      act(g, 2, {
        action: 'agreeListening',
        agree: true,
        transcript: 'earlier',
      }),
    /earlier game/,
  );
  // Taking it back is honored however late it arrives.
  answer(g, 2);
  act(g, 2, { action: 'agreeListening', agree: false, transcript: 'earlier' });
  assert.deepEqual(g.online!.listening!.agreed, []);
});

void test('the next game asks everyone again', () => {
  const g = started();
  g.phase = 'ended';
  g.winner = 'good';
  delete g.director;
  assert.equal(mine(g, 2), undefined);
  returnToLobby(g, 40);
  assert.deepEqual(g.online!.listening, askListening());
  assert.equal(tableNotice(g)?.asksToRead, true);
});

void test('a restored copy of the table never brings an answer back', () => {
  const g = started();
  resetOnline(g);
  assert.ok(!listens(g));
  const waiting = lobby();
  offer(waiting);
  answer(waiting, 2);
  assert.ok(closeListening(waiting));
  assert.deepEqual(waiting.online!.listening, askListening());
});

void test('an agreement keeps the name of the notice it was given under', () => {
  assert.equal(started().online!.listening!.terms, LISTENING_TERMS);
  // Asked before a release that says something else, or that names nothing.
  for (const terms of ['reads-0', undefined]) {
    const g = lobby();
    offer(g);
    if (terms) g.online!.listening!.terms = terms;
    else delete g.online!.listening!.terms;
    offer(g);
    for (const n of SEATS) answer(g, n, true, terms);
    beginListening(g, everyone());
    g.director = { policy: 'p', round: 'r' };
    assert.ok(listens(g));
    assert.equal(g.online!.listening!.terms, terms);
  }
});

void test('a yes counts for the notice it was given under and no other', () => {
  const offered = (terms?: unknown) => {
    const g = lobby();
    act(g, 1, { action: 'automaticListening', enabled: true, terms });
    return g;
  };
  const yes = (g: Game, terms?: string) => answer(g, 2, true, terms);
  // The table names one of the two; anything else is the one that promises
  // no effect, and so is an answer that names none.
  for (const terms of [undefined, LISTENING_TERMS, 'reads-9', 7]) {
    const g = offered(terms);
    assert.equal(g.online!.listening!.terms, LISTENING_TERMS);
    assert.equal(mine(g, 2)!.terms, undefined);
    assert.throws(() => yes(g, INFLUENCE_TERMS), /has changed/);
    yes(g);
    assert.equal(mine(g, 2)!.agreed, true);
  }
  const g = offered(INFLUENCE_TERMS);
  assert.equal(mine(g, 2)!.terms, INFLUENCE_TERMS);
  for (const terms of [undefined, LISTENING_TERMS])
    assert.throws(() => yes(g, terms), /has changed/);
  assert.equal(mine(g, 2)!.agreed, false);
  for (const n of SEATS) answer(g, n, true, INFLUENCE_TERMS);
  // Taking it back names nothing and always works.
  answer(g, 2, false);
  yes(g, INFLUENCE_TERMS);
  beginListening(g, everyone());
  g.director = { policy: 'p', round: 'r' };
  g.phase = 'discussion';
  assert.equal(mine(g, 2)!.terms, INFLUENCE_TERMS);
  // In a rated game nothing that is said can weigh, and no line says it may.
  g.ranked = true;
  assert.deepEqual(mine(g, 2), { state: 'on', agreed: true });
  g.ranked = false;
  // Stopped and over, the next lobby asks everybody anew under the same one.
  answer(g, 2, false);
  assert.deepEqual(mine(g, 2), { state: 'off', agreed: false });
  g.phase = 'ended';
  returnToLobby(g, 10);
  assert.deepEqual(g.online!.listening, askListening(INFLUENCE_TERMS));
});

void test('no Storyteller, observer or table people run has any part in it', () => {
  const g = lobby();
  offer(g);
  assert.equal(
    view(g, { id: 'observer', host: false, observer: true }, 1, 10).online
      ?.listening,
    undefined,
  );
  assert.throws(() =>
    execute(
      g,
      { id: 'host', host: true },
      { action: 'agreeListening', agree: true },
      10,
    ),
  );
  delete g.automatic;
  assert.throws(() => offer(g));
});

void test('without Online Play there is nothing to offer', () => {
  const g = standardLobby(8);
  assert.throws(() => offer(g), /Online Play/);
});
