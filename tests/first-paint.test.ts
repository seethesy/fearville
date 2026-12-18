import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { FIRST_PAINT_SCRIPT } from '../lib/first-paint.ts';
import { PAGE_CHANGE_KEY, pageMotionLength } from '../lib/page-motion.ts';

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

void test("a link's note plays its page change on the page it names, once", () => {
  const note = (kind: string, path: string, at = 1_000_000) =>
    new Map([[PAGE_CHANGE_KEY, JSON.stringify({ kind, path, at })]]) as Store;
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
    {},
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

void test('nothing plays under Reduce motion or with animations off', () => {
  const session = new Map([
    [
      PAGE_CHANGE_KEY,
      JSON.stringify({ kind: 'fade', path: '/', at: 1_000_000 }),
    ],
  ]) as Store;
  assert.deepEqual(open({ session, reduce: true }), {});
  assert.deepEqual(
    open({
      session: new Map(session),
      local: new Map([['fearville-motion', 'off']]),
    }),
    {},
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
});
