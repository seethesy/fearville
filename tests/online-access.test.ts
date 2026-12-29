// Online Play: who may speak, hear, enter and read where, in every phase,
// and how a phase change, a timer, an undo or a lost connection takes
// access away.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame,
  newOnline,
  newPlayer,
  SCRIPTS,
  type Actor,
  type Game,
  type Phase,
  type RoleScript,
} from '../lib/game/types.ts';
import { execute, nextDeadline, tick } from '../lib/game/engine.ts';
import {
  channelAccess,
  DISCOVERY_WARNING_MS,
  endSessions,
  houseChannel,
  onlineView,
  requireAccess,
  RESERVE_MS,
  SQUARE,
  type ChannelAccess,
} from '../lib/game/online.ts';
import { recapOf, returnToLobby } from '../lib/game/lobby.ts';
import { savedGame } from '../lib/game/saved-state.ts';
import { view } from '../lib/game/view.ts';
import { visibleMessages } from '../lib/game/feed.ts';
import { commsContext, liveSessions } from '../lib/game/table-object/comms.ts';
import type { SeatCache, SeatRow } from '../lib/game/table-object/seats.ts';

const PHASES: Phase[] = [
  'lobby',
  'night',
  'discovery',
  'discussion',
  'nomination',
  'defense',
  'voting',
  'dayReview',
  'ended',
];
const DAY: Phase[] = [
  'discovery',
  'discussion',
  'nomination',
  'defense',
  'voting',
  'dayReview',
];
const host: Actor = { id: 'host', host: true };
const seat = (id: string): Actor => ({ id, host: false });
const NONE: ChannelAccess = {
  join: false,
  receive: false,
  send: false,
  history: false,
  control: false,
};

/**
 * An Online Play table of six: Ada and Ben alive, Cy dead with a vote left,
 * Dee dead with her vote spent, Eli removed from the table, Fay alive.
 */
function table(script: RoleScript = 'horrors', phase: Phase = 'discovery') {
  const g = newGame('ONLINE', 'Host');
  g.script = script;
  g.online = newOnline();
  g.players = ['Ada', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay'].map((name, i) => ({
    ...newPlayer(name, i + 1),
    id: name.toLowerCase(),
    role: 'vigilante',
    shown: 'vigilante',
  }));
  const [, , cy, dee, eli] = g.players;
  cy.alive = cy.publicAlive = false;
  dee.alive = dee.publicAlive = false;
  dee.ghost = false;
  eli.departed = true;
  g.phase = phase;
  g.night = g.day = 1;
  g.gameStartedAt = 1;
  return g;
}
/** Ada owns a house and is inside it on connection `s-ada`. */
function withHouse(g: Game, locked = false) {
  g.online!.houses = [{ id: 'h1', owner: 'ada', locked, created: 10 }];
  g.online!.visits = {
    ada: { id: 'v-ada', house: 'h1', session: 's-ada', since: 10 },
  };
  return houseChannel('h1');
}
const everyone = (g: Game) => [
  host,
  ...g.players.filter((p) => !p.departed).map((p) => seat(p.id)),
];

void test('a table is in person unless Online Play was turned on, and a saved table keeps the choice', () => {
  const g = newGame('PLAIN', 'Host');
  g.players = [newPlayer('Ada', 1)];
  assert.equal(g.online, undefined);
  assert.equal(view(g, host, 1, 1).online, null);
  for (const phase of PHASES) {
    g.phase = phase;
    assert.deepEqual(channelAccess(g, host, SQUARE), NONE);
    assert.deepEqual(channelAccess(g, seat(g.players[0].id), SQUARE), NONE);
  }
  assert.throws(
    () => requireAccess(g, host, { channel: SQUARE }, 'join'),
    /Online Play is off/,
  );
  const online = table();
  const saved = savedGame(JSON.stringify(online));
  assert.deepEqual(saved.online, online.online);
  // A table saved before Online Play existed has no setting: it is off.
  const { online: _removed, ...old } = online;
  assert.equal(savedGame(JSON.stringify(old)).online, undefined);
});

for (const script of Object.keys(SCRIPTS) as RoleScript[])
  void test(`${SCRIPTS[script]}: the Square is open in the lobby, by day and after the game; houses only in Discovery`, () => {
    for (const phase of PHASES) {
      const g = table(script, phase);
      const house = withHouse(g);
      const day = DAY.includes(phase) || phase === 'lobby' || phase === 'ended';
      // Ben stands for the living, Cy and Dee for the dead (Dee has no
      // vote left), the Storyteller for the host: all are equal.
      for (const actor of [host, seat('ben'), seat('cy'), seat('dee')]) {
        const square = channelAccess(g, actor, SQUARE);
        assert.deepEqual(
          square,
          // The table's controls are the Storyteller's in every phase.
          phase === 'night'
            ? { ...NONE, history: true, control: actor.host }
            : {
                join: day,
                receive: day,
                send: day,
                history: day,
                control: actor.host,
              },
          `${actor.id} in the Square during ${phase}`,
        );
        const door = channelAccess(g, actor, house);
        assert.deepEqual(
          door,
          { ...NONE, join: phase === 'discovery' },
          `${actor.id} at a house door during ${phase}`,
        );
      }
      // The owner inside, on the connection the visit belongs to.
      const inside = channelAccess(g, seat('ada'), house, {
        session: 's-ada',
      });
      assert.deepEqual(
        inside,
        phase === 'discovery'
          ? {
              join: true,
              receive: true,
              send: true,
              history: false,
              control: true,
            }
          : NONE,
        `the owner inside during ${phase}`,
      );
      // A removed player, a seat that never existed and an observer have
      // nothing, anywhere.
      for (const actor of [
        seat('eli'),
        seat('nobody'),
        { id: 'admin', host: false, observer: true },
        // An observer's credential never becomes a Storyteller's.
        { id: 'host', host: true, observer: true },
      ])
        for (const channel of [SQUARE, house])
          assert.deepEqual(
            channelAccess(g, actor, channel, { session: 's-ada' }),
            NONE,
            `${actor.id} in ${channel} during ${phase}`,
          );
    }
  });

void test('one seat listens in one place: a house shuts the Square, and a visit belongs to one connection', () => {
  const g = table();
  const house = withHouse(g);
  const ada = seat('ada');
  // Inside a house the Square is shut: nothing arrives, nothing is read.
  assert.deepEqual(channelAccess(g, ada, SQUARE, { session: 's-ada' }), NONE);
  // The seat's other tab or device, and a request over HTTP, are not in
  // the house: they neither hear nor speak, and the Square stays shut.
  for (const context of [{ session: 's-other' }, {}]) {
    const other = channelAccess(g, ada, house, context);
    assert.equal(other.receive, false);
    assert.equal(other.send, false);
    assert.equal(other.control, false);
    assert.deepEqual(channelAccess(g, ada, SQUARE, context), NONE);
  }
  // Someone else's connection id does not let a seat into their visit.
  assert.equal(
    channelAccess(g, seat('ben'), house, { session: 's-ada' }).receive,
    false,
  );
  const seen = onlineView(g, ada, 20)!;
  assert.equal(seen.place, 'house');
  assert.deepEqual(seen.visit, {
    id: 'v-ada',
    house: 'h1',
    session: 's-ada',
  });
  assert.equal(onlineView(g, seat('ben'), 20)!.place, 'square');
  assert.equal(onlineView(g, seat('ben'), 20)!.visit, null);
});

void test('a locked house admits its owner and the Storyteller; the door is the owner’s alone', () => {
  const g = table();
  const house = withHouse(g, true);
  assert.equal(channelAccess(g, seat('ben'), house).join, false);
  assert.equal(channelAccess(g, seat('ada'), house).join, true);
  assert.equal(channelAccess(g, host, house).join, true);
  // The Storyteller inside a house does not get its door.
  g.online!.visits.host = {
    id: 'v-host',
    house: 'h1',
    session: 's-host',
    since: 11,
  };
  const visiting = channelAccess(g, host, house, { session: 's-host' });
  assert.equal(visiting.receive, true);
  assert.equal(visiting.control, false);
});

void test('forged channels, seats and requests from an earlier game fail', () => {
  const g = table();
  withHouse(g);
  const current = g.online!.transcript;
  for (const channel of [
    'house:h2',
    'house:',
    'square ',
    'Square',
    'channel:h1',
    'all',
    'host',
    '',
  ])
    assert.deepEqual(
      channelAccess(g, seat('ben'), channel, { session: 's-ada' }),
      NONE,
      channel,
    );
  for (const channel of [undefined, null, 7, { id: 'square' }, ['square']])
    assert.throws(
      () =>
        requireAccess(g, seat('ben'), { channel, transcript: current }, 'join'),
      /cannot enter/,
    );
  assert.equal(
    requireAccess(
      g,
      seat('ben'),
      { channel: SQUARE, transcript: current },
      'send',
    ).send,
    true,
  );
  // A request without the game it belongs to, or with another's.
  for (const transcript of [undefined, '', 'other', null])
    assert.throws(
      () =>
        requireAccess(g, seat('ben'), { channel: SQUARE, transcript }, 'send'),
      /earlier game/,
    );
  // The next game at the same table: the old game's requests fail, and no
  // house, visit or restriction came with the table.
  g.online!.restricted = ['ben'];
  g.phase = 'ended';
  const recap = recapOf(g, 50);
  assert.equal(recap.square, current);
  returnToLobby(g, 60);
  assert.ok(g.online, 'Online Play stays on for the table');
  assert.notEqual(g.online!.transcript, current);
  assert.deepEqual(g.online!.houses, []);
  assert.deepEqual(g.online!.visits, {});
  assert.equal(g.online!.restricted, undefined);
  assert.throws(
    () =>
      requireAccess(
        g,
        seat('ben'),
        { channel: SQUARE, transcript: current },
        'history',
      ),
    /earlier game/,
  );
  // A table in person stays in person across rounds.
  const plain = newGame('PLAIN', 'Host');
  plain.phase = 'ended';
  returnToLobby(plain, 60);
  assert.equal(plain.online, undefined);
  assert.equal(recapOf(plain, 60).square, undefined);
});

void test('a muted account and a restricted seat read and listen but do not speak', () => {
  const g = table();
  const house = withHouse(g);
  const muted = channelAccess(g, seat('ben'), SQUARE, { muted: true });
  assert.deepEqual(muted, {
    join: true,
    receive: true,
    send: false,
    history: true,
    control: false,
  });
  assert.equal(
    channelAccess(g, seat('ada'), house, { session: 's-ada', muted: true })
      .send,
    false,
  );
  g.online!.restricted = ['ben'];
  assert.equal(channelAccess(g, seat('ben'), SQUARE).send, false);
  assert.equal(channelAccess(g, seat('ben'), SQUARE).receive, true);
  assert.equal(onlineView(g, seat('ben'), 20)!.restricted, true);
  assert.equal(onlineView(g, seat('fay'), 20)!.restricted, false);
  assert.equal(channelAccess(g, seat('fay'), SQUARE).send, true);
});

void test('a timer at a table the server runs and the Storyteller end Discovery the same way: houses close and everyone is in the Square', () => {
  const start = () => {
    const g = table();
    withHouse(g);
    g.online!.visits.ben = {
      id: 'v-ben',
      house: 'h1',
      session: 's-ben',
      since: 12,
    };
    g.deadline = 100_000;
    g.remaining = 99;
    return g;
  };
  const timed = start();
  // Up to then the houses stay open at 0:00, for as long as it takes.
  assert.equal(tick(timed, 160_000), true);
  assert.equal(timed.phase, 'discovery');
  assert.equal(timed.online!.houses.length, 1);
  timed.director = { policy: 'p', round: 'r' };
  assert.equal(tick(timed, 160_000), true);
  delete timed.director;
  const manual = start();
  execute(manual, host, { action: 'advance' }, 100_000);
  const ended = start();
  execute(ended, host, { action: 'end', winner: 'good' }, 100_000);
  for (const g of [timed, manual, ended]) {
    assert.deepEqual(g.online!.houses, []);
    assert.deepEqual(g.online!.visits, {});
  }
  assert.equal(timed.phase, 'discussion');
  assert.equal(manual.phase, 'discussion');
  assert.equal(ended.phase, 'ended');
  for (const actor of everyone(timed))
    for (const channel of [SQUARE, houseChannel('h1')])
      for (const context of [{}, { session: 's-ada' }, { session: 's-ben' }]) {
        const automatic = channelAccess(timed, actor, channel, context);
        assert.deepEqual(
          automatic,
          channelAccess(manual, actor, channel, context),
        );
        assert.deepEqual(
          { ...automatic, control: false },
          channel === SQUARE
            ? { ...NONE, join: true, receive: true, send: true, history: true }
            : NONE,
        );
      }
});

void test('an undo or rewind into Discovery restores no house, and a paused timer recalls nobody', () => {
  const g = table();
  g.deadline = 100_000;
  g.remaining = 99;
  withHouse(g);
  // A paused timer: Discovery stays open however long the pause lasts.
  execute(g, host, { action: 'pause' }, 50_000);
  assert.equal(tick(g, 9_000_000), false);
  assert.equal(g.phase, 'discovery');
  assert.equal(g.online!.houses.length, 1);
  assert.equal(
    channelAccess(g, seat('ada'), houseChannel('h1'), { session: 's-ada' })
      .receive,
    true,
  );
  execute(g, host, { action: 'resume' }, 9_000_000);
  execute(g, host, { action: 'advance' }, 9_000_100);
  assert.equal(g.phase, 'discussion');
  assert.deepEqual(g.online!.visits, {});
  // Rewinding into Discovery: the phase returns, the houses do not.
  execute(g, host, { action: 'undo' }, 9_000_200);
  assert.equal(g.phase, 'discovery');
  assert.ok(g.online, 'Online Play itself is not a decision to undo');
  assert.deepEqual(g.online!.houses, []);
  assert.deepEqual(g.online!.visits, {});
  // No stored snapshot holds who was where.
  withHouse(g);
  execute(g, host, { action: 'advance' }, 9_000_300);
  for (const entry of g.history)
    assert.doesNotMatch(entry.before, /"online"|v-ada|s-ada/);
  // An undo inside Discovery also sends everyone back to the Square.
  execute(g, host, { action: 'undo' }, 9_000_400);
  withHouse(g);
  execute(g, host, { action: 'extend', seconds: 30 }, 9_000_500);
  assert.equal(g.online!.houses.length, 1);
  execute(g, host, { action: 'undo' }, 9_000_600);
  assert.equal(g.phase, 'discovery');
  assert.deepEqual(g.online!.houses, []);
});

void test('a timed Discovery warns the whole table once, 30 seconds before its time is up', () => {
  const g = table();
  g.deadline = 300_000;
  g.remaining = 300;
  withHouse(g);
  const warned = (now: number) =>
    everyone(g).map((actor) => onlineView(g, actor, now)!.warning);
  // The table wakes for the warning, not only for the timer's end.
  assert.equal(nextDeadline(g, 0), 300_000 - DISCOVERY_WARNING_MS);
  assert.equal(tick(g, 269_999), false);
  assert.ok(warned(269_999).every((w) => !w));
  assert.equal(tick(g, 270_000), true);
  // Everyone gets it, the Storyteller and the player inside a house too.
  assert.ok(warned(270_000).every(Boolean));
  assert.equal(
    onlineView(g, { id: 'admin', host: false, observer: true }, 270_000)!
      .warning,
    false,
  );
  // Once: the clock running on changes nothing more until Discovery ends,
  // and at 0:00 Discovery waits for the Storyteller.
  assert.equal(tick(g, 280_000), false);
  assert.equal(nextDeadline(g, 270_000), null);
  // More time takes the warning back; the table is warned again later.
  // The command itself does it: no clock tick has to follow.
  execute(g, host, { action: 'extend', seconds: 60 }, 281_000);
  assert.equal(g.online!.warned, undefined);
  assert.ok(warned(281_000).every((w) => !w));
  assert.equal(nextDeadline(g, 281_000), 360_000 - DISCOVERY_WARNING_MS);
  assert.equal(tick(g, 330_000), true);
  assert.ok(warned(330_000).every(Boolean));
  assert.equal(tick(g, 360_000), false);
  assert.ok(warned(360_000).every(Boolean));
  // The Storyteller ends Discovery: the warning goes with it.
  execute(g, host, { action: 'advance' }, 360_000);
  assert.equal(g.phase, 'discussion');
  assert.ok(warned(360_000).every((w) => !w));
  // An untimed or paused Discovery, and a table in person, never warn.
  const untimed = table();
  untimed.deadline = null;
  untimed.remaining = 0;
  assert.equal(tick(untimed, 999_999), false);
  assert.equal(nextDeadline(untimed, 0), null);
  const plain = table();
  delete plain.online;
  plain.deadline = 300_000;
  assert.equal(nextDeadline(plain, 0), null);
});

void test('a visit ends with its connection, its place is held for 30 seconds, and a house ends with its last player', () => {
  const g = table();
  withHouse(g);
  g.online!.visits.ben = {
    id: 'v-ben',
    house: 'h1',
    session: 's-ben',
    since: 12,
  };
  g.online!.visits.host = {
    id: 'v-host',
    house: 'h1',
    session: 's-host',
    since: 13,
  };
  assert.equal(
    endSessions(g, new Set(['s-ada', 's-ben', 's-host']), 20),
    false,
  );
  // Ada's connection is gone: her visit ends at once, on every connection,
  // and her place and her house are held for her.
  assert.equal(endSessions(g, new Set(['s-ben', 's-host']), 21), true);
  assert.deepEqual(Object.keys(g.online!.visits).sort(), ['ben', 'host']);
  assert.deepEqual(g.online!.reserved, {
    ada: { house: 'h1', session: 's-ada', at: 21, until: 21 + RESERVE_MS },
  });
  assert.equal(g.online!.houses[0].owner, 'ada');
  for (const session of ['s-ada', 's-ada-2', undefined]) {
    const access = channelAccess(g, seat('ada'), houseChannel('h1'), {
      session,
    });
    assert.deepEqual(
      [access.receive, access.send, access.history, access.control],
      [false, false, false, false],
    );
    assert.deepEqual(channelAccess(g, seat('ada'), SQUARE, { session }), NONE);
  }
  // The same loss noticed again holds nothing longer.
  assert.equal(endSessions(g, new Set(['s-ben', 's-host']), 30), false);
  assert.equal(nextDeadline(g), 21 + RESERVE_MS);
  // Her 30 seconds pass: the house is Ben's.
  assert.equal(tick(g, 21 + RESERVE_MS - 1), false);
  assert.equal(tick(g, 21 + RESERVE_MS), true);
  assert.equal(g.online!.reserved, undefined);
  assert.equal(g.online!.houses[0].owner, 'ben');
  // Ben's goes too: the Storyteller alone does not keep a house open
  // once his time is up.
  const gone = 21 + RESERVE_MS + 5;
  assert.equal(endSessions(g, new Set(['s-host']), gone), true);
  assert.equal(g.online!.houses.length, 1);
  tick(g, gone + RESERVE_MS);
  assert.deepEqual(g.online!.visits, {});
  assert.deepEqual(g.online!.houses, []);
  assert.equal(g.online!.reserved, undefined);
  // A player removed from the table is out of the house at once.
  withHouse(g);
  g.players[0].departed = true;
  execute(g, host, { action: 'extend', seconds: 30 }, gone + RESERVE_MS + 1);
  assert.deepEqual(g.online!.visits, {});
  assert.deepEqual(g.online!.houses, []);
});

void test('votes, Storyteller messages and the timer never depend on Online Play', () => {
  for (const online of [true, false]) {
    const g = table('horrors', 'nomination');
    if (!online) delete g.online;
    else {
      // Leftovers no connection stands behind: play goes on regardless.
      withHouse(g);
      endSessions(g, new Set(), 5);
    }
    g.remaining = 120;
    execute(g, seat('ada'), { action: 'nominate', target: 'ben' }, 6);
    g.phase = 'voting';
    g.deadline = 100_000;
    g.remaining = 60;
    execute(g, seat('fay'), { action: 'vote', yes: true }, 10);
    execute(
      g,
      seat('ada'),
      { action: 'chat', to: 'host', text: 'A word?' },
      11,
    );
    execute(g, host, { action: 'chat', to: 'ada', text: 'Go on.' }, 12);
    assert.equal(g.active?.votes.fay, true);
    assert.deepEqual(
      g.messages.filter((m) => m.kind === 'chat').map((m) => [m.from, m.to]),
      [
        ['ada', 'host'],
        ['host', 'ada'],
      ],
    );
    tick(g, 100_000);
    assert.equal(g.phase, 'voting');
    execute(g, host, { action: 'advance' }, 100_001);
    assert.equal(g.phase, 'nomination');
  }
});

void test('the Medium’s night channel still joins only its two players, on its own night', () => {
  const g = table('holyMoonStars', 'night');
  g.hms = {
    channel: { id: 'c1', a: 'ada', b: 'ben', night: 1 },
  } as Game['hms'];
  const say = (who: string, at: number) =>
    execute(g, seat(who), { action: 'chat', to: 'channel', text: who }, at);
  say('ada', 1);
  say('ben', 2);
  // Anyone else asking for the channel reaches only the Storyteller.
  say('fay', 3);
  assert.deepEqual(
    g.messages.map((m) => m.to),
    ['channel:c1', 'channel:c1', 'host'],
  );
  const texts = (who: string) =>
    visibleMessages(g, seat(who)).map((m) => m.text);
  assert.deepEqual(texts('ada'), ['ada', 'ben']);
  assert.deepEqual(texts('ben'), ['ada', 'ben']);
  assert.deepEqual(texts('fay'), ['fay']);
  // Online Play adds no way into it: the channel is no Online Play channel.
  for (const who of ['ada', 'ben', 'fay'])
    assert.deepEqual(channelAccess(g, seat(who), 'channel:c1'), NONE);
  // By day the pair's words go to the Storyteller like anyone's.
  g.phase = 'discussion';
  say('ada', 20);
  assert.equal(g.messages.at(-1)!.to, 'host');
});

void test('the table states the connection, the mute and the blocks behind a request', () => {
  const row = (extra: Partial<SeatRow>): SeatRow => ({
    token_hash: 'hash',
    player: 'ada',
    host: 0,
    expires: 9e12,
    mode: null,
    grantor: null,
    seat_account: 'account',
    account_id: 'account',
    role: 'player',
    banned: null,
    google_email: null,
    email: null,
    muted_until: null,
    tester: null,
    ...extra,
  });
  const facts = (rows: SeatRow[]): SeatCache => ({
    code: 'ONLINE',
    at: 0,
    rows,
    blocks: [{ viewer: 'ada', player: 'ben' }],
  });
  const ada: Actor = { id: 'ada', host: false, credentialHash: 'hash' };
  assert.deepEqual(commsContext(facts([row({})]), ada, 's1', 100), {
    session: 's1',
    muted: false,
    blocks: [{ viewer: 'ada', player: 'ben' }],
  });
  assert.equal(
    commsContext(facts([row({ muted_until: 200 })]), ada, 's1', 100).muted,
    true,
  );
  assert.equal(
    commsContext(facts([row({ muted_until: 200 })]), ada, 's1', 200).muted,
    false,
  );
  // A guest seat has no account to mute; over HTTP there is no connection.
  const guest = commsContext(
    facts([row({ seat_account: null, account_id: null })]),
    ada,
    undefined,
    100,
  );
  assert.equal(guest.muted, false);
  assert.equal(guest.session, undefined);
  // The connections open at the table, without one that is closing.
  const socket = (session?: string) =>
    ({
      deserializeAttachment: () => (session ? { session } : null),
    }) as unknown as WebSocket;
  const closing = socket('s2');
  const sockets = [socket('s1'), closing, socket(), socket('s3')];
  const state = {
    getWebSockets: () => sockets,
  } as unknown as DurableObjectState;
  assert.deepEqual([...liveSessions(state)].sort(), ['s1', 's2', 's3']);
  assert.deepEqual([...liveSessions(state, closing)].sort(), ['s1', 's3']);
});
