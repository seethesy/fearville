// The alarm at 0:00: which devices ring, the bell the app makes itself, and
// the player that rings it whatever the sound settings say.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FakeContext,
  FakeMedia,
  looping,
  loops,
  page,
  session,
  settle,
  tap,
  vibrations,
} from './fake-audio.ts';
import { defaultPreferences } from '../lib/accounts/preferences.ts';
import { ALARM_BEAT_MS, alarmBell, alarmDeadline } from '../lib/sound/alarm.ts';

const { setAudioPreferences } = await import('../components/hub/audio.ts');
const { pageMusic } = await import('../components/hub/music.ts');
const { ringAlarm } = await import('../components/hub/alarm.ts');
const { allowHaptics } = await import('../lib/native/bridge.ts');

const table = {
  host: false,
  observer: false,
  sandbox: false,
  online: null,
  automatic: null,
  phase: 'discussion',
  deadline: 5_000,
};

void test('only a player’s phone at a table in one room with a Storyteller rings, in each timed phase of the day', () => {
  for (const phase of [
    'discovery',
    'discussion',
    'nomination',
    'defense',
    'voting',
  ])
    assert.equal(alarmDeadline({ ...table, phase }), 5_000, phase);
  for (const [why, over] of Object.entries({
    'the Storyteller': { host: true },
    'an admin watching': { observer: true },
    'a Sandbox': { sandbox: true },
    'Online Play': { online: {} },
    'a table that runs itself': { automatic: {} },
    'the night': { phase: 'night' },
    'the end of the day': { phase: 'execution' },
    'the lobby': { phase: 'lobby' },
    'the end of the game': { phase: 'ended' },
    'a paused or missing timer': { deadline: null },
  }))
    assert.equal(alarmDeadline({ ...table, ...over }), null, why);
});

void test('the bell is loud, has two tones and loops without a step', () => {
  for (const rate of [44_100, 48_000, 22_050]) {
    const bell = alarmBell(rate);
    assert.equal(bell.length, (rate * ALARM_BEAT_MS) / 1000);
    let peak = 0,
      power = 0,
      step = 0;
    for (let i = 0; i < bell.length; i++) {
      peak = Math.max(peak, Math.abs(bell[i]));
      power += bell[i] ** 2;
      if (i) step = Math.max(step, Math.abs(bell[i] - bell[i - 1]));
    }
    assert.ok(peak <= 1 && peak > 0.95, `peak ${peak}`);
    assert.ok(Math.sqrt(power / bell.length) > 0.5, 'loud throughout');
    assert.ok(Math.abs(bell[0] - bell.at(-1)!) <= step, 'no step at the seam');
    const hundredth = Math.floor(rate / 100);
    for (let i = 0; i + hundredth <= bell.length; i += hundredth)
      assert.ok(
        bell.slice(i, i + hundredth).some((s) => Math.abs(s) > 0.5),
        `quiet at sample ${i}`,
      );
    // How often the wave rises through nothing tells the higher tone.
    const rises = (from: number, to: number) => {
      let count = 0;
      for (let i = from + 1; i < to; i++)
        if (bell[i - 1] < 0 && bell[i] >= 0) count++;
      return count;
    };
    const half = Math.floor(bell.length / 2);
    assert.ok(rises(half, bell.length) > rises(0, half));
  }
});

void test('a phone that was not tapped rings from the first tap, at full volume with every sound muted and the page hidden, until it is stopped', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  setAudioPreferences({
    ...defaultPreferences,
    sfx: 0,
    music: 0,
    sfxMuted: true,
    musicMuted: true,
    muteInBackground: true,
  });
  const stop = ringAlarm();
  assert.equal(FakeContext.made.length, 0, 'the browser allows no sound yet');
  assert.equal(vibrations.length, 0);
  tap();
  assert.equal(looping().length, 1);
  assert.equal(looping()[0].level!.value, 1);
  assert.ok(looping()[0].buffer!.samples, 'the app’s own bell');
  assert.equal(session.type, 'playback', 'the silent switch does not hush it');

  // Two minutes, with a tap, a change of settings and a hidden page.
  page.hidden = true;
  page.dispatchEvent(new Event('visibilitychange'));
  setAudioPreferences({ ...defaultPreferences, sfx: 0, music: 0 });
  tap();
  t.mock.timers.tick(120_000);
  page.hidden = false;
  assert.equal(looping().length, 1);
  assert.equal(loops().length, 1, 'one bell that never starts again');
  assert.equal(vibrations.length, 120_000 / ALARM_BEAT_MS, 'one a beat');

  stop();
  assert.equal(looping().length, 0);
  assert.ok(loops()[0].stopAt! < 0.1, 'it stops at once');
  assert.equal(session.type, 'auto');
  t.mock.timers.tick(5_000);
  assert.equal(vibrations.length, 240, 'and the phone lies still');
});

void test('a context the system stopped is asked to run again while the alarm rings', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const stop = ringAlarm();
  const [context] = FakeContext.made;
  context.state = 'interrupted';
  t.mock.timers.tick(ALARM_BEAT_MS);
  assert.equal(context.state, 'running');
  stop();
});

void test('with Vibration off the alarm sounds and does not vibrate', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  allowHaptics(false);
  const before = vibrations.length;
  const stop = ringAlarm();
  t.mock.timers.tick(3_000);
  assert.equal(looping().length, 1);
  assert.equal(vibrations.length, before);
  stop();
  allowHaptics(true);
});

void test('the music pauses under the alarm and goes on after it, silenced by the switch again', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  setAudioPreferences({ ...defaultPreferences, music: 60 });
  pageMusic('plays');
  await settle();
  const track = FakeMedia.all.find((m) => m.src === 'blob:track' && !m.paused)!;
  assert.ok(track, 'music plays');
  track.currentTime = 40;
  assert.equal(session.type, 'ambient');

  const stop = ringAlarm();
  t.mock.timers.tick(400);
  assert.equal(track.paused, true);
  // A tap while it rings neither starts the music nor quiets the alarm.
  tap();
  t.mock.timers.tick(400);
  assert.equal(track.paused, true);
  assert.equal(session.type, 'playback');

  stop();
  assert.equal(track.paused, false);
  assert.equal(track.currentTime, 40);
  assert.equal(session.type, 'ambient');
  pageMusic('silent');
  t.mock.timers.tick(300);
  assert.equal(session.type, 'auto');
});
