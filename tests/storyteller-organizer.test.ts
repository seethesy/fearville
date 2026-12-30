// A table the server runs: its maker is an ordinary player with a short
// list of organizer controls, nobody holds a Storyteller's tools and only a
// Horrors of Fearville lobby of five to ten seats can start a game.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execute } from '../lib/game/engine.ts';
import { returnToLobby } from '../lib/game/lobby.ts';
import { removeMember } from '../lib/game/membership.ts';
import {
  AUTOMATIC_HOST_NAME,
  automaticLobbyIssue,
  newAutomaticGame,
  ORGANIZER_ACTIONS,
  organizes,
  tableNotice,
} from '../lib/game/storyteller/table.ts';
import {
  ORGANIZER,
  ORGANIZER_ACCOUNT,
  organizedLanterns,
  seatId,
} from '../lib/game/storyteller/fixture.ts';
import {
  organizerCredential,
  seated,
  type SeatRow,
} from '../lib/game/table-object/seats.ts';
import {
  AUTOMATIC_MAX_SEATS,
  AUTOMATIC_MIN_SEATS,
  newGame,
  newOnline,
  newPlayer,
  tableFull,
  type Actor,
  type Game,
} from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';

const host: Actor = { id: 'host', host: true };
const seat = (id: string): Actor => ({ id, host: false });
const ACCOUNT = 'account-1';

/** A lobby the server runs, with `others` more players, seated in order. */
function lobby(others = 7) {
  const { game, player } = newAutomaticGame('123456', 'Organizer', ACCOUNT);
  for (let i = 0; i < others; i++)
    game.players.push(newPlayer('Player ' + (i + 2), 0));
  game.players.forEach((p, i) => (p.seat = i + 1));
  return { game, organizer: seat(player.id) };
}
/** Seats more players at `g` until `n` are at the table. */
function padTo(g: Game, n: number) {
  while (g.players.length < n)
    g.players.push(
      newPlayer('Extra ' + g.players.length, g.players.length + 1),
    );
}

void test('the maker of a table the server runs joins it as an ordinary player', () => {
  const { game, player } = newAutomaticGame('123456', 'Organizer', ACCOUNT);
  assert.equal(game.hostName, AUTOMATIC_HOST_NAME);
  assert.equal(game.script, 'horrors');
  assert.deepEqual(game.automatic, { organizer: player.id, account: ACCOUNT });
  assert.deepEqual(
    game.players.map((p) => [p.id, p.name, p.seat]),
    [[player.id, 'Organizer', 0]],
  );
  assert.equal(organizes(game, seat(player.id)), true);
  // Their view is a player's: no Storyteller's flag, tools or role set.
  const theirs = view(game, seat(player.id), 1, 10);
  assert.equal(theirs.host, false);
  assert.equal(theirs.roleSet, null);
  assert.equal(theirs.nightConfirmation, null);
  assert.deepEqual(theirs.storyteller, {
    ai: true,
    organizer: true,
    organizerName: 'Organizer',
    seats: AUTOMATIC_MAX_SEATS,
    minSeats: AUTOMATIC_MIN_SEATS,
    rite: false,
    casual: false,
    startIssue: 'At least 5 players are needed: 1 is here.',
  });
  // A table a person runs says nothing of the kind.
  assert.equal(view(newGame('654321', 'Host'), host, 1, 10).storyteller, null);
  assert.equal(tableNotice(newGame('654321', 'Host')), null);
  assert.deepEqual(tableNotice(game), {
    storyteller: 'ai',
    casual: false,
    seats: 10,
    minSeats: 5,
    online: false,
  });
  game.online = newOnline();
  assert.equal(tableNotice(game)?.online, true);
  // Casual is what it is called once the organizer turns Rated off.
  execute(game, seat(player.id), { action: 'setRanked', ranked: false }, 11);
  assert.equal(tableNotice(game)?.casual, true);
  assert.equal(view(game, seat(player.id), 1, 12).storyteller?.casual, true);
});

void test('nobody holds a Storyteller’s tools at a table the server runs', () => {
  const { game, organizer } = lobby();
  const other = seat(game.players[3].id);
  const tools: Record<string, unknown>[] = [
    { action: 'setScript', script: 'holyMoonStars' },
    { action: 'choosePreset', preset: 'horrors-8-lanterns' },
    { action: 'randomAssign' },
    { action: 'shuffleRoles' },
    { action: 'assignRole', player: game.players[1].id, role: 'monster' },
    { action: 'addDummy' },
    { action: 'moveSeat', player: game.players[1].id, seat: 3 },
    { action: 'configure' },
    { action: 'configureRite', config: { enabled: true } },
    { action: 'start' },
    { action: 'start', override: true },
    { action: 'edit', player: game.players[1].id },
    { action: 'end', winner: 'good' },
  ];
  const before = JSON.stringify(game);
  for (const c of tools) {
    // A Storyteller's credential opens nothing, whoever holds it.
    assert.throws(
      () => execute(structuredClone(game), host, c as never, 5),
      /runs itself/,
      String(c.action),
    );
    // The organizer and every other seat are players.
    for (const actor of [organizer, other])
      assert.throws(
        () => execute(structuredClone(game), actor, c as never, 5),
        /Only the Storyteller|runs itself|Only the table’s organizer/,
        String(c.action),
      );
  }
  assert.equal(JSON.stringify(game), before);
  // Nobody reads messages to a Storyteller who is not there.
  assert.throws(
    () => execute(game, other, { action: 'chat', text: 'Hello?' }, 5),
    /Nobody reads messages/,
  );
  for (const actor of [organizer, other]) {
    const controls = view(game, actor, 1, 10).controls.map((c) => c.action);
    assert.ok(!controls.includes('chat'));
    assert.ok(!controls.includes('start'));
  }
});

void test('only the organizer’s own seat holds the organizer’s rights, and they pass to nobody', () => {
  const { game, organizer } = lobby();
  const other = seat(game.players[3].id);
  for (const action of ORGANIZER_ACTIONS)
    assert.throws(
      () => execute(structuredClone(game), other, { action }, 5),
      /Only the table’s organizer/,
      action,
    );
  assert.equal(organizes(game, other), false);
  assert.equal(organizes(game, host), false);
  // An admin watching the organizer's seat is not the organizer.
  assert.equal(organizes(game, { ...organizer, observer: true }), false);
  // Nobody can name themselves or anyone else the organizer.
  for (const actor of [other, organizer])
    for (const c of [
      { action: 'claimSeat', seat: 1, organizer: other.id },
      { action: 'saveNotebook', automatic: { organizer: other.id } },
    ])
      try {
        execute(game, actor, c as never, 6);
      } catch {
        /* Refused commands change nothing either. */
      }
  assert.equal(game.automatic?.organizer, organizer.id);
  assert.equal(game.automatic?.account, ACCOUNT);

  // The organizer leaves the lobby: the rights are gone for good.
  const left = structuredClone(game);
  removeMember(left, organizer, organizer.id, 7);
  assert.equal(left.automatic?.organizer, '');
  assert.equal(left.automatic?.account, ACCOUNT);
  assert.equal(organizes(left, organizer), false);
  assert.match(automaticLobbyIssue(left), /organizer has left/);
  assert.ok(left.players.every((p) => !organizes(left, seat(p.id))));
  for (const p of left.players)
    assert.equal(view(left, seat(p.id), 1, 10).storyteller?.organizer, false);
  // Somebody joining under the old name gains nothing.
  left.players.push({ ...newPlayer('Organizer', 8) });
  assert.ok(left.players.every((p) => !organizes(left, seat(p.id))));

  // Leaving during a game does the same, and a later lobby keeps it so.
  const playing = organizedLanterns();
  removeMember(playing, seat(ORGANIZER), ORGANIZER, 8);
  assert.equal(playing.automatic?.organizer, '');
  assert.equal(organizes(playing, seat(ORGANIZER)), false);
  returnToLobby(playing, 9);
  assert.deepEqual(playing.automatic, {
    organizer: '',
    account: ORGANIZER_ACCOUNT,
  });
});

void test('a table the server runs keeps its organizer from one game to the next', () => {
  const g = organizedLanterns();
  g.phase = 'ended';
  g.winner = 'good';
  // Only the organizer takes the group back to the lobby.
  for (const actor of [seat(seatId(4)), host])
    assert.throws(
      () => execute(structuredClone(g), actor, { action: 'returnLobby' }, 9),
      /organizer|runs itself/,
    );
  assert.ok(
    !view(g, seat(seatId(4)), 1, 10).controls.some(
      (c) => c.action === 'returnLobby',
    ),
  );
  assert.ok(
    view(g, seat(ORGANIZER), 1, 10).controls.some(
      (c) => c.action === 'returnLobby',
    ),
  );
  execute(g, seat(ORGANIZER), { action: 'returnLobby' }, 10);
  assert.equal(g.phase, 'lobby');
  assert.deepEqual(g.automatic, {
    organizer: ORGANIZER,
    account: ORGANIZER_ACCOUNT,
  });
  assert.equal(g.hostName, AUTOMATIC_HOST_NAME);
  assert.equal(organizes(g, seat(ORGANIZER)), true);
  assert.equal(g.recaps?.length, 1);
});

void test('only a Horrors of Fearville lobby of five to ten seated players with its organizer can start', () => {
  const { game } = lobby();
  assert.equal(automaticLobbyIssue(game), '');
  const edits: [RegExp, (g: Game) => void][] = [
    [/has a Storyteller/, (g) => delete g.automatic],
    [/already started/, (g) => (g.phase = 'night')],
    [/Sandbox/, (g) => (g.sandbox = true)],
    [/Horrors of Fearville only/, (g) => (g.script = 'horrorsPlus')],
    [/Horrors of Fearville only/, (g) => (g.script = 'holyMoonStars')],
    [
      /Night Rite/,
      (g) => (g.rite = { config: { enabled: true } } as Game['rite']),
    ],
    [/standard role counts/, (g) => (g.cursed = 2)],
    [/real player/, (g) => (g.players[2].dummy = true)],
    [/At least 5 players are needed: 4 are here/, (g) => g.players.splice(4)],
    [/seat from 1 to 8/, (g) => (g.players[5].seat = 0)],
    [/seat from 1 to 8/, (g) => (g.players[5].seat = 9)],
    [/At most 10 players can play: 11 are here/, (g) => padTo(g, 11)],
  ];
  for (const [issue, edit] of edits) {
    const g = structuredClone(game);
    edit(g);
    assert.match(automaticLobbyIssue(g), issue);
  }
  // Every size from five to ten seated players can start; seven, with a
  // seat left empty, cannot.
  for (let n = AUTOMATIC_MIN_SEATS; n <= AUTOMATIC_MAX_SEATS; n++)
    assert.equal(automaticLobbyIssue(lobby(n - 1).game), '', String(n));
  const gap = lobby(6).game;
  gap.players[6].seat = 9;
  assert.match(automaticLobbyIssue(gap), /seat from 1 to 7/);
  // The table admits ten people and offers ten seats, never an eleventh.
  assert.equal(tableFull(game), false);
  assert.equal(tableFull(lobby(9).game), true);
  const { game: small, organizer } = lobby(2);
  assert.equal(tableFull(small), false);
  // Somebody without a seat is offered the open ones, at least as many as
  // the fewest table needs.
  small.players.find((p) => p.id === organizer.id)!.seat = 0;
  const claim = view(small, organizer, 1, 10).controls.find(
    (c) => c.action === 'claimSeat',
  );
  const seats = claim?.fields.find((f) => f.key === 'seat')?.options ?? [];
  assert.ok(seats.every((o) => Number(o.value) <= AUTOMATIC_MAX_SEATS));
  assert.equal(seats.length, AUTOMATIC_MIN_SEATS - 2);
  assert.throws(
    () => execute(small, organizer, { action: 'claimSeat', seat: 11 }, 5),
    /seat/i,
  );
});

// ---- The organizer's credential -------------------------------------------

const NOW = 1_000;
const row = (over: Partial<SeatRow> = {}): SeatRow => ({
  token_hash: 'organizer-credential',
  player: ORGANIZER,
  host: 0,
  expires: NOW + 1,
  mode: null,
  grantor: null,
  seat_account: ORGANIZER_ACCOUNT,
  account_id: ORGANIZER_ACCOUNT,
  role: 'player',
  banned: null,
  google_email: null,
  email: null,
  muted_until: null,
  tester: null,
  ...over,
});
const holder = (over: Partial<Actor> = {}): Actor => ({
  id: ORGANIZER,
  host: false,
  credentialHash: 'organizer-credential',
  ...over,
});

void test('the organizer’s rights are checked against the seat’s own account on every request', () => {
  const g = organizedLanterns();
  const allowed = (rows: SeatRow[], actor = holder(), game = g) =>
    organizerCredential(rows, actor, game, NOW);
  assert.equal(allowed([row()]), true);
  // A second device signed in to the same account is the same organizer.
  assert.equal(
    allowed(
      [row(), row({ token_hash: 'new-device' })],
      holder({ credentialHash: 'new-device' }),
    ),
    true,
  );
  const refused: [string, SeatRow[], Actor?][] = [
    ['no credential', []],
    ['an expired credential', [row({ expires: NOW })]],
    ['another seat’s credential', [row({ player: seatId(4) })]],
    ['a Storyteller’s credential', [row({ host: 1 })]],
    ['an admin’s credential', [row({ mode: 'sandbox', grantor: 'admin' })]],
    ['an observer’s credential', [row({ mode: 'observe', grantor: 'admin' })]],
    ['a seat with no account', [row({ seat_account: null, account_id: null })]],
    ['a seat whose account is gone', [row({ account_id: null })]],
    [
      'a seat that belongs to another account',
      [row({ seat_account: 'someone-else', account_id: 'someone-else' })],
    ],
    ['another seat', [row()], holder({ id: seatId(4) })],
    ['a Storyteller', [row()], holder({ host: true })],
    ['an observer', [row()], holder({ observer: true })],
    ['somebody else’s credential', [row()], holder({ credentialHash: 'x' })],
  ];
  for (const [what, rows, actor] of refused)
    assert.equal(allowed(rows, actor), false, what);
  // Once the organizer has left there is nobody to be.
  const left = structuredClone(g);
  left.automatic!.organizer = '';
  assert.equal(allowed([row()], holder(), left), false);
  // A table a person runs has no organizer at all.
  const human = structuredClone(g);
  delete human.automatic;
  assert.equal(allowed([row()], holder(), human), false);
});

void test('a Storyteller’s credential holds no place at a table the server runs', () => {
  const g = organizedLanterns();
  const storyteller: Actor = {
    id: 'host',
    host: true,
    credentialHash: 'host-credential',
  };
  const rows = [
    row(),
    row({
      token_hash: 'host-credential',
      player: 'host',
      host: 1,
      seat_account: 'new-storyteller',
      account_id: 'new-storyteller',
    }),
  ];
  assert.equal(seated(rows, storyteller, g, NOW, ''), false);
  assert.equal(seated(rows, holder(), g, NOW, ''), true);
  // The same credential at a table a person runs is its Storyteller's.
  const human = structuredClone(g);
  delete human.automatic;
  assert.equal(seated(rows, storyteller, human, NOW, ''), true);
});
