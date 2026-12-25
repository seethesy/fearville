import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { MUSIC_TRACKS, MUSIC_VERSION, musicUrl } from '../lib/sound/music.ts';

const file = (track: number, small: boolean) =>
  readFileSync(new URL(`../public${musicUrl(track, small)}`, import.meta.url));
const define = (name: string, value: unknown) =>
  Object.defineProperty(globalThis, name, {
    value,
    configurable: true,
    writable: true,
  });

void test('each track has a phone copy of at most 4.5 MB, and the version names the files', () => {
  const hash = createHash('sha256');
  for (const small of [false, true])
    for (const name of [...MUSIC_TRACKS].sort()) {
      const bytes = file(MUSIC_TRACKS.indexOf(name), small);
      if (small) assert.ok(bytes.length <= 4_500_000, name);
      hash.update(bytes);
    }
  assert.equal(
    MUSIC_VERSION,
    hash.digest('hex').slice(0, 8),
    'The tracks changed: set MUSIC_VERSION to the new value, or devices keep the old ones.',
  );
});

/** A stand-in Cache API that holds what is put, by path. */
class Shelf {
  held = new Map<string, Response>();
  full = false;
  match = async (url: string) => this.held.get(url)?.clone();
  put = async (url: string, response: Response) => {
    if (this.full) throw new Error('QuotaExceededError');
    this.held.set(url, response);
  };
  keys = async () =>
    [...this.held.keys()].map((url) => ({ url: `https://x${url}` }));
  delete = async (key: string | { url: string }) =>
    this.held.delete(typeof key === 'string' ? key : new URL(key.url).pathname);
}
const settle = () => new Promise((resolve) => setImmediate(resolve));

void test('a downloaded track is kept and not downloaded again; old and unused copies are dropped', async () => {
  const shelves = new Map([['fearville-music-old', new Shelf()]]);
  shelves.set('other', new Shelf());
  const shelf = new Shelf();
  shelf.held.set(musicUrl(0, true), new Response('phone'));
  shelves.set(`fearville-music-${MUSIC_VERSION}`, shelf);
  define('caches', {
    open: async (name: string) => shelves.get(name),
    keys: async () => [...shelves.keys()],
    delete: async (name: string) => shelves.delete(name),
  });
  define('navigator', { userAgent: 'Mozilla/5.0 (Windows NT 10.0)' });
  const requests: string[] = [];
  define('fetch', async (url: string) => {
    requests.push(url);
    return new Response('track', { status: url.includes('three') ? 404 : 200 });
  });
  const { musicFile, dropMusicFile } =
    await import('../components/hub/music-files.ts');
  const { signal } = new AbortController();
  const url = musicUrl(0);
  assert.equal(await (await musicFile(url, signal)).text(), 'track');
  await settle();
  assert.equal(await (await musicFile(url, signal)).text(), 'track');
  assert.deepEqual(requests, [url]);
  assert.deepEqual([...shelves.keys()].sort(), [
    `fearville-music-${MUSIC_VERSION}`,
    'other',
  ]);
  assert.deepEqual([...shelf.held.keys()], [url], 'the phone copy is dropped');

  // A failed download is not kept, and a full device plays it all the same.
  await assert.rejects(musicFile(musicUrl(1), signal));
  shelf.full = true;
  assert.equal(await (await musicFile(musicUrl(2), signal)).text(), 'track');
  await settle();
  assert.equal(shelf.held.size, 1);

  // A copy that would not play is fetched anew.
  await dropMusicFile(url);
  await musicFile(url, signal);
  assert.equal(requests.filter((r) => r === url).length, 2);

  // Without the Cache API every track is an ordinary download.
  define('caches', undefined);
  const path = '../components/hub/music-files.ts?bare';
  const bare = (await import(path)) as { musicFile: typeof musicFile };
  assert.equal(await (await bare.musicFile(url, signal)).text(), 'track');
});

void test('phones and tablets, the app shell included, play the phone copy; computers the supplied file', async () => {
  const { playsSmallCopy } = await import('../components/hub/music-files.ts');
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';
  for (const [nav, small] of [
    [{ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)' }, true],
    [{ userAgent: 'Mozilla/5.0 (Linux; Android 15)' }, true],
    [{ userAgent: '', userAgentData: { mobile: true } }, true],
    // An iPad, which calls itself a Mac.
    [{ userAgent: mac, maxTouchPoints: 5 }, true],
    [{ userAgent: mac, maxTouchPoints: 0 }, false],
    [
      {
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64)',
        maxTouchPoints: 10,
      },
      false,
    ],
  ] as const) {
    define('navigator', nav);
    assert.equal(playsSmallCopy(), small, JSON.stringify(nav));
  }
});
