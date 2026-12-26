import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NEW_GAMES_PAUSED,
  assertPausedRefusal,
  assetPaths,
  checkHomePage,
  newGamesPaused,
} from '../scripts/deploy-smoke-checks.mjs';
import { NEW_GAMES_OFF } from '../lib/flags/game.ts';
import { publicFlags, type Flags } from '../lib/flags/catalog.ts';

const flags = (newGamesDisabled: boolean): Flags => ({
  switches: {},
  maintenance: { text: 'Back soon', severity: 'info', newGamesDisabled },
  builds: {},
});

void test('the smoke expects the same refusal the session API sends', () => {
  assert.equal(NEW_GAMES_PAUSED, NEW_GAMES_OFF);
});

void test('maintenance pauses new games only when /api/flags says so', () => {
  assert.equal(newGamesPaused(publicFlags(flags(true))), true);
  assert.equal(newGamesPaused(publicFlags(flags(false))), false);
  assert.equal(
    newGamesPaused(
      publicFlags({ switches: {}, maintenance: null, builds: {} }),
    ),
    false,
  );
  assert.equal(newGamesPaused(null), false);
});

void test('only a 400 with the paused-games message passes as a maintenance refusal', () => {
  assert.doesNotThrow(() =>
    assertPausedRefusal(400, { error: NEW_GAMES_OFF, requestId: 'r' }),
  );
  assert.throws(() => assertPausedRefusal(200, { code: '123456' }));
  assert.throws(() => assertPausedRefusal(400, { error: 'Invalid name.' }));
  assert.throws(() => assertPausedRefusal(500, null));
});

void test('asset paths are the same-origin scripts and stylesheets a page links', () => {
  const html = [
    '<link rel="stylesheet" href="/assets/index-a1.css?dpl=abc"/>',
    '<link rel="modulepreload" href="/assets/entry-b2.js" crossorigin=""/>',
    '<script type="module" src="/assets/entry-b2.js" async=""></script>',
    '<link rel="icon" href="/favicon.svg"/>',
    '<script src="https://cdn.example.com/x.js"></script>',
    '<script src="//cdn.example.com/y.js"></script>',
  ].join('');
  assert.deepEqual(assetPaths(html), [
    '/assets/index-a1.css',
    '/assets/entry-b2.js',
  ]);
  assert.deepEqual(assetPaths('<p>No links</p>'), []);
});

// A site whose home page links `pages[n]` on the n-th visit, the last one
// from then on, and which serves only the files in `served`.
function site(pages: string[], served: string[]) {
  let visits = 0;
  let waits = 0;
  return {
    get: async (path: string) => {
      if (path === '/') {
        const file = pages[Math.min(visits++, pages.length - 1)];
        return new Response(file && `<link href="${file}"/>`);
      }
      if (!served.includes(path)) throw Error(`GET ${path} failed: 404`);
      return new Response('');
    },
    wait: async () => {
      waits++;
    },
    seen: () => ({ visits, waits }),
  };
}

void test('the home page check starts again while the edge still serves the version before', async () => {
  const { get, wait, seen } = site(['/old.css', '/new.css'], ['/new.css']);
  await checkHomePage(get, wait);
  assert.deepEqual(seen(), { visits: 2, waits: 1 });
});

void test('a file that stays missing, or a page that links none, fails the home page check', async () => {
  const missing = site(['/gone.css'], []);
  await assert.rejects(
    checkHomePage(missing.get, missing.wait, 3),
    /gone\.css failed: 404/,
  );
  assert.deepEqual(missing.seen(), { visits: 3, waits: 2 });
  const empty = site([''], []);
  await assert.rejects(checkHomePage(empty.get, empty.wait, 2), /links no/);
});
