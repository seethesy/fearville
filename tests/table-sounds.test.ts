// The table's event sounds: which device is the table's speaker, which
// sounds a newly seen view asks for, and which private arrivals only
// vibrate. Everything is read from the device's own view.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execute } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { buildFixture } from '../lib/staging/fixtures.ts';
import { isTableSpeaker } from '../lib/sound/speaker.ts';
import { strokeAt, type DeathMoment } from '../app/table/page/moment-keys.ts';
import {
  actionSound,
  countdownSound,
  deathSounds,
  privateArrival,
  shownDeadline,
  tableChangeSounds,
  titleSound,
} from '../app/table/page/sound-keys.ts';

const host = { id: 'host', host: true };
const NOW = Date.now();
const seatOf = (id: string) => ({ id, host: false });

void test('the Storyteller’s device is the table’s speaker; a player’s phone and an observer are not', () => {
  const g = buildFixture('discussion', NOW);
  assert.equal(isTableSpeaker(view(g, host, 1, NOW)), true);
  assert.equal(isTableSpeaker(view(g, seatOf(g.players[0].id), 1, NOW)), false);
  assert.equal(isTableSpeaker({ host: true, observer: true }), false);
  assert.equal(isTableSpeaker(null), false);
});

void test('a day phase change asks for the phase cue once, named by its event', () => {
  const g = buildFixture('discussion', NOW);
  const before = view(g, host, 1, NOW);
  execute(g, host, { action: 'advance' }, NOW + 1);
  const after = view(g, host, 2, NOW + 1);
  const sounds = tableChangeSounds(before, after);
  assert.equal(sounds.length, 1);
  assert.equal(sounds[0].event, 'phase.change');
  assert.ok(sounds[0].occurrence?.includes(g.code));
  // The same view seen again asks for nothing.
  assert.deepEqual(tableChangeSounds(after, after), []);
});

void test('nightfall and dawn are left to their change of sky', () => {
  const day = buildFixture('day-review', NOW);
  const before = view(day, host, 1, NOW);
  const after = {
    ...before,
    phase: 'night' as const,
    night: before.night + 1,
  };
  assert.equal(
    tableChangeSounds(before, after).some((s) => s.event === 'phase.change'),
    false,
  );
  assert.equal(
    titleSound({ key: 'n1', kind: 'night', number: 1 }),
    'game.start',
  );
  assert.equal(
    titleSound({ key: 'n2', kind: 'night', number: 2 }),
    'night.start',
  );
  assert.equal(
    titleSound({ key: 'd2', kind: 'dawn', number: 2 }),
    'dawn.announce',
  );
});

void test('each change in the public votes asks for one vote sound, and the published tally for its result', () => {
  const g = buildFixture('voting', NOW);
  // A device holds a copy of each view, as it arrives over the network.
  const before = structuredClone(view(g, host, 1, NOW));
  const voters = before.active!.eligible.filter(
    (id) => !Object.hasOwn(before.active!.votes, id),
  );
  assert.ok(voters.length >= 2);
  execute(g, seatOf(voters[0]), { action: 'vote', yes: null }, NOW + 1);
  execute(g, seatOf(voters[1]), { action: 'vote', yes: false }, NOW + 2);
  const after = view(g, host, 2, NOW + 2);
  assert.deepEqual(
    tableChangeSounds(before, after).map((s) => s.event),
    ['vote.cast.public'],
  );
  // The tally is published as a new ballot.
  const closed = {
    ...after,
    active: null,
    ballots: [
      ...after.ballots,
      { ...after.ballots[0], id: 'closed-ballot' } as (typeof after.ballots)[0],
    ],
  };
  const result = tableChangeSounds(after, closed).find(
    (s) => s.event === 'ballot.result',
  );
  assert.ok(result?.occurrence?.endsWith(':closed-ballot'));
});

void test('a public declaration asks for its cue; other table messages do not', () => {
  const g = buildFixture('discussion', NOW);
  const before = view(g, host, 1, NOW);
  const message = (id: string, text: string) => ({
    id,
    from: 'host',
    to: 'all',
    text,
    at: NOW,
    kind: 'info' as const,
  });
  const declared = {
    ...before,
    messages: [
      ...before.messages,
      message('m1', 'The Polestar declares that Ana can’t be executed today.'),
    ],
  };
  assert.deepEqual(
    tableChangeSounds(before, declared).map((s) => s.event),
    ['declaration.publish'],
  );
  const plain = {
    ...before,
    messages: [...before.messages, message('m2', 'The day ends early.')],
  };
  assert.deepEqual(tableChangeSounds(before, plain), []);
});

void test('a private message vibrates its recipient only, and the sender’s own message does not', () => {
  const g = buildFixture('discussion', NOW);
  const [a, b] = g.players;
  const seenBy = (id: string) => view(g, seatOf(id), 1, NOW);
  const beforeA = seenBy(a.id),
    beforeB = seenBy(b.id),
    beforeHost = view(g, host, 1, NOW);
  execute(g, host, { action: 'chat', to: a.id, text: 'Psst.' }, NOW + 1);
  assert.equal(privateArrival(beforeA, seenBy(a.id)), true);
  // Another player's view never holds the message, so nothing arrives.
  assert.equal(privateArrival(beforeB, seenBy(b.id)), false);
  // The Storyteller sent it.
  assert.equal(privateArrival(beforeHost, view(g, host, 2, NOW + 1)), false);

  const hostBefore = view(g, host, 2, NOW + 1);
  execute(g, seatOf(b.id), { action: 'chat', text: 'A question.' }, NOW + 2);
  assert.equal(privateArrival(hostBefore, view(g, host, 3, NOW + 2)), true);
});

void test('a night prompt vibrates the player, and a night choice arriving vibrates the Storyteller', () => {
  const g = buildFixture('discussion', NOW);
  const seat = view(g, seatOf(g.players[0].id), 1, NOW);
  const prompt = {
    ...seat,
    nightChoice: { task: 'seer:1', round: 1 } as unknown as NonNullable<
      typeof seat.nightChoice
    >,
  };
  assert.equal(privateArrival(seat, prompt), true);
  assert.equal(privateArrival(prompt, prompt), false);

  const st = view(g, host, 1, NOW);
  const waiting = {
    ...st,
    nightConfirmation: { choice: null } as unknown as NonNullable<
      typeof st.nightConfirmation
    >,
  };
  const arrived = {
    ...st,
    nightConfirmation: { choice: { id: 'c1' } } as unknown as NonNullable<
      typeof st.nightConfirmation
    >,
  };
  assert.equal(privateArrival(waiting, arrived), true);
  assert.equal(privateArrival(arrived, arrived), false);
});

void test('the timer warns once on crossing into its last 10 seconds and sounds once at zero', () => {
  const at = { deadline: 50_000 };
  assert.deepEqual(
    countdownSound({ ...at, seconds: 11 }, { ...at, seconds: 10 }, 'ABCDEF'),
    { event: 'timer.warning', occurrence: 'ABCDEF:50000' },
  );
  assert.equal(
    countdownSound({ ...at, seconds: 10 }, { ...at, seconds: 9 }, 'ABCDEF'),
    null,
  );
  assert.equal(
    countdownSound({ ...at, seconds: 1 }, { ...at, seconds: 0 }, 'ABCDEF')
      ?.event,
    'timer.expire',
  );
  // First seen inside its last seconds (a reload), or a new countdown: none.
  assert.equal(countdownSound(null, { ...at, seconds: 8 }, 'ABCDEF'), null);
  assert.equal(
    countdownSound(
      { deadline: 1, seconds: 30 },
      { ...at, seconds: 9 },
      'ABCDEF',
    ),
    null,
  );
  // A paused timer has no running deadline.
  assert.equal(
    countdownSound(
      { deadline: null, seconds: 0 },
      { deadline: null, seconds: 0 },
      'ABCDEF',
    ),
    null,
  );
  assert.equal(shownDeadline({ deadline: 9, nightChoiceDeadline: 20 }, 10), 20);
  assert.equal(shownDeadline({ deadline: 9, nightChoiceDeadline: 5 }, 10), 9);
});

void test('a death announcement plays its cue at once, a lighter slam on each further death’s stroke and the sound of every stroke', () => {
  const dawn: DeathMoment = {
    key: 'death:dawn-1',
    kind: 'dawn',
    number: 1,
    players: [
      { id: 'a', name: 'Ana' },
      { id: 'b', name: 'Ben' },
    ],
  };
  const heard = (moment: DeathMoment) =>
    deathSounds(moment, strokeAt).map(({ event, at }) => [event, at]);
  assert.deepEqual(heard(dawn), [
    ['death.public', 0],
    ['death.stroke', 1800],
    ['death.stroke', 1980],
    ['death.public.second', 2320],
    ['death.stroke', 2320],
    ['death.stroke', 2500],
  ]);
  // Each plays once for its event.
  const keys = deathSounds(dawn, strokeAt).map((s) => s.event + s.occurrence);
  assert.equal(new Set(keys).size, keys.length);
  const one = [
    ['death.public', 0],
    ['death.stroke', 1800],
    ['death.stroke', 1980],
  ];
  const single = { ...dawn, players: [dawn.players[0]] };
  assert.deepEqual(heard({ ...single, kind: 'execution' }), one);
  // Only a declared kill has the shot, on the first stroke.
  assert.deepEqual(heard({ ...single, kind: 'declaration' }), [
    ...one,
    ['vigilante.shot', 1800],
  ]);
});

void test('the plank sounds when it lands on a picture, and not when it lifts', () => {
  const before = view(buildFixture('voting', NOW), host, 1, NOW);
  const active = before.active!;
  const all = {
    ...before,
    active: {
      ...active,
      votes: Object.fromEntries(active.eligible.map((id) => [id, true])),
    },
  };
  const slams = (a: typeof before, b: typeof before) =>
    tableChangeSounds(a, b).filter((s) => s.event === 'plank.slam').length;
  assert.equal(slams(before, all), 1);
  assert.equal(slams(all, all), 0);
  assert.equal(slams(all, before), 0);
});

void test('the Storyteller’s own controls have their own sounds', () => {
  const st = { host: true, phase: 'discussion' as const };
  assert.equal(actionSound('pause', st), 'host.timer.pause');
  assert.equal(actionSound('extend', st), 'host.timer.pause');
  assert.equal(actionSound('night', st), 'host.task.resolve');
  assert.equal(actionSound('nightSkip', st), 'host.task.resolve');
  assert.equal(actionSound('assignRole', st), 'host.role.assign');
  assert.equal(actionSound('setPlayerStatus', st), 'host.override');
});

void test('a player’s own accepted press is a tap, their own vote has its own sound, and nothing sounds from a player at night', () => {
  const day = { host: false, phase: 'voting' as const };
  assert.equal(actionSound('vote', day), 'vote.cast.self');
  assert.equal(actionSound('nominate', day), 'ui.tap');
  assert.equal(actionSound('nominate', { ...day, phase: 'night' }), null);
  // The Storyteller's other presses are taps on their own device.
  assert.equal(
    actionSound('advance', { host: true, phase: 'discussion' }),
    'ui.tap',
  );
});
