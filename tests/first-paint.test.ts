import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import {
  FIRST_PAINT_SCRIPT,
  OPENED_KEY,
  REDUCE_MOTION_KEY,
} from '../lib/first-paint.ts';
import { PAGE_CHANGE_KEY, pageMotionLength } from '../lib/page-motion.ts';
import { MOTION } from '../lib/motion.ts';

type Store = Map<string, string>;
const storage = (store: Store) => ({
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => void store.set(key, value),
  removeItem: (key: string) => void store.delete(key),
});

/** Runs the first-paint script in a pretend document; returns <html>'s marks. */
function open({
  session = new Map() as Store,
  local = new Map() as Store,
  reduce = false,
  hidden = false,
  type = 'navigate',
  path = '/',
  referrer = '',
  now = 1_000_000,
}: {
  session?: Store;
  local?: Store;
  reduce?: boolean;
  hidden?: boolean;
  type?: string;
  path?: string;
  referrer?: string;
  now?: number;
} = {}) {
  const marks: Record<string, string> = {};
  const window = {
    sessionStorage: storage(session),
    localStorage: storage(local),
    matchMedia: () => ({ matches: reduce }),
  };
  const document = {
    documentElement: {
      setAttribute: (name: string, value: string) => (marks[name] = value),
    },
    visibilityState: hidden ? 'hidden' : 'visible',
    referrer,
  };
  const performance = { getEntriesByType: () => [{ type }] };
  const location = { pathname: path, origin: 'https://fearville.test' };
  const date = { now: () => now };
  runInNewContext(FIRST_PAINT_SCRIPT, {
    window,
    document,
    performance,
    location,
    Date: date,
    URL,
  });
  return marks;
}

void test('the first open of a session plays Ember once; a reload only fades', () => {
  const session: Store = new Map();
  assert.deepEqual(open({ session }), { 'data-first-open': 'ember' });
  assert.equal(session.get(OPENED_KEY), '1');
  assert.deepEqual(open({ session, type: 'reload' }), {
    'data-first-open': 'reopen',
  });
  // An address opened from outside the app is a later open too.
  assert.deepEqual(open({ session, referrer: 'https://elsewhere.test/' }), {
    'data-first-open': 'reopen',
  });
  // A link inside the app opens without a fade, and back or forward is the
  // browser's own.
  assert.deepEqual(
    open({ session, referrer: 'https://fearville.test/friends' }),
    {},
  );
  assert.deepEqual(open({ session, type: 'back_forward' }), {});
});

void test('Ember plays the same for an invite link', () => {
  assert.deepEqual(open({ path: '/table', referrer: 'https://chat.test/' }), {
    'data-first-open': 'ember',
  });
});

void test('nothing plays under Reduce motion, with animations off or in a background tab', () => {
  const session: Store = new Map();
  assert.deepEqual(open({ session, reduce: true }), {});
  // The session still counts as opened, so a reload never plays Ember.
  assert.equal(session.get(OPENED_KEY), '1');
  assert.deepEqual(open({ local: new Map([['fearville-motion', 'off']]) }), {});
  assert.deepEqual(open({ local: new Map([[REDUCE_MOTION_KEY, 'on']]) }), {});
  assert.deepEqual(open({ local: new Map([[REDUCE_MOTION_KEY, 'off']]) }), {
    'data-first-open': 'ember',
  });
  assert.deepEqual(open({ hidden: true }), {});
});

void test("a link's note plays its page change on the page it names, once", () => {
  const note = (kind: string, path: string, at = 1_000_000) =>
    new Map([
      [OPENED_KEY, '1'],
      [PAGE_CHANGE_KEY, JSON.stringify({ kind, path, at })],
    ]) as Store;
  const referrer = 'https://fearville.test/';
  const session = note('fade', '/rules');
  assert.deepEqual(open({ session, path: '/rules', referrer }), {
    'data-page-enter': 'fade',
  });
  assert.equal(session.has(PAGE_CHANGE_KEY), false);
  assert.deepEqual(open({ session, path: '/rules', referrer }), {});
  // Another page, a stale note, a reload or an unknown kind: no change.
  assert.deepEqual(
    open({ session: note('fade', '/rules'), path: '/account', referrer }),
    {},
  );
  assert.deepEqual(
    open({
      session: note('fade', '/rules', 1_000_000 - 60_000),
      path: '/rules',
      referrer,
    }),
    {},
  );
  assert.deepEqual(
    open({ session: note('fade', '/rules'), path: '/rules', type: 'reload' }),
    { 'data-first-open': 'reopen' },
  );
  assert.deepEqual(
    open({ session: note('spin', '/rules'), path: '/rules', referrer }),
    {},
  );
  assert.deepEqual(
    open({ session: note('slide-in', '/puzzles'), path: '/puzzles', referrer }),
    { 'data-page-enter': 'slide-in' },
  );
});

void test('no storage: the page opens without an animation', () => {
  const broken = {
    getItem: () => {
      throw new Error('blocked');
    },
  };
  assert.doesNotThrow(() =>
    runInNewContext(FIRST_PAINT_SCRIPT, {
      window: { sessionStorage: broken, localStorage: broken },
      document: { documentElement: {} },
    }),
  );
});

void test('page changes stay within the motion budget', () => {
  for (const kind of ['fade', 'slide-in', 'slide-back'] as const) {
    assert.ok(pageMotionLength(kind) >= 190 && pageMotionLength(kind) <= 300);
  }
  assert.equal(MOTION.ember, 2300);
  assert.equal(MOTION.reopenFade, 200);
});
