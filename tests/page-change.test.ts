import test from 'node:test';
import assert from 'node:assert/strict';
import { opensInPlace } from '../lib/page-change.ts';
import {
  notePageChange,
  PAGE_CHANGE_KEY,
  takePageChange,
} from '../lib/page-motion.ts';

const ORIGIN = 'https://town.example';
const inPlace = (href: string) => opensInPlace(new URL(href, ORIGIN), ORIGIN);

void test('the app’s own pages open in place, whatever their query or section', () => {
  for (const href of [
    '/',
    '/puzzles?from=table',
    '/friends',
    '/rules#glossary',
    '/account',
    '/table',
    '/profile?handle=someone',
  ])
    assert.equal(inPlace(href), true, href);
});

void test('staging, signing in, the server’s addresses and other sites load in full', () => {
  for (const href of [
    '/staging',
    '/api/accounts',
    '/unknown',
    '/fearville-icon.png',
    'https://elsewhere.example/',
    'mailto:help@town.example',
  ])
    assert.equal(inPlace(href), false, href);
});

void test('a link’s note is taken once, by the page it names', () => {
  const store = new Map<string, string>();
  const before = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      location: { href: ORIGIN + '/' },
      sessionStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => void store.set(key, value),
        removeItem: (key: string) => void store.delete(key),
      },
    },
  });
  try {
    notePageChange('fade', '/rules#glossary');
    assert.equal(takePageChange('/rules'), 'fade');
    assert.equal(takePageChange('/rules'), null, 'a second page finds none');
    notePageChange('fade', '/rules');
    assert.equal(takePageChange('/friends'), null, 'it named another page');
    store.set(PAGE_CHANGE_KEY, 'not a note');
    assert.equal(takePageChange('/rules'), null);
    assert.equal(store.size, 0);
  } finally {
    if (before) Object.defineProperty(globalThis, 'window', before);
    else delete (globalThis as { window?: unknown }).window;
  }
});
