// The alarm with a sound file named after its event. The list of files is read
// once per page, so this has a file of its own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeContext, looping, settle, soundFiles, tap } from './fake-audio.ts';

soundFiles.push('timer.alarm.wav');
const { ringAlarm } = await import('../components/hub/alarm.ts');

void test('a file named after the event replaces the app’s own bell and loops', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  tap();
  const stop = ringAlarm();
  await settle();
  await settle();
  // The wait for a slow file is over: nothing is added to the one ringing.
  t.mock.timers.tick(5_000);
  assert.equal(looping().length, 1);
  assert.equal(looping()[0].buffer!.file, true);
  stop();
  assert.equal(looping().length, 0);
});

void test('a file that takes too long leaves the app’s own bell ringing', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const stop = ringAlarm();
  t.mock.timers.tick(500);
  assert.equal(looping().length, 1);
  assert.ok(looping()[0].buffer!.samples);
  stop();
  assert.equal(FakeContext.made.length, 1);
});
