// A person's side of voice, with a table that gives places and a room that
// only notes what is asked of it: what reaches the microphone and the ears,
// and when it stops.
import test from 'node:test';
import assert from 'node:assert/strict';
import { VoiceCall, type VoiceTable } from '../lib/voice/call.ts';
import {
  VOICE_UNANSWERED,
  type VoiceAnswer,
  type VoiceRequest,
} from '../lib/voice/frames.ts';
import type { RoomEvents, VoiceRoom } from '../lib/voice/room.ts';

/** Let everything that is ready to go on go on. */
const settled = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

class FakeRoom implements VoiceRoom {
  channel = '';
  speaker = '';
  live = false;
  closed = false;
  /** The microphone is open and sending. */
  mic = false;
  heard: string[] = [];
  volumes: Record<string, number> = {};
  /** Resolves when the device opens; set by a test that wants to wait. */
  device: () => Promise<void> = () => Promise.resolve();
  joins: () => Promise<void> = () => Promise.resolve();
  events: RoomEvents;
  constructor(events: RoomEvents) {
    this.events = events;
  }
  async connect(place: { channel: string; speaker: string }) {
    this.channel = place.channel;
    this.speaker = place.speaker;
    await this.joins();
    this.live = !this.closed;
  }
  hear(speakers: readonly string[]) {
    this.heard = [...speakers];
  }
  volume(speaker: string, level: number) {
    this.volumes[speaker] = level;
  }
  async speak(still: () => boolean) {
    await this.device();
    this.mic = !this.closed && still();
    return this.mic;
  }
  hush() {
    this.mic = false;
  }
  output() {}
  play() {}
  close() {
    this.closed = true;
    this.live = this.mic = false;
    this.heard = [];
  }
}

const SQUARE: VoiceTable = {
  me: 'p1',
  host: false,
  transcript: 't1',
  session: 's1',
  channel: 'square',
  speak: true,
  here: [
    { seat: 'p2', speaker: 'two' },
    { seat: 'p3', speaker: 'three' },
  ],
  blocked: [],
};
const HOUSE: VoiceTable = {
  ...SQUARE,
  channel: 'house:h1',
  visit: 'v1',
  here: [{ seat: 'p4', speaker: 'four' }],
};
const NIGHT: VoiceTable = { ...SQUARE, channel: null, here: [] };

function setup(start: VoiceTable = SQUARE) {
  const rooms: FakeRoom[] = [];
  const asked: VoiceRequest[] = [];
  const timers = new Map<number, () => void>();
  let ids = 0;
  let table = start;
  const world = {
    rooms,
    asked,
    timers,
    /** What the table answers; by default it gives a place that speaks. */
    answer: undefined as
      | ((request: VoiceRequest) => Promise<VoiceAnswer> | VoiceAnswer)
      | undefined,
    /** Rooms made from now on are changed by this first. */
    prepare: (_room: FakeRoom) => {},
  };
  const place = (request: VoiceRequest, speak = true): VoiceAnswer => {
    if (request.leave)
      return { type: 'voice', id: request.id, ok: true, left: true };
    const speaker = `me-${++ids}`;
    return {
      type: 'voice',
      id: request.id,
      ok: true,
      url: 'wss://voice.example.invalid',
      pass: 'pass',
      channel: request.channel,
      speaker,
      speak,
    };
  };
  const call = new VoiceCall({
    transport: {
      ask: async (request) => {
        asked.push(request);
        const answer = await (world.answer?.(request) ?? place(request));
        // The table shows the arrival before it sends the pass.
        if (answer.ok && !answer.left && request.channel !== 'broadcast')
          show({
            ...table,
            here: [
              ...table.here.filter((x) => x.seat !== table.me),
              { seat: table.me, speaker: answer.speaker },
            ],
          });
        return answer;
      },
    },
    open: async (events) => {
      const room = new FakeRoom(events);
      world.prepare(room);
      rooms.push(room);
      return room;
    },
    timers: {
      set: (run, ms) => {
        const id = ++ids;
        timers.set(id, () => run());
        void ms;
        return id;
      },
      clear: (id) => void timers.delete(id as number),
    },
  });
  const show = (next: VoiceTable) => {
    table = next;
    call.update(next);
  };
  show(start);
  return {
    ...world,
    world,
    call,
    place,
    show,
    table: () => table,
    view: () => call.snapshot(),
    room: () => rooms.at(-1)!,
    live: () => rooms.filter((room) => room.live),
    speaking: () => rooms.filter((room) => room.mic).map((x) => x.channel),
    /** Run every timer that is waiting. */
    later: async () => {
      const due = [...timers.values()];
      timers.clear();
      for (const run of due) run();
      await settled();
    },
    joins: () => asked.filter((x) => !x.leave).map((x) => x.channel),
    leaves: () => asked.filter((x) => x.leave).map((x) => x.channel),
  };
}
async function joined(start?: VoiceTable) {
  const t = setup(start);
  t.call.join();
  await settled();
  assert.equal(t.view().state, 'on');
  return t;
}
async function speaking(start?: VoiceTable) {
  const t = await joined(start);
  t.call.setMic(true);
  await settled();
  assert.equal(t.view().mic, 'on');
  return t;
}
/** A promise a test resolves itself. */
function gate() {
  let open!: () => void;
  const wait = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, wait: () => wait };
}

void test('nothing happens before the person joins, and joining starts with the microphone off', async () => {
  const t = setup();
  await settled();
  assert.deepEqual([t.asked, t.rooms], [[], []]);
  t.call.setMic(true);
  assert.equal(t.view().mic, 'off');
  t.call.join();
  assert.equal(t.view().state, 'joining');
  await settled();
  assert.deepEqual(t.joins(), ['square']);
  assert.equal(t.view().mic, 'off');
  assert.deepEqual(t.speaking(), []);
  // Only the ids the table named are received, never the person's own.
  assert.deepEqual(t.room().heard, ['two', 'three']);
});

void test('a move mid-sentence ends the old room at once, before the new one is even asked for', async () => {
  const t = await speaking();
  const square = t.room();
  t.show(HOUSE);
  // Synchronously: no wait lies between the move and the silence.
  assert.equal(square.closed, true);
  assert.equal(square.mic, false);
  assert.deepEqual(t.view().mic, 'off');
  assert.deepEqual(t.joins(), ['square']);
  await settled();
  assert.deepEqual(t.joins(), ['square', 'house:h1']);
  assert.equal(t.room().channel, 'house:h1');
  assert.deepEqual(t.room().heard, ['four']);
  assert.deepEqual(t.speaking(), [], 'the new audience needs its own tap');
  t.call.setMic(true);
  await settled();
  assert.deepEqual(t.speaking(), ['house:h1']);
  // Another visit to the same house is another audience.
  t.show({ ...t.table(), visit: 'v2' });
  assert.deepEqual(t.speaking(), []);
  await settled();
  assert.equal(t.view().state, 'on');
  assert.equal(t.view().mic, 'off');
});

void test('push-to-talk held across a move, and let go before the device opens, says nothing', async () => {
  const t = await joined();
  const device = gate();
  t.room().device = device.wait;
  t.call.setMic(true);
  assert.equal(t.view().mic, 'starting');
  t.call.setMic(false);
  assert.equal(t.view().mic, 'off');
  device.open();
  await settled();
  assert.deepEqual(t.speaking(), []);

  // Pressed again while the first press still waits: only the second counts.
  const slow = gate();
  const room = t.room();
  room.device = slow.wait;
  t.call.setMic(true);
  t.show(HOUSE);
  slow.open();
  await settled();
  assert.equal(room.mic, false);
  assert.equal(t.view().mic, 'off');
  assert.deepEqual(t.speaking(), []);
});

void test('a place the table never answered for is given up when the person leaves', async () => {
  const t = setup();
  t.world.answer = (request) => ({
    type: 'voice',
    id: request.id,
    ok: false,
    error: VOICE_UNANSWERED,
  });
  t.call.join();
  await settled();
  t.call.leave();
  await settled();
  assert.deepEqual(t.leaves(), ['square']);
  // One that was refused was never given.
  t.world.answer = (request) => ({
    type: 'voice',
    id: request.id,
    ok: false,
    error: 'You are not in that conversation.',
  });
  t.call.join();
  await settled();
  t.call.leave();
  await settled();
  assert.deepEqual(t.leaves(), ['square']);
});

void test('deafen stops hearing and speaking; undone, only the hearing comes back', async () => {
  const t = await speaking();
  t.call.setDeaf(true);
  assert.deepEqual(t.room().heard, []);
  assert.deepEqual([t.view().mic, t.speaking()], ['off', []]);
  t.call.setMic(true);
  await settled();
  assert.equal(t.view().mic, 'off', 'no microphone while deafened');
  // Someone who arrives meanwhile is not heard either.
  t.show({
    ...t.table(),
    here: [...t.table().here, { seat: 'p5', speaker: 'five' }],
  });
  assert.deepEqual(t.room().heard, []);
  t.call.setDeaf(false);
  assert.deepEqual(t.room().heard, ['two', 'three', 'five']);
  assert.equal(t.view().mic, 'off');
});

void test('one person can be shut out or turned down, and someone blocked is never heard', async () => {
  const t = await joined({ ...SQUARE, blocked: ['p3'] });
  assert.deepEqual(t.room().heard, ['two']);
  t.call.setVolume('p2', 0.4);
  assert.equal(t.room().volumes.two, 0.4);
  t.call.silence('p2', true);
  assert.deepEqual(t.room().heard, []);
  t.call.silence('p2', false);
  assert.deepEqual(t.room().heard, ['two']);
  // It holds in the next room, by the person and not by their id there.
  t.show({ ...HOUSE, here: [{ seat: 'p2', speaker: 'two-again' }] });
  await settled();
  assert.equal(t.room().volumes['two-again'], 0.4);
  // Blocked while in the room: gone at once.
  t.show({ ...t.table(), blocked: ['p2'] });
  assert.deepEqual(t.room().heard, []);
});

void test('the night and a lost table connection end voice; the return is by itself, with the microphone off', async () => {
  const t = await speaking();
  t.show(NIGHT);
  assert.deepEqual(t.live(), []);
  assert.equal(t.view().state, 'waiting');
  await settled();
  t.show(SQUARE);
  await settled();
  assert.equal(t.view().state, 'on');
  assert.deepEqual(t.speaking(), []);

  t.call.setMic(true);
  await settled();
  t.show({ ...t.table(), session: undefined });
  assert.deepEqual(t.live(), []);
  t.show({ ...SQUARE, session: 's2' });
  await settled();
  assert.equal(t.view().state, 'on');
  assert.equal(t.view().mic, 'off');
});

void test('when the table takes the place back, the sound ends without waiting for the service', async () => {
  const t = await speaking();
  // The Storyteller muted this player: the view has no place for them.
  t.show({ ...SQUARE, speak: false });
  assert.deepEqual([t.live(), t.view().mic], [[], 'off']);
  t.world.answer = (request) => t.place(request, false);
  await t.later();
  assert.equal(t.view().state, 'on');
  assert.equal(t.view().speak, false);
  t.call.setMic(true);
  await settled();
  assert.deepEqual(t.speaking(), []);

  // Lifted: a new pass that may speak, and the microphone still off.
  t.world.answer = undefined;
  t.show({ ...t.table(), speak: true });
  await settled();
  assert.equal(t.view().speak, true);
  assert.equal(t.view().mic, 'off');
  assert.equal(t.live().length, 1);
});

void test('an account that may only listen is not asked for again and again', async () => {
  const t = setup();
  t.world.answer = (request) => t.place(request, false);
  t.call.join();
  await settled();
  t.show(t.table());
  t.show({ ...t.table() });
  await settled();
  assert.deepEqual(t.joins(), ['square']);
  assert.equal(t.view().speak, false);
});

void test('joining on another tab ends voice here and does not fight over the place', async () => {
  const t = await speaking();
  t.show({
    ...SQUARE,
    here: [...SQUARE.here, { seat: 'p1', speaker: 'other-tab' }],
  });
  await settled();
  await t.later();
  assert.equal(t.view().joined, false);
  assert.match(t.view().notice, /another tab or device/);
  assert.deepEqual(t.live(), []);
  assert.deepEqual(t.joins(), ['square']);
});

void test('without the voice service: a few tries, then words, and a tap tries again', async () => {
  const t = setup();
  t.world.answer = (request) => ({
    type: 'voice',
    id: request.id,
    ok: false,
    error: 'Voice is not available right now. You can still write.',
  });
  t.call.join();
  await settled();
  for (let i = 0; i < 5; i++) await t.later();
  assert.equal(t.view().state, 'failed');
  assert.match(t.view().error, /You can still write/);
  assert.equal(t.joins().length, 4);
  assert.deepEqual(t.live(), []);
  t.world.answer = undefined;
  t.call.join();
  await settled();
  assert.equal(t.view().state, 'on');

  // The connection breaks: back with a new place and the microphone off.
  t.call.setMic(true);
  await settled();
  t.room().events.lost();
  assert.deepEqual([t.view().state, t.view().mic], ['joining', 'off']);
  await t.later();
  assert.equal(t.view().state, 'on');
  assert.deepEqual(t.speaking(), []);
  // While the connection is only being mended, nobody is spoken to unseen.
  t.call.setMic(true);
  await settled();
  t.room().events.unsteady();
  assert.deepEqual(t.speaking(), []);
});

void test('a refused or missing microphone says so and leaves the listening alone', async () => {
  const t = await joined();
  for (const [name, words] of [
    ['NotAllowedError', /may not use your microphone/],
    ['NotFoundError', /No microphone was found/],
    ['NotReadableError', /Another app/],
    ['TypeError', /could not be turned on/],
  ] as const) {
    t.room().device = () =>
      Promise.reject(Object.assign(new Error(), { name }));
    t.call.setMic(true);
    await settled();
    assert.equal(t.view().mic, 'off');
    assert.match(t.view().micError, words);
    assert.equal(t.view().state, 'on');
  }
  t.room().device = () => Promise.resolve();
  t.call.setMic(true);
  await settled();
  assert.equal(t.view().micError, '');
  t.room().events.micLost();
  assert.equal(t.view().mic, 'off');
  assert.match(t.view().micError, /disconnected/);
});

void test('leaving gives the place back, also when the answer to joining comes after it', async () => {
  const t = await speaking();
  t.call.leave();
  assert.deepEqual([t.live(), t.view().joined], [[], false]);
  await settled();
  assert.deepEqual(t.leaves(), ['square']);

  const late = setup();
  const answer = gate();
  late.world.answer = async (request) => {
    if (!request.leave) await answer.wait();
    return late.place(request);
  };
  late.call.join();
  await settled();
  late.call.leave();
  answer.open();
  await settled();
  assert.deepEqual(late.live(), []);
  assert.deepEqual(late.leaves(), ['square']);
  // The page closes: the same, and nothing starts after it.
  const gone = await speaking();
  gone.call.stop();
  assert.deepEqual(gone.live(), []);
  gone.call.update(HOUSE);
  gone.call.join();
  await settled();
  assert.deepEqual(gone.live(), []);
});

void test('who is talking and whose microphone is on are told by seat, for this conversation alone', async () => {
  const t = await joined();
  t.room().events.talking(['two', 'someone-else']);
  t.room().events.open(['two', 'three']);
  assert.deepEqual(t.view().talking, ['p2']);
  assert.deepEqual(t.view().open, ['p2', 'p3']);
  t.show(HOUSE);
  assert.deepEqual([t.view().talking, t.view().open], [[], []]);
});

const TELLER: VoiceTable = {
  ...SQUARE,
  me: 'host',
  host: true,
  here: [{ seat: 'p1', speaker: 'one' }],
};

void test('the Storyteller speaks to everyone from a room of its own, with their other microphone off', async () => {
  const t = await speaking(TELLER);
  const own = t.room();
  t.call.setCast(true);
  assert.equal(own.mic, false);
  assert.equal(t.view().casting, 'starting');
  await settled();
  assert.equal(t.view().casting, 'on');
  assert.deepEqual(t.speaking(), ['broadcast']);
  assert.deepEqual(t.room().heard, [], 'nothing comes back');
  assert.equal(own.live, true);
  t.call.setMic(true);
  await settled();
  assert.deepEqual(t.speaking(), ['broadcast']);

  // Let go: silent at once, the place given back, the own microphone off.
  t.call.setCast(false);
  assert.deepEqual([t.speaking(), t.view().casting], [[], 'off']);
  await settled();
  assert.deepEqual(t.leaves(), ['broadcast']);
  assert.equal(own.live, true);
});

void test('a broadcast let go before it began, or pressed twice, never leaves one running', async () => {
  const t = setup(TELLER);
  const answer = gate();
  t.world.answer = async (request) => {
    if (!request.leave) await answer.wait();
    return t.place(request);
  };
  t.call.setCast(true);
  await settled();
  t.call.setCast(false);
  t.call.setCast(true);
  t.call.setCast(false);
  answer.open();
  await settled();
  assert.deepEqual([t.live(), t.speaking()], [[], []]);
  assert.equal(t.asked.at(-1)!.leave, true);
  t.world.answer = undefined;
  t.call.setCast(true);
  await settled();
  assert.deepEqual(t.speaking(), ['broadcast']);
});

void test('a broadcast ends with the service, the table connection, the table’s word and the night, and none starts again alone', async () => {
  const ways: [string, (t: ReturnType<typeof setup>) => void][] = [
    ['service', (t) => t.room().events.lost()],
    ['mending', (t) => t.room().events.unsteady()],
    ['table', (t) => t.show({ ...TELLER, session: undefined })],
    [
      'word',
      (t) => {
        t.show({ ...TELLER, broadcast: t.room().speaker });
        t.show(TELLER);
      },
    ],
    [
      'night',
      (t) => {
        t.show({ ...TELLER, broadcast: t.room().speaker });
        t.show({ ...NIGHT, me: 'host', host: true });
      },
    ],
  ];
  for (const [name, end] of ways) {
    const t = setup(TELLER);
    t.call.setCast(true);
    await settled();
    assert.equal(t.view().casting, 'on', name);
    end(t);
    assert.deepEqual([t.view().casting, t.speaking()], ['off', []], name);
    await settled();
    await t.later();
    assert.deepEqual(t.speaking(), [], name);
  }
  // A player's client has no such control.
  const player = await joined();
  player.call.setCast(true);
  await settled();
  assert.deepEqual(player.joins(), ['square']);
});

void test('a listener hears the broadcast beside their own conversation, and not while deafened or gone', async () => {
  const t = await joined(HOUSE);
  const own = t.room();
  t.show({ ...t.table(), broadcast: 'teller-1' });
  await settled();
  assert.deepEqual(t.joins(), ['house:h1', 'broadcast']);
  assert.deepEqual(t.room().heard, ['teller-1']);
  assert.equal(t.view().hearsCast, true);
  assert.equal(own.live, true);
  t.call.setDeaf(true);
  assert.equal(t.live().length, 1);
  assert.equal(t.view().hearsCast, false);
  t.call.setDeaf(false);
  await settled();
  assert.equal(t.view().hearsCast, true);
  // Another broadcast is another room.
  t.show({ ...t.table(), broadcast: 'teller-2' });
  await settled();
  assert.deepEqual(t.room().heard, ['teller-2']);
  assert.equal(t.live().length, 2);
  t.show({ ...t.table(), broadcast: undefined });
  assert.deepEqual(t.live(), [own]);

  // Someone who never joined voice is not pulled in by a broadcast.
  const silent = setup({ ...SQUARE, broadcast: 'teller-1' });
  await settled();
  assert.deepEqual(silent.asked, []);
});
