import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import {
  RETRY_DELAYS,
  SAVE_DELAY,
  soundSaver,
  type SaveResult,
} from '../components/hub/sound-saver.ts';
import type { SoundSettings } from '../lib/accounts/preferences.ts';

const at = (music: number): SoundSettings => ({
  music,
  sfx: 60,
  musicMuted: false,
  sfxMuted: false,
});
const settle = () => new Promise((resolve) => setImmediate(resolve));

/** A saver whose requests are listed and answered by the test. */
function open(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const sent: number[] = [];
  const answers: ((result: SaveResult) => void)[] = [];
  const saver = soundSaver((sound) => {
    sent.push(sound.music);
    return new Promise((resolve) => answers.push(resolve));
  });
  const wait = async (ms: number) => {
    t.mock.timers.tick(ms);
    await settle();
  };
  const answer = async (result: SaveResult) => {
    answers.shift()!(result);
    await settle();
  };
  return { saver, sent, wait, answer };
}

void test('a drag is one save, once the slider rests', async (t) => {
  const { saver, sent, wait } = open(t);
  saver.loaded('a', true, saver.version());
  for (const music of [41, 45, 52]) {
    saver.change(at(music));
    await wait(SAVE_DELAY / 2);
  }
  assert.deepEqual(sent, []);
  await wait(SAVE_DELAY);
  assert.deepEqual(sent, [52]);
  await wait(60_000);
  assert.deepEqual(sent, [52]);
});

void test('leaving the page sends the change at once, and only once', async (t) => {
  const { saver, sent, wait, answer } = open(t);
  saver.loaded('a', true, saver.version());
  saver.change(at(20));
  saver.flush();
  saver.flush();
  assert.deepEqual(sent, [20]);
  await answer('saved');
  await wait(SAVE_DELAY);
  saver.flush();
  assert.deepEqual(sent, [20]);
  // Also while an earlier save is still under way.
  saver.change(at(30));
  await wait(SAVE_DELAY);
  saver.change(at(35));
  saver.flush();
  assert.deepEqual(sent, [20, 30, 35]);
});

void test('loaded settings do not undo a newer change', async (t) => {
  const { saver, wait, answer } = open(t);
  saver.loaded('a', true, saver.version());
  assert.equal(saver.loaded('a', true, saver.version()), false);

  const before = saver.version();
  saver.change(at(20));
  assert.equal(saver.loaded('a', true, saver.version()), true, 'unsaved');
  await wait(SAVE_DELAY);
  assert.equal(saver.loaded('a', true, saver.version()), true, 'under way');
  const during = saver.version();
  await answer('saved');
  assert.equal(saver.loaded('a', true, before), true, 'read before it');
  assert.equal(saver.loaded('a', true, during), true, 'read during the save');
  assert.equal(saver.loaded('a', true, saver.version()), false);
});

void test('a change belongs to the account it was made on', async (t) => {
  const { saver, sent, wait } = open(t);
  // Before the first load it waits to learn whose it is.
  saver.change(at(20));
  await wait(SAVE_DELAY);
  assert.deepEqual(sent, []);
  assert.equal(saver.loaded('a', true, 0), true);
  await wait(SAVE_DELAY);
  assert.deepEqual(sent, [20]);

  saver.change(at(30));
  assert.equal(saver.loaded('b', true, saver.version()), false);
  await wait(SAVE_DELAY);
  assert.deepEqual(sent, [20]);
});

void test('a guest and an account that takes no writes send nothing', async (t) => {
  const { saver, sent, wait } = open(t);
  for (const id of [null, 'viewed']) {
    saver.loaded(id, false, saver.version());
    saver.change(at(20));
    saver.flush();
    await wait(60_000);
  }
  assert.deepEqual(sent, []);
});

void test('a change nothing can save holds for the document, for that account', (t) => {
  const { saver } = open(t);
  saver.loaded('viewed', false, saver.version());
  assert.equal(saver.loaded('viewed', false, saver.version()), false);
  saver.change(at(20));
  assert.equal(saver.loaded('viewed', false, saver.version()), true);
  assert.equal(saver.loaded('other', false, saver.version()), false);
  assert.equal(saver.loaded('other', false, saver.version()), false);
});

void test('a failed save is tried again a few times; a refused one never', async (t) => {
  const { saver, sent, wait, answer } = open(t);
  saver.loaded('a', true, saver.version());
  saver.change(at(20));
  await wait(SAVE_DELAY);
  for (const delay of RETRY_DELAYS) {
    await answer('failed');
    await wait(delay);
  }
  await answer('failed');
  await wait(600_000);
  assert.equal(sent.length, 1 + RETRY_DELAYS.length);
  // Still unsaved: the next chance (back online, page hidden) takes it.
  saver.flush();
  assert.equal(sent.length, 2 + RETRY_DELAYS.length);
  await answer('refused');
  saver.flush();
  await wait(600_000);
  assert.equal(sent.length, 2 + RETRY_DELAYS.length);
});

void test('a save of every setting and the volumes never overtake each other', async (t) => {
  const { saver, sent, wait, answer } = open(t);
  saver.loaded('a', true, saver.version());
  let finish = () => {};
  const all = saver.inOrder(
    () => new Promise<void>((resolve) => (finish = resolve)),
  );
  saver.change(at(20));
  await wait(SAVE_DELAY);
  assert.deepEqual(sent, [], 'the volumes wait for it');
  finish();
  await all;
  await settle();
  assert.deepEqual(sent, [20]);
  let started = false;
  void saver.inOrder(() => {
    started = true;
    return Promise.resolve();
  });
  await settle();
  assert.equal(started, false, 'it waits for the volumes');
  await answer('saved');
  assert.equal(started, true);
});
