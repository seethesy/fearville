import test from 'node:test';
import assert from 'node:assert/strict';
import { settingSaver, whyNotSaved } from '../components/hub/setting-saver.ts';

type Settings = { calm: boolean; large: boolean };
const settle = () => new Promise((resolve) => setImmediate(resolve));

/** A saver whose requests are listed and answered by the test. */
function open(start: Settings = { calm: false, large: false }) {
  let screen = start;
  const sent: Partial<Settings>[] = [];
  const answers: { resolve: () => void; reject: (e: unknown) => void }[] = [];
  const saver = settingSaver<Settings>((part) => {
    sent.push(part);
    return new Promise<void>((resolve, reject) =>
      answers.push({ resolve, reject }),
    );
  });
  return {
    saver,
    sent,
    screen: () => screen,
    set: (key: keyof Settings, value: boolean) =>
      saver.change(
        key,
        value,
        screen[key],
        (part) => (screen = { ...screen, ...part }),
      ),
    answer: async (refused?: unknown) => {
      const next = answers.shift()!;
      if (refused) next.reject(refused);
      else next.resolve();
      await settle();
    },
    load: (settings: Settings, began: number) => {
      screen = saver.over(settings, began);
    },
  };
}

void test('a change shows at once and sends that setting alone', async () => {
  const { sent, screen, set, answer } = open();
  const saved = set('calm', true);
  assert.deepEqual(screen(), { calm: true, large: false });
  assert.deepEqual(sent, [{ calm: true }]);
  await answer();
  await saved;
  assert.deepEqual(screen(), { calm: true, large: false });
});

void test('a failed save puts the old value back and says why', async () => {
  const { sent, screen, set, answer } = open();
  const saved = set('calm', true);
  const reason = new Error('No.');
  await Promise.all([assert.rejects(saved, reason), answer(reason)]);
  assert.equal(screen().calm, false);
  // The next try starts afresh.
  const again = set('calm', true);
  await answer();
  await again;
  assert.equal(screen().calm, true);
  assert.equal(sent.length, 2);
});

void test('quick changes end on the last value, one request at a time', async () => {
  const { sent, screen, set, answer } = open();
  // On, off, on: the first request already says it.
  const all = [set('calm', true), set('calm', false), set('calm', true)];
  assert.deepEqual(sent, [{ calm: true }]);
  await answer();
  await Promise.all(all);
  assert.deepEqual(sent, [{ calm: true }]);
  assert.equal(screen().calm, true);
  // Off, on, off, on: what was sent first is no longer the choice.
  const more = [false, true, false, true].map((on) => set('calm', on));
  assert.deepEqual(sent.slice(1), [{ calm: false }]);
  await answer();
  assert.deepEqual(sent.slice(1), [{ calm: false }, { calm: true }]);
  await answer();
  await Promise.all(more);
  assert.equal(screen().calm, true);
});

void test('after a failure the last value chosen is still tried, then goes back to what is saved', async () => {
  const { sent, screen, set, answer } = open();
  const reason = new Error('No.');
  const first = set('calm', true);
  const last = set('calm', false);
  await answer(reason);
  assert.deepEqual(sent, [{ calm: true }, { calm: false }]);
  await answer();
  await Promise.all([first, last]);
  assert.equal(screen().calm, false);

  const on = set('calm', true);
  void set('calm', false);
  const end = set('calm', false);
  await answer();
  await Promise.all([
    assert.rejects(on, reason),
    assert.rejects(end, reason),
    answer(reason),
  ]);
  assert.equal(screen().calm, true, 'the value that was saved in between');
});

void test('two settings save side by side, and one failing leaves the other', async () => {
  const { sent, screen, set, answer } = open();
  const calm = set('calm', true);
  const large = set('large', true);
  assert.deepEqual(sent, [{ calm: true }, { large: true }]);
  const reason = new Error('No.');
  await Promise.all([assert.rejects(calm, reason), answer(reason)]);
  await answer();
  await large;
  assert.deepEqual(screen(), { calm: false, large: true });
});

void test('settings read before a change was saved do not undo it', async () => {
  const { saver, screen, set, answer, load } = open();
  const old = { calm: false, large: false };
  const before = saver.version();
  const saved = set('calm', true);
  load(old, saver.version());
  assert.equal(screen().calm, true, 'under way');
  await answer();
  await saved;
  load(old, before);
  assert.equal(screen().calm, true, 'read before it');
  // A read that began after it shows what the account holds.
  load(old, saver.version());
  assert.equal(screen().calm, false);
});

void test('leaving the page sends a value that still waits, once', async () => {
  const { saver, sent, set } = open();
  void set('calm', true);
  saver.flush();
  assert.deepEqual(sent, [{ calm: true }]);
  void set('calm', false);
  saver.flush();
  saver.flush();
  assert.deepEqual(sent, [{ calm: true }, { calm: false }]);
});

void test('a change belongs to the account it was made on', async () => {
  const { saver, sent, screen, set, answer, load } = open();
  const saved = set('calm', true);
  void set('calm', false);
  saver.reset();
  load({ calm: true, large: true }, saver.version());
  await answer(new Error('No.'));
  await saved;
  assert.deepEqual(sent, [{ calm: true }]);
  assert.deepEqual(screen(), { calm: true, large: true });
});

void test('the reason is the server’s own, or plain words for a lost connection', () => {
  assert.equal(whyNotSaved(new Error('Slow down.')), 'Slow down.');
  for (const reason of [
    new TypeError('Failed to fetch'),
    new SyntaxError('Unexpected token <'),
    new DOMException('signal timed out', 'TimeoutError'),
  ])
    assert.equal(
      whyNotSaved(reason),
      'Not saved. Check your connection and try again.',
    );
});
