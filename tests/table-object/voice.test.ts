import {
  abortAllDurableObjects,
  runDurableObjectAlarm,
  runInDurableObject,
} from 'cloudflare:test';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { database } from '@/db';
import { forgetFlags, upsertFlag } from '@/lib/flags/flags';
import { LEFT_GAME } from '@/lib/game/table-object/presence';
import type { VoiceDesk } from '@/lib/game/table-object/voice';
import { newOnline, type Actor, type Command } from '@/lib/game/types';
import type { VoiceAnswer } from '@/lib/voice/frames';
import type { VoiceProvider, VoiceRight } from '@/lib/voice/provider';
import { connect, openTable, until, type Table } from './table';

// Voice at the table object, with a voice service that only keeps notes: who
// was given a pass to which room, and whom the table put out of one.

const URL = 'wss://voice.example.invalid';
const VOICE_OFF = 'Voice is not available right now. You can still write.';

async function flag(value: string) {
  await upsertFlag('local', 'online.voice', value, 'test').run();
  forgetFlags();
}
beforeEach(() => flag('on'));
afterEach(() => vi.useRealTimers());

/** A voice service that answers as told and remembers what it was asked. */
function service() {
  const notes = {
    passes: [] as VoiceRight[],
    ended: [] as string[],
    asked: 0,
    /** The service is out of reach. */
    down: false,
    /** It refuses ended passes, as it must. */
    revokes: true,
    /** It takes its time: every request waits for this. */
    slow: Promise.resolve(),
  };
  const answer = async (done: () => void) => {
    await notes.slow;
    if (notes.down) throw new Error('Out of reach.');
    done();
  };
  const provider: VoiceProvider = {
    url: URL,
    pass: async (right) => {
      notes.passes.push(right);
      return `pass:${right.speaker}`;
    },
    end: (_room, speaker) => answer(() => notes.ended.push(speaker)),
    revokes: async () => {
      notes.asked++;
      await notes.slow;
      if (notes.down) throw new Error('Out of reach.');
      return notes.revokes;
    },
  };
  return { notes, provider };
}

type Seat = Awaited<ReturnType<typeof seat>>;
let asked = 0;

/** A connection of a seat, and how it asks for voice. */
async function seat(table: Table, by: Actor) {
  const line = await connect(table, by);
  expect(line.status).toBe(101);
  await until(() => line.frames.some((f) => f.type === 'view'));
  const { transcript } = (await table.stored())!.game.online!;
  const ask = async (channel: string, more: object = {}) => {
    const id = `voice-${++asked}`;
    line.post({ type: 'voice', id, transcript, channel, ...more });
    const frame = await until(() =>
      line.frames.find((f) => f.type === 'voice' && f.id === id),
    );
    return frame as unknown as VoiceAnswer;
  };
  return {
    ...line,
    by,
    ask,
    /** Join and get a place, or fail the test. */
    join: async (channel: string) => {
      const answer = await ask(channel);
      expect(answer).toMatchObject({ ok: true, url: URL, channel });
      return answer as Extract<VoiceAnswer, { pass: string }>;
    },
    act: async (command: Command) => {
      const id = `act-${++asked}`;
      line.send(id, command);
      expect(await line.reply(id)).toMatchObject({ ok: true });
    },
  };
}

/** An Online Play table in Discovery with a voice service of its own. */
async function voiceTable() {
  const table = await openTable('discovery', (game) => {
    game.online = newOnline();
  });
  const { notes, provider } = service();
  const desk = <T>(use: (desk: VoiceDesk) => T) =>
    runInDurableObject(table.stub, (object) =>
      use((object as unknown as { voice: VoiceDesk }).voice),
    );
  const install = () =>
    desk((voice) => {
      voice.provider = provider;
      voice.doubt();
    });
  await install();
  const grants = async () =>
    (await table.stored())!.game.online!.voice?.grants ?? [];
  const owed = async () => (await table.stored())!.meta.voiceEnds ?? [];
  return { table, notes, install, desk, grants, owed };
}
/** The voice part of a seat's newest view. */
const sees = (line: Seat) =>
  (
    line.frames.findLast((f) => f.type === 'view')!.data as {
      online: { voice: { here: { seat: string; speaker: string }[] } };
    }
  ).online.voice;

test('a seat joins the Square: everyone there sees it before its pass leaves, and the pass is its own', async () => {
  const { table, notes, grants } = await voiceTable();
  const [first, second] = [
    await seat(table, table.first),
    await seat(table, table.second),
  ];
  const place = await first.join('square');
  expect(place.speak).toBe(true);
  const [grant] = await grants();
  expect(notes.passes).toEqual([
    { room: grant.room, speaker: place.speaker, publish: true, listen: true },
  ]);
  expect(place.pass).toBe(`pass:${place.speaker}`);
  // On the wire, the view that shows the arrival comes before the pass.
  const shown = first.frames.findIndex(
    (f) => f.type === 'view' && JSON.stringify(f.data).includes(place.speaker),
  );
  expect(shown).toBeGreaterThan(-1);
  expect(first.frames.findIndex((f) => f.type === 'voice')).toBeGreaterThan(
    shown,
  );
  await until(() => sees(second).here.length === 1);
  expect(sees(second).here).toEqual([
    { seat: table.first.id, speaker: place.speaker },
  ]);
  // The pass and the address went to the connection that asked, alone; no
  // room id is in any view.
  const told = JSON.stringify(second.frames);
  expect(told).not.toContain(place.pass);
  expect(told + JSON.stringify(first.frames)).not.toContain(grant.room);
});

test('no pass without the switch, the service, a live game or a seat', async () => {
  const { table, notes, desk, install, grants } = await voiceTable();
  const first = await seat(table, table.first);

  await flag('off');
  expect(await first.ask('square')).toMatchObject({
    ok: false,
    error: VOICE_OFF,
  });
  await flag('on');

  notes.revokes = false;
  expect(await first.ask('square')).toMatchObject({ error: VOICE_OFF });
  // The answer is kept for a while, so a crowd asks the service once.
  expect(await first.ask('square')).toMatchObject({ error: VOICE_OFF });
  expect(notes.asked).toBe(1);

  notes.revokes = true;
  await desk((voice) => {
    voice.provider = null;
  });
  expect(await first.ask('square')).toMatchObject({ error: VOICE_OFF });
  await install();
  expect(await first.ask('square', { transcript: 'another' })).toMatchObject({
    ok: false,
    error: 'That conversation belongs to an earlier game.',
  });
  expect(await first.ask('house:nowhere')).toMatchObject({
    ok: false,
    error: 'You are not in that conversation.',
  });
  expect(notes.passes).toEqual([]);
  expect(await grants()).toEqual([]);

  first.post({ type: 'voice', id: 'broken' });
  await until(() => first.closed());
  expect(first.closed()).toMatchObject({ code: 1008 });
});

test('going into a house ends the voice of the Square at once, at the service too', async () => {
  const { table, notes, grants, owed } = await voiceTable();
  const [first, second] = [
    await seat(table, table.first),
    await seat(table, table.second),
  ];
  const before = await first.join('square');
  await second.join('square');
  await first.act({ action: 'enterOwnHouse' });
  await until(() => notes.ended.length === 1);
  expect(notes.ended).toEqual([before.speaker]);
  expect((await grants()).map((x) => x.seat)).toEqual([table.second.id]);
  await until(async () => !(await owed()).length);

  // The house is another room, asked for on purpose, and the Square is shut.
  const house = (await table.stored())!.game.online!.houses.find(
    (h) => h.owner === table.first.id,
  )!;
  expect(await first.ask('square')).toMatchObject({ ok: false });
  const inside = await first.join(`house:${house.id}`);
  const [square, own] = await grants();
  expect(own.room).not.toBe(square.room);
  expect(inside.speaker).not.toBe(before.speaker);
  expect(await second.ask(`house:${house.id}`)).toMatchObject({ ok: false });

  // Leaving it ends that place too.
  await first.act({ action: 'leaveHouse' });
  await until(() => notes.ended.length === 2);
  expect(notes.ended).toEqual([before.speaker, inside.speaker]);
});

test('a lost connection loses its place in voice, and a second tab takes it over', async () => {
  const { table, notes, grants } = await voiceTable();
  const first = await seat(table, table.first);
  const other = await seat(table, table.second);
  await other.join('square');
  const before = await first.join('square');
  const tab = await seat(table, table.first);
  const after = await tab.join('square');
  await until(() => notes.ended.length === 1);
  expect(notes.ended).toEqual([before.speaker]);
  // The first tab may not give up what is the second one's.
  expect(await first.ask('square', { leave: true })).toMatchObject({
    left: true,
  });
  expect(await grants()).toHaveLength(2);
  tab.hangUp();
  await until(() => notes.ended.length === 2);
  expect(notes.ended).toEqual([before.speaker, after.speaker]);
  expect((await grants()).map((x) => x.seat)).toEqual([table.second.id]);
});

test('a connection that closes while the service is asked gets no place in voice', async () => {
  const { table, notes, desk, grants } = await voiceTable();
  const first = await seat(table, table.first);
  let answer!: () => void;
  notes.slow = new Promise((resolve) => {
    answer = resolve;
  });
  const { transcript } = (await table.stored())!.game.online!;
  first.post({ type: 'voice', id: 'late', transcript, channel: 'square' });
  await until(() => notes.asked === 1);
  first.hangUp();
  await until(() =>
    runInDurableObject(table.stub, (_, state) => !state.getWebSockets().length),
  );
  answer();
  await desk((voice) => voice.ready());
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(await grants()).toEqual([]);
  expect(notes.passes).toEqual([]);
});

test('while the service keeps a request waiting, the table sleeps instead of asking again', async () => {
  const { table, notes, owed } = await voiceTable();
  const first = await seat(table, table.first);
  await first.join('square');
  let answer!: () => void;
  notes.slow = new Promise((resolve) => {
    answer = resolve;
  });
  notes.down = true;
  await first.ask('square', { leave: true });
  /** How long the table sleeps, once nothing else is left to write. */
  const sleeps = () =>
    runInDurableObject(table.stub, async (_, state) =>
      Math.round(((await state.storage.getAlarm())! - Date.now()) / 1000),
    );
  await until(async () => (await sleeps()) > 10);
  // An alarm for anything else changes nothing about that.
  await runDurableObjectAlarm(table.stub);
  expect(await sleeps()).toBeGreaterThan(10);
  expect((await owed())[0].tries).toBe(0);
  // The try is over, and the next one is soon.
  answer();
  await until(async () => (await owed())[0].tries === 1);
  expect(await sleeps()).toBeLessThanOrEqual(2);
});

test('a seat that was taken back, and an account that may not communicate, are put out of voice', async () => {
  const { table, notes, grants } = await voiceTable();
  const [first, second] = [
    await seat(table, table.first),
    await seat(table, table.second),
  ];
  const removed = await first.join('square');
  const muted = await second.join('square');
  await database()
    .prepare('DELETE FROM members WHERE token_hash=?')
    .bind(table.first.credentialHash)
    .run();
  await table.stub.notify(table.code);
  await until(() => notes.ended.length === 1);
  expect(notes.ended).toEqual([removed.speaker]);

  const db = database();
  await db.batch([
    db
      .prepare(
        'INSERT INTO accounts(id,name,email,created,muted_until) VALUES (?,?,?,0,?)',
      )
      .bind('quiet', 'Quiet', 'quiet@example.invalid', Date.now() + 1e9),
    db
      .prepare(
        'INSERT INTO account_seats(id,account,code,player,host) VALUES (?,?,?,?,0)',
      )
      .bind('quiet-seat', 'quiet', table.code, table.second.id),
  ]);
  await table.stub.notify(table.code);
  await until(() => notes.ended.length === 2);
  expect(notes.ended).toEqual([removed.speaker, muted.speaker]);
  expect(await grants()).toEqual([]);
  // The account may come back to listen. Its pass cannot carry its voice.
  const listener = await second.join('square');
  expect(listener.speak).toBe(false);
  expect(listener.speaker).not.toBe(muted.speaker);
  expect(notes.passes.at(-1)).toMatchObject({ publish: false, listen: true });
});

test('the Square’s voice lasts the day, and Night ends it for everyone', async () => {
  const { table, notes, grants } = await voiceTable();
  const first = await seat(table, table.first);
  const host = await seat(table, table.host);
  await first.join('square');
  await host.join('square');
  const before = await grants();
  const step = (action: string, phase: string) =>
    table.act(table.host, { action, phaseToken: `1:1:${phase}` });
  for (const phase of ['discovery', 'discussion', 'nomination'])
    await step('advance', phase);
  await step('noExecution', 'dayReview');
  expect(await grants()).toEqual(before);
  await step('finishDay', 'dayReview');
  expect((await table.stored())!.game.phase).toBe('night');
  await until(() => notes.ended.length === 2);
  expect(notes.ended).toEqual(before.map((x) => x.speaker));
  expect(await grants()).toEqual([]);
  for (const line of [first, host])
    expect(await line.ask('square')).toMatchObject({
      ok: false,
      error: 'You are not in that conversation.',
    });
});

test('an end the service does not confirm is kept, tried again, and moves the others out', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
  const { table, notes, install, grants, owed } = await voiceTable();
  const [first, second] = [
    await seat(table, table.first),
    await seat(table, table.second),
  ];
  const lost = await first.join('square');
  await second.join('square');
  const [{ room }] = await grants();
  notes.down = true;
  await first.ask('square', { leave: true });
  await until(async () => (await owed())[0]?.tries === 1);
  expect(await owed()).toMatchObject([{ room, speaker: lost.speaker }]);
  const [{ speaker: other }] = await grants();
  // Nobody new comes in while the service cannot end a right.
  expect(await first.ask('square')).toMatchObject({ error: VOICE_OFF });

  // A second failed try, and the others leave the room the lost speaker may
  // still be in.
  vi.setSystemTime(Date.now() + 5_000);
  await runDurableObjectAlarm(table.stub);
  await until(async () => !(await grants()).length);

  // The object is put out of memory, and still owes both their ends.
  await abortAllDurableObjects();
  await install();
  notes.down = false;
  vi.setSystemTime(Date.now() + 120_000);
  await runDurableObjectAlarm(table.stub);
  await until(async () => !(await owed()).length);
  expect(notes.ended.toSorted()).toEqual([lost.speaker, other].toSorted());
  const back = await seat(table, table.second);
  await back.join('square');
  expect((await grants())[0].room).not.toBe(room);
});

test('voice that is switched off for good is silent at once, and play goes on', async () => {
  const { table, notes, grants } = await voiceTable();
  const first = await seat(table, table.first);
  const { speaker } = await first.join('square');
  await flag('kill');
  await table.stub.notify(table.code);
  await until(() => notes.ended.length === 1);
  expect(notes.ended).toEqual([speaker]);
  expect(await grants()).toEqual([]);
  expect((await table.stored())!.game.online).toBeTruthy();
  expect(await first.ask('square')).toMatchObject({ error: VOICE_OFF });
  await first.act({ action: 'enterOwnHouse' });
});

test('a table that is deleted ends the voice it still owes an end', async () => {
  const { table, notes } = await voiceTable();
  const first = await seat(table, table.first);
  const { speaker } = await first.join('square');
  // The last page goes while the voice service cannot be reached.
  notes.down = true;
  first.hangUp();
  await until(async () => !(await table.mark()).held);
  expect(notes.ended).toEqual([]);
  notes.down = false;
  vi.useFakeTimers({
    toFake: ['Date'],
    now: (await table.mark()).at + LEFT_GAME,
  });
  await runDurableObjectAlarm(table.stub);
  expect(await table.stored()).toBeNull();
  await until(() => notes.ended.length === 1);
  expect(notes.ended).toEqual([speaker]);
});
