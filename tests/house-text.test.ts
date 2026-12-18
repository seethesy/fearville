// Private text inside Discovery houses: who hears a message at the moment
// it is said, what each tab still holds after entries, exits, lost
// connections, a new owner and an undo, the proof on every delivered copy,
// and that nothing of a message is kept anywhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  newGame,
  newOnline,
  newPlayer,
  type Actor,
  type Command,
  type Game,
} from '../lib/game/types.ts';
import { execute } from '../lib/game/engine.ts';
import {
  endSessions,
  houseChannel,
  onlineView,
  requireAccess,
  settleOnline,
  SQUARE,
  type CommsContext,
} from '../lib/game/online.ts';
import {
  HOUSE_ID_USED,
  HouseRelay,
  hearingVisit,
  sendingVisit,
  VISIT_ENDED,
} from '../lib/game/online/house-text.ts';
import {
  newProofKey,
  proveDelivery,
  verifyDelivery,
} from '../lib/game/online/proof.ts';
import {
  hearsText,
  keepsText,
  mergeText,
  reportMark,
  parseTextFrame,
  parseTextSend,
  type TextDelivery,
  type TextMessage,
} from '../lib/game/online/text.ts';
import { proofKey, type TableStorage } from '../lib/game/object-storage.ts';
import { view } from '../lib/game/view.ts';
import { housePane, houseWords } from '../components/online/status.ts';

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const host: Actor = { id: 'host', host: true };
const actor = (id: string): Actor =>
  id === 'host' ? host : { id, host: false };

/** An Online Play table in Discovery: players p1 to pN, named Player 1 to N. */
function table(count = 5) {
  const g = newGame('HOUSES', 'Storyteller');
  g.script = 'horrors';
  g.online = newOnline();
  g.players = Array.from({ length: count }, (_, i) => ({
    ...newPlayer(`Player ${i + 1}`, i + 1),
    id: `p${i + 1}`,
    role: 'vigilante',
    shown: 'vigilante',
  }));
  g.phase = 'discovery';
  g.night = g.day = 1;
  g.gameStartedAt = 1;
  return g;
}

/**
 * One table with its open connections, relaying house text the way the
 * table object does: authorize the sender on its connection, check the
 * visit the frame names, answer a retry without passing it on, and give a
 * copy to each connection that hears the house at that moment. Each tab
 * keeps what it shows the way the screen does: under the key of the house
 * conversation it has open, dropped when that key changes.
 */
function world(g: Game) {
  let now = 1000;
  let relay = new HouseRelay();
  let blocks: NonNullable<CommsContext['blocks']> = [];
  type Tab = {
    seat: string;
    session: string;
    /** The conversation on screen: its key and what it holds. */
    open: { visit: string; items: TextMessage[] } | null;
    /** Every frame the connection ever got. */
    frames: TextDelivery[];
  };
  const tabs: Tab[] = [];
  const context = (session?: string): CommsContext => ({ session, blocks });
  /** Each tab shows what its seat's view says, like a pushed view. */
  function refresh() {
    for (const tab of tabs) {
      const pane = housePane(
        onlineView(g, actor(tab.seat), now)!,
        tab.seat,
        tab.session,
        false,
      );
      if (pane?.visit !== tab.open?.visit)
        tab.open = pane ? { visit: pane.visit, items: [] } : null;
    }
  }
  const api = {
    /** Open a connection for a seat; its id is `s-<seat>` unless named. */
    connect(seat: string, session = 's-' + seat) {
      const tab: Tab = { seat, session, open: null, frames: [] };
      tabs.push(tab);
      refresh();
      return tab;
    },
    tab: (session: string) => tabs.find((t) => t.session === session)!,
    /** A command from a connection (or over HTTP with `session` undefined). */
    act(
      seat: string,
      command: Command,
      session: string | undefined = 's-' + seat,
    ) {
      const result = execute(
        g,
        actor(seat),
        { ...command, comms: context(session) },
        ++now,
      );
      refresh();
      return result;
    },
    /** A connection is gone: its visit ends and its place is held. */
    drop(session: string) {
      tabs.splice(
        tabs.findIndex((t) => t.session === session),
        1,
      );
      endSessions(g, new Set(tabs.map((t) => t.session)), ++now);
      refresh();
    },
    block(viewer: string, player: string) {
      blocks = [...blocks, { viewer, player }];
    },
    /** The table slept: what it remembered about house text is gone. */
    sleep() {
      relay = new HouseRelay();
    },
    /**
     * A `text` frame from a connection. Returns the sender's answer, or
     * throws the refusal. `frame` overrides what the tab would send.
     */
    say(
      session: string,
      text: string,
      frame: { id?: string; visit?: string | null; channel?: string } = {},
    ): TextMessage {
      const tab = api.tab(session);
      const before = JSON.stringify(g);
      const visit =
        frame.visit === null
          ? undefined
          : (frame.visit ?? g.online!.visits[tab.seat]?.id);
      const request = parseTextSend({
        type: 'text',
        id: frame.id ?? ID(++now),
        channel:
          frame.channel ??
          houseChannel(g.online!.visits[tab.seat]?.house ?? 'none'),
        transcript: g.online!.transcript,
        text,
        ...(visit ? { visit } : {}),
      });
      requireAccess(g, actor(tab.seat), request, 'send', context(session));
      const sending = sendingVisit(g, actor(tab.seat), request);
      relay.settle(g);
      const sentAt = relay.sentAt(sending.id, request.id);
      if (sentAt !== undefined)
        return {
          id: request.id,
          seq: sentAt,
          from: tab.seat,
          text: request.text,
          at: sentAt,
        };
      if (relay.taken(g, sending, request.id)) throw Error(HOUSE_ID_USED);
      const at = relay.next(++now);
      const message = {
        id: request.id,
        seq: at,
        from: tab.seat,
        text: request.text,
        at,
      };
      for (const reader of tabs) {
        if (reader === tab) continue;
        const hearing = hearingVisit(
          g,
          actor(reader.seat),
          request.channel,
          tab.seat,
          context(reader.session),
        );
        if (!hearing) continue;
        const delivery: TextDelivery = {
          type: 'text',
          channel: request.channel,
          transcript: request.transcript,
          message: { ...message, visit: hearing.id },
        };
        reader.frames.push(delivery);
        api.arrive(reader, delivery);
      }
      relay.remember(sending.id, request.id, at);
      // The sender's tab shows its own message from the answer.
      if (tab.open) tab.open.items = mergeText(tab.open.items, [message]);
      // Saying something changes nothing of the game.
      assert.equal(JSON.stringify(g), before);
      return message;
    },
    /** A delivered frame reaches a tab, now or late. */
    arrive(tab: Tab, delivery: TextDelivery) {
      const open = tab.open;
      if (
        open &&
        hearsText(delivery, {
          channel: houseChannel(g.online!.visits[tab.seat]?.house ?? 'none'),
          transcript: g.online!.transcript,
          visit: open.visit,
        })
      )
        open.items = mergeText(open.items, [delivery.message]);
    },
    /** The words a tab shows, in order; null when it shows no house. */
    reads: (session: string) =>
      api.tab(session).open?.items.map((m) => m.text) ?? null,
    /** Every word a connection ever got, shown or not. */
    got: (session: string) =>
      api.tab(session).frames.map((f) => f.message.text),
  };
  return api;
}

void test('each reader holds what was said during its own uninterrupted visit, also when the house changes owner', () => {
  const g = table();
  const w = world(g);
  for (const seat of ['host', 'p1', 'p2', 'p3', 'p4']) w.connect(seat);
  w.connect('p1', 'spare-p1');
  // Player 1 opens a house and unlocks it; Player 2 walks in.
  w.act('p1', { action: 'enterOwnHouse' });
  w.act('p1', { action: 'lockHouse', locked: false });
  const house = g.online!.houses[0].id;
  w.act('p2', { action: 'enterHouse', house });
  assert.deepEqual(w.reads('s-p1'), []);
  w.say('s-p1', 'one');
  w.say('s-p2', 'two');
  assert.deepEqual(w.reads('s-p1'), ['one', 'two']);
  assert.deepEqual(w.reads('s-p2'), ['one', 'two']);
  // Player 3 joins blank and reads what is said from then on.
  w.act('p3', { action: 'enterHouse', house });
  assert.deepEqual(w.reads('s-p3'), []);
  w.say('s-p3', 'three');
  assert.deepEqual(w.reads('s-p1'), ['one', 'two', 'three']);
  assert.deepEqual(w.reads('s-p2'), ['one', 'two', 'three']);
  assert.deepEqual(w.reads('s-p3'), ['three']);
  // Player 2 leaves: its tab shows no house, and message four passes it by.
  w.act('p2', { action: 'leaveHouse' });
  assert.equal(w.reads('s-p2'), null);
  w.say('s-p1', 'four');
  assert.deepEqual(w.reads('s-p1'), ['one', 'two', 'three', 'four']);
  assert.deepEqual(w.reads('s-p3'), ['three', 'four']);
  assert.deepEqual(w.got('s-p2'), ['one', 'three']);
  // Player 2 returns blank, to another visit.
  w.act('p2', { action: 'enterHouse', house });
  assert.deepEqual(w.reads('s-p2'), []);
  w.say('s-p2', 'five');
  assert.deepEqual(w.reads('s-p1'), ['one', 'two', 'three', 'four', 'five']);
  assert.deepEqual(w.reads('s-p3'), ['three', 'four', 'five']);
  assert.deepEqual(w.reads('s-p2'), ['five']);
  // The sender's departure leaves a message with those who stayed, and the
  // owner's leaving hands the house on without ending anyone's visit.
  const visits = { ...g.online!.visits };
  w.act('p1', { action: 'leaveHouse' });
  assert.equal(g.online!.houses[0].id, house);
  assert.equal(g.online!.houses[0].owner, 'p3');
  assert.deepEqual(g.online!.visits.p3, visits.p3);
  assert.deepEqual(g.online!.visits.p2, visits.p2);
  assert.equal(w.reads('s-p1'), null);
  assert.deepEqual(w.reads('s-p3'), ['three', 'four', 'five']);
  assert.deepEqual(w.reads('s-p2'), ['five']);
  w.say('s-p2', 'six');
  assert.deepEqual(w.reads('s-p3'), ['three', 'four', 'five', 'six']);
  assert.deepEqual(w.reads('s-p2'), ['five', 'six']);
  assert.equal(w.got('s-p1').includes('six'), false);
  // The Storyteller outside heard nothing, and joins blank like anyone.
  assert.deepEqual(w.got('s-host'), []);
  w.act('host', { action: 'enterHouse', house });
  assert.deepEqual(w.reads('s-host'), []);
  w.say('s-host', 'seven');
  w.say('s-p3', 'eight');
  assert.deepEqual(w.reads('s-host'), ['seven', 'eight']);
  assert.deepEqual(w.reads('s-p2'), ['five', 'six', 'seven', 'eight']);
  // The earlier owner comes back as a guest, blank.
  w.act('p1', { action: 'enterHouse', house });
  assert.deepEqual(w.reads('s-p1'), []);
  // Nobody outside got a word: not the Square, not the owner's other tab.
  assert.deepEqual(w.got('s-p4'), []);
  assert.deepEqual(w.got('spare-p1'), []);
  assert.equal(w.reads('spare-p1'), null);
  // The last readers leave: every tab is blank, and the game never held a
  // word, in its state, a view or a rewind snapshot.
  for (const seat of ['host', 'p1', 'p2', 'p3'])
    w.act(seat, { action: 'leaveHouse' });
  assert.deepEqual(g.online!.houses, []);
  for (const session of ['s-host', 's-p1', 's-p2', 's-p3'])
    assert.equal(w.reads(session), null);
  const stored = JSON.stringify([
    g,
    ...['host', 'p1', 'p2', 'p3', 'p4'].map((seat) =>
      view(g, actor(seat), 1, 5000),
    ),
  ]);
  for (const word of ['one', 'three', 'five', 'seven'])
    assert.equal(stored.includes(`"${word}"`), false);
});

void test('late packets, other tabs, held places, HTTP and other conversations neither send nor hear house text', () => {
  const g = table();
  const w = world(g);
  for (const seat of ['host', 'p1', 'p2', 'p3', 'p4']) w.connect(seat);
  w.connect('p2', 'spare-p2');
  w.act('p1', { action: 'enterOwnHouse' });
  w.act('p1', { action: 'lockHouse', locked: false });
  const house = g.online!.houses[0].id;
  w.act('p2', { action: 'enterHouse', house });
  const first = g.online!.visits.p2.id;
  w.say('s-p1', 'before');
  const [copy] = w.tab('s-p2').frames;
  assert.equal(copy.message.visit, first);
  // Player 2 leaves and comes back: another visit, another conversation.
  w.act('p2', { action: 'leaveHouse' });
  w.act('p2', { action: 'enterHouse', house });
  const second = g.online!.visits.p2.id;
  assert.notEqual(second, first);
  // A frame written in the earlier visit, or naming no visit or someone
  // else's, is refused and reaches nobody.
  for (const visit of [first, null, g.online!.visits.p1.id, 'made-up'])
    assert.throws(
      () => w.say('s-p2', 'late', { visit }),
      new RegExp(VISIT_ENDED),
    );
  assert.equal(w.got('s-p1').includes('late'), false);
  // A copy made for the earlier visit that arrives late is not shown.
  w.arrive(w.tab('s-p2'), copy);
  assert.deepEqual(w.reads('s-p2'), []);
  // The seat's other tab is not in the house: it neither speaks nor hears.
  assert.throws(() => w.say('spare-p2', 'other tab'), /cannot speak/);
  w.say('s-p1', 'for the visit');
  assert.deepEqual(w.got('spare-p2'), []);
  assert.equal(w.reads('spare-p2'), null);
  // Outside the house, and for a house that does not exist, nothing is said.
  for (const session of ['s-p3', 's-host'])
    assert.throws(
      () => w.say(session, 'from outside', { channel: houseChannel(house) }),
      /cannot speak/,
    );
  assert.throws(
    () => w.say('s-p1', 'nowhere', { channel: 'house:none' }),
    /cannot speak/,
  );
  // No request reads a house: not from inside, not on any connection.
  const transcript = g.online!.transcript;
  for (const [seat, session] of [
    ['p1', 's-p1'],
    ['p1', undefined],
    ['p2', 's-p2'],
    ['p3', 's-p3'],
    ['host', 's-host'],
  ] as const)
    for (const need of ['history', 'send', 'receive'] as const)
      if (need === 'history' || session === undefined || seat === 'p3')
        assert.throws(() =>
          requireAccess(
            g,
            actor(seat),
            { channel: houseChannel(house), transcript },
            need,
            { session },
          ),
        );
  assert.equal(keepsText(houseChannel(house)), false);
  // A lost connection ends the visit at once: the place is held, nothing
  // is heard meanwhile, and the return starts blank on a new connection.
  w.drop('s-p2');
  assert.ok(g.online!.reserved?.p2);
  w.say('s-p1', 'while away');
  assert.deepEqual(w.got('spare-p2'), []);
  const back = w.connect('p2', 'new-p2');
  assert.equal(back.open, null);
  w.act('p2', { action: 'returnToHouse', was: 's-p2' }, 'new-p2');
  assert.deepEqual(w.reads('new-p2'), []);
  assert.throws(
    () => w.say('new-p2', 'queued before the drop', { visit: second }),
    new RegExp(VISIT_ENDED),
  );
  w.say('s-p1', 'after the return');
  assert.deepEqual(w.reads('new-p2'), ['after the return']);
  // A restricted seat and a muted account read the house and say nothing.
  g.online!.restricted = ['p2'];
  assert.throws(() => w.say('new-p2', 'restricted'), /cannot speak/);
  w.say('s-p1', 'still heard');
  assert.deepEqual(w.reads('new-p2'), ['after the return', 'still heard']);
  delete g.online!.restricted;
  assert.throws(
    () =>
      requireAccess(
        g,
        actor('p2'),
        { channel: houseChannel(house), transcript },
        'send',
        { session: 'new-p2', muted: true },
      ),
    /cannot speak/,
  );
  // A request from an earlier game is refused whoever sends it.
  assert.throws(
    () =>
      requireAccess(
        g,
        actor('p1'),
        { channel: houseChannel(house), transcript: 'earlier' },
        'send',
        { session: 's-p1' },
      ),
    /earlier game/,
  );
});

void test('a reader who blocked the author gets nothing, and the author is not told', () => {
  const g = table();
  const w = world(g);
  for (const seat of ['p1', 'p2', 'p3']) w.connect(seat);
  w.act('p1', { action: 'enterOwnHouse' });
  w.act('p1', { action: 'lockHouse', locked: false });
  const house = g.online!.houses[0].id;
  w.act('p2', { action: 'enterHouse', house });
  w.act('p3', { action: 'enterHouse', house });
  // Player 3 has blocked Player 1.
  w.block('p3', 'p1');
  const answer = w.say('s-p1', 'from the blocked author');
  assert.equal(answer.text, 'from the blocked author');
  assert.deepEqual(w.got('s-p3'), []);
  assert.deepEqual(w.reads('s-p2'), ['from the blocked author']);
  // The block hides one direction only, and others still reach the reader.
  w.say('s-p3', 'from the one who blocked');
  w.say('s-p2', 'from a third');
  assert.deepEqual(w.reads('s-p1'), [
    'from the blocked author',
    'from the one who blocked',
    'from a third',
  ]);
  assert.deepEqual(w.reads('s-p3'), [
    'from the one who blocked',
    'from a third',
  ]);
});

void test('a retry is answered once more and passed on to nobody; a stale id never brings earlier words back', () => {
  const g = table();
  const w = world(g);
  for (const seat of ['p1', 'p2', 'p3']) w.connect(seat);
  w.act('p1', { action: 'enterOwnHouse' });
  w.act('p1', { action: 'lockHouse', locked: false });
  const house = g.online!.houses[0].id;
  w.act('p2', { action: 'enterHouse', house });
  const said = w.say('s-p1', 'said once', { id: ID(1) });
  // Player 3 arrives after it. The author's retry of that id is answered
  // and reaches neither the earlier reader again nor the newcomer.
  w.act('p3', { action: 'enterHouse', house });
  const again = w.say('s-p1', 'said once', { id: ID(1) });
  assert.deepEqual(again, said);
  assert.deepEqual(w.got('s-p2'), ['said once']);
  assert.deepEqual(w.got('s-p3'), []);
  // The answer to a retry carries the retry's own words: the table has no
  // others to give.
  assert.equal(w.say('s-p1', 'other words', { id: ID(1) }).text, 'other words');
  assert.deepEqual(w.got('s-p3'), []);
  // Another occupant cannot use an id the author's visit has sent.
  assert.throws(
    () => w.say('s-p2', 'not mine', { id: ID(1) }),
    new RegExp(HOUSE_ID_USED),
  );
  // An id from a visit that ended is no retry: it goes out as the words it
  // carries now, to those inside now.
  w.say('s-p2', 'first visit', { id: ID(2) });
  w.act('p2', { action: 'leaveHouse' });
  w.act('p2', { action: 'enterHouse', house });
  w.say('s-p2', 'second visit', { id: ID(2) });
  assert.deepEqual(w.reads('s-p2'), ['second visit']);
  assert.deepEqual(w.got('s-p3'), ['first visit', 'second visit']);
  // A reader holds an id once, and its first copy stands: the author
  // cannot put other words in its place, so it can still be reported.
  assert.deepEqual(w.reads('s-p3'), ['first visit']);
  // The table slept and remembers no id. A retry then goes out as the
  // message it is, and each reader still holds it once.
  w.say('s-p1', 'kept by readers', { id: ID(3) });
  w.sleep();
  w.say('s-p1', 'kept by readers', { id: ID(3) });
  assert.deepEqual(
    w.reads('s-p3')!.filter((text) => text === 'kept by readers'),
    ['kept by readers'],
  );
  // Without that memory another seat's reuse of an id is passed on, and a
  // reader keeps the first author's message.
  w.sleep();
  w.say('s-p2', 'an imitation', { id: ID(3) });
  assert.equal(w.reads('s-p3')!.includes('an imitation'), false);
  assert.equal(w.reads('s-p3')!.includes('kept by readers'), true);
  // What is remembered is ids and times, for current visits only.
  const relay = new HouseRelay();
  relay.remember('v1', ID(9), 5);
  assert.equal(relay.sentAt('v1', ID(9)), 5);
  assert.equal(relay.sentAt('v2', ID(9)), undefined);
  relay.settle(g);
  assert.equal(relay.sentAt('v1', ID(9)), undefined);
  // Each message is later than the one before, also within one millisecond.
  assert.deepEqual(
    [relay.next(10), relay.next(10), relay.next(9)],
    [10, 11, 12],
  );
  assert.equal(relay.next(50), 50);
});

void test('an undo, the end of Discovery and a lost connection leave every tab blank, and no snapshot holds a word', () => {
  const g = table();
  g.remaining = 600;
  g.deadline = 10_000_000;
  const w = world(g);
  for (const seat of ['host', 'p1', 'p2']) w.connect(seat);
  w.act('p1', { action: 'enterOwnHouse' });
  w.act('p1', { action: 'lockHouse', locked: false });
  const house = g.online!.houses[0].id;
  w.act('p2', { action: 'enterHouse', house });
  w.say('s-p1', 'secret plan');
  const visit = g.online!.visits.p2.id;
  assert.deepEqual(w.reads('s-p2'), ['secret plan']);
  // The Storyteller ends Discovery: no tab shows a house any more.
  w.act('host', { action: 'advance' });
  assert.equal(g.phase, 'discussion');
  assert.equal(w.reads('s-p1'), null);
  assert.equal(w.reads('s-p2'), null);
  // A message written before the end goes nowhere, not into the Square.
  assert.throws(
    () => w.say('s-p2', 'a draft', { visit, channel: houseChannel(house) }),
    /cannot speak/,
  );
  // The undo returns to Discovery with nobody in a house.
  w.act('host', { action: 'undo' });
  assert.equal(g.phase, 'discovery');
  assert.deepEqual(g.online!.visits, {});
  assert.equal(w.reads('s-p2'), null);
  for (const entry of g.history)
    assert.doesNotMatch(entry.before, /secret plan/);
  // Entering again is another house and another visit, blank.
  w.act('p1', { action: 'enterOwnHouse' });
  assert.notEqual(g.online!.houses[0].id, house);
  assert.deepEqual(w.reads('s-p1'), []);
  assert.throws(
    () => w.say('s-p2', 'a draft', { visit, channel: houseChannel(house) }),
    /cannot speak/,
  );
  // Nothing was heard by anyone after the first message.
  assert.deepEqual(w.got('s-p2'), ['secret plan']);
  assert.deepEqual(w.got('s-host'), []);
});

void test('a text frame for a house names the visit it was written in, and a reader takes only copies made for its own visit', () => {
  const frame = {
    type: 'text',
    id: ID(1),
    channel: 'house:h1',
    transcript: 't1',
    text: ' Hello ',
    visit: 'v1',
    // A client cannot name the author, the reader or a proof.
    from: 'host',
    to: 'p2',
    proof: 'ff',
    seq: 1,
    at: 1,
  };
  assert.deepEqual(parseTextSend(frame), {
    channel: 'house:h1',
    transcript: 't1',
    id: ID(1),
    text: 'Hello',
    visit: 'v1',
  });
  for (const visit of [5, null, {}, 'x'.repeat(65)])
    assert.equal('visit' in parseTextSend({ ...frame, visit }), false);
  const message = {
    id: ID(1),
    seq: 7,
    from: 'p1',
    text: 'Hello',
    at: 7,
    visit: 'v2',
    proof: 'ab',
  };
  const delivery: TextDelivery = {
    type: 'text',
    channel: 'house:h1',
    transcript: 't1',
    message,
  };
  assert.deepEqual(parseTextFrame(delivery), delivery);
  for (const bad of [{ visit: 5 }, { proof: 5 }])
    assert.equal(
      parseTextFrame({ ...delivery, message: { ...message, ...bad } }),
      null,
    );
  const open = { channel: 'house:h1', transcript: 't1', visit: 'v2' };
  assert.equal(hearsText(delivery, open), true);
  for (const other of [
    { visit: 'v1' },
    { channel: 'house:h2' },
    { channel: SQUARE },
    { transcript: 't0' },
  ])
    assert.equal(hearsText(delivery, { ...open, ...other }), false);
  // The Village Square names no visit and takes every copy for its game.
  const square: TextDelivery = {
    ...delivery,
    channel: SQUARE,
    message: { id: ID(2), seq: 1, from: 'p1', text: 'Hi', at: 1 },
  };
  assert.equal(hearsText(square, { channel: SQUARE, transcript: 't1' }), true);
  // The first copy of an id stands, whoever uses the id again: another
  // seat, or the author with other words and a later time.
  const held = mergeText([message], [{ ...message, from: 'p3', text: 'x' }]);
  assert.deepEqual(held, [message]);
  const later = { ...message, seq: message.seq + 9, at: message.at + 9 };
  assert.deepEqual(mergeText([message], [{ ...later, text: 'x' }]), [message]);
  // A reported mark belongs to one copy, not to every use of its id.
  assert.notEqual(reportMark(message), reportMark(later));
  const reworded = { ...message, text: 'x' };
  assert.equal(reportMark(message), reportMark(reworded));
});

void test('a delivered copy carries a proof that only the untouched message, its own reader and its own table satisfy', async () => {
  const key = newProofKey();
  assert.match(key, /^[a-f0-9]{64}$/);
  assert.notEqual(newProofKey(), key);
  const covered = {
    transcript: 't1',
    channel: 'house:h1',
    id: ID(1),
    seq: 1_700_000_000_000,
    from: 'p1',
    at: 1_700_000_000_000,
    text: 'What was said',
    visit: 'visit-of-p2',
  };
  const proof = await proveDelivery(key, covered, 'p2');
  const { transcript, channel, ...message } = covered;
  const frame = {
    type: 'text',
    transcript,
    channel,
    message: { ...message, proof },
  };
  assert.equal(await verifyDelivery(key, frame, 'p2'), true);
  // The same proof again is the same answer: nothing is used up or kept.
  assert.equal(await verifyDelivery(key, frame, 'p2'), true);
  // Another reader, another table's key, and any changed field fail.
  assert.equal(await verifyDelivery(key, frame, 'p3'), false);
  assert.equal(await verifyDelivery(key, frame, 'host'), false);
  assert.equal(await verifyDelivery(newProofKey(), frame, 'p2'), false);
  for (const change of [
    { transcript: 't2' },
    { channel: 'house:h2' },
    { channel: SQUARE },
  ])
    assert.equal(
      await verifyDelivery(key, { ...frame, ...change }, 'p2'),
      false,
      JSON.stringify(change),
    );
  for (const change of [
    { id: ID(2) },
    { seq: covered.seq + 1 },
    { from: 'p3' },
    { at: covered.at + 1 },
    { text: 'What was said.' },
    { text: 'what was said' },
    { visit: 'visit-of-p3' },
    { proof: proof.replace(/.$/, (c) => (c === '0' ? '1' : '0')) },
    { proof: proof.slice(2) },
    { proof: '' },
    { proof: undefined },
    { proof: 'not hex' },
  ])
    assert.equal(
      await verifyDelivery(
        key,
        { ...frame, message: { ...frame.message, ...change } },
        'p2',
      ),
      false,
      JSON.stringify(change),
    );
  // Fields cannot be moved into one another to keep the proof.
  assert.equal(
    await verifyDelivery(
      key,
      {
        ...frame,
        message: { ...frame.message, from: 'p', text: '1What was said' },
      },
      'p2',
    ),
    false,
  );
  // The copy made for another reader of the same message proves nothing
  // for this one.
  const other = await proveDelivery(
    key,
    { ...covered, visit: 'visit-of-p3' },
    'p3',
  );
  assert.notEqual(other, proof);
  assert.equal(
    await verifyDelivery(
      key,
      { ...frame, message: { ...frame.message, proof: other } },
      'p2',
    ),
    false,
  );
  // Anything that is not a delivered house message is false, never an error.
  for (const junk of [null, undefined, 'text', 5, {}, { message: {} }, []])
    assert.equal(await verifyDelivery(key, junk, 'p2'), false);
  assert.equal(await verifyDelivery('', frame, 'p2'), false);
  assert.equal(await verifyDelivery(key, frame, ''), false);
  await assert.rejects(proveDelivery('not a key', covered, 'p2'));
});

void test('a table makes its proof key once, keeps it apart from the game, and never makes one for a read', () => {
  const db = new DatabaseSync(':memory:');
  const storage = {
    sql: {
      exec(query: string, ...values: (string | number)[]) {
        const result = db.prepare(query).all(...values);
        return { toArray: () => result };
      },
    },
    transactionSync<T>(fn: () => T) {
      return fn();
    },
  } as unknown as TableStorage;
  const tables = () =>
    db
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all()
      .map((row) => row.name);
  // Reading makes nothing: an empty object stays empty.
  assert.equal(proofKey(storage), null);
  assert.deepEqual(tables(), []);
  const key = proofKey(storage, newProofKey);
  assert.match(key!, /^[a-f0-9]{64}$/);
  // It is the same key from then on, whoever asks and however.
  assert.equal(proofKey(storage), key);
  assert.equal(
    proofKey(storage, () => 'another'),
    key,
  );
  assert.deepEqual(tables(), ['proof_key']);
});

void test('the house pane shows a conversation only on the visit’s own connection, names the house and says nothing is kept', () => {
  const g = table();
  const w = world(g);
  w.connect('p1');
  w.connect('p2');
  w.act('p1', { action: 'enterOwnHouse' });
  w.act('p1', { action: 'lockHouse', locked: false });
  const house = g.online!.houses[0].id;
  w.act('p2', { action: 'enterHouse', house });
  const pane = (seat: string, session?: string, muted = false) =>
    housePane(onlineView(g, actor(seat), 5000)!, seat, session, muted);
  const guest = pane('p2', 's-p2')!;
  assert.equal(guest.visit, g.online!.visits.p2.id);
  assert.equal(guest.house, house);
  assert.equal(guest.words.label, 'Message Player 1’s house');
  assert.equal(guest.words.log, 'Messages in Player 1’s house');
  assert.match(guest.words.send, /this house/);
  assert.equal(
    guest.words.audience,
    'Only the people in this house right now read this. Nothing is kept once you leave, unless someone reports a message: that one message is kept for moderators.',
  );
  assert.match(guest.words.empty, /starts blank/);
  assert.equal(guest.status, undefined);
  // The owner's own house is "your house".
  assert.equal(pane('p1', 's-p1')!.words.label, 'Message your house');
  assert.deepEqual(houseWords('your house').label, 'Message your house');
  // Another tab of the seat, a tab without a connection, a seat outside
  // and a seat whose place is only held show no conversation.
  assert.equal(pane('p2', 'another-tab'), null);
  assert.equal(pane('p2', undefined), null);
  assert.equal(pane('p3', 's-p3'), null);
  endSessions(g, new Set(['s-p1']), 6000);
  assert.ok(g.online!.reserved?.p2);
  assert.equal(pane('p2', 's-p2'), null);
  assert.equal(pane('p2', 'new-p2'), null);
  // Back on a new connection: another visit, so another key.
  execute(
    g,
    actor('p2'),
    { action: 'returnToHouse', was: 's-p2', comms: { session: 'new-p2' } },
    7000,
  );
  const returned = pane('p2', 'new-p2')!;
  assert.notEqual(returned.visit, guest.visit);
  assert.equal(pane('p2', 's-p2'), null);
  // A seat that reads and cannot speak gets the reason, not a composer.
  assert.match(pane('p2', 'new-p2', true)!.status!, /muted for this account/);
  g.online!.restricted = ['p2'];
  assert.match(pane('p2', 'new-p2')!.status!, /restricted your chat/);
  // Leaving Discovery leaves nothing to show.
  g.phase = 'discussion';
  settleOnline(g, 8000);
  assert.equal(pane('p2', 'new-p2'), null);
  assert.equal(pane('p1', 's-p1'), null);
});

void test('house text has no way into storage, logs or the browser’s own stores', () => {
  // The relay at the table object writes nothing but the proof key and
  // sends nothing but frames to the sockets it chose.
  const relay = readFileSync('lib/game/table-object/house-text.ts', 'utf8');
  assert.doesNotMatch(relay, /database\(|this\.(commit|parts|meta|remember)\b/);
  assert.doesNotMatch(relay, /console\.|this\.(pushes|publish|broadcast)\b/);
  assert.doesNotMatch(relay, /storage\.(put|sql)|\.exec\(/);
  // The decisions behind it read who is where and nothing else.
  const rules = readFileSync('lib/game/online/house-text.ts', 'utf8');
  assert.doesNotMatch(rules, /database|storage|console\.|fetch\(/);
  // The Village Square's store is reached only for the channel that keeps.
  const square = readFileSync('lib/game/table-object/square.ts', 'utf8');
  assert.ok(
    square.indexOf('if (!keepsText(request.channel))') <
      square.indexOf('keepSquareText(database()'),
  );
  // On the screen, what was said lives in component state alone.
  for (const file of [
    'components/online/square-chat.tsx',
    'components/online/text-feed.tsx',
    'components/online/village-square.tsx',
    'components/online/status.ts',
    'lib/game/online/text.ts',
  ])
    assert.doesNotMatch(
      readFileSync(file, 'utf8'),
      /sessionStorage|localStorage|indexedDB|caches\.|document\.cookie/,
      file,
    );
});
