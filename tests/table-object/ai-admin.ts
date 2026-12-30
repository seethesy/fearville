// What the tests of AI games on the server share: an admin and a player to ask
// as, the addresses, and an object that sleeps until its own alarm.
import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { afterEach, beforeAll, beforeEach, expect, vi } from 'vitest';
import * as again from '@/app/api/admin/ai-games/again/route';
import * as download from '@/app/api/admin/ai-games/download/route';
import * as game from '@/app/api/admin/ai-games/game/route';
import * as many from '@/app/api/admin/ai-games/many/route';
import * as marks from '@/app/api/admin/ai-games/marks/route';
import * as pairs from '@/app/api/admin/ai-games/pairs/route';
import * as queue from '@/app/api/admin/ai-games/queue/route';
import * as record from '@/app/api/admin/ai-games/route';
import * as run from '@/app/api/admin/ai-games/run/route';
import * as templates from '@/app/api/admin/ai-games/templates/route';
import { database } from '@/db';
import { defaultSeat, FAST, type RunSettings } from '@/lib/ai-games/settings';
import { styleOf } from '@/lib/game/storyteller/styles';
import { table } from '@/lib/game/table-client';
import { hash } from '@/lib/http';

/**
 * A month from now, so that no alarm goes off by itself: the clock moves only
 * when a test moves it.
 */
const START = Date.now() + 30 * 86_400_000;
export const clock = (now: number) => {
  vi.useFakeTimers({ toFake: ['Date'], now });
};

/** Stands before the tests of a file: who asks, and a clock that waits. */
export function aiAdmin(): void {
  beforeEach(() => clock(START));
  afterEach(() => vi.useRealTimers());
  beforeAll(async () => {
    const db = database();
    // An admin is an account the allowlist names (vitest.config.ts).
    for (const [name, role, email] of [
      ['admin', 'admin', 'switches@example.invalid'],
      ['player', 'player', 'player@example.invalid'],
    ]) {
      await db.batch([
        db
          .prepare(
            'INSERT INTO accounts(id,name,email,google_email,created,role) VALUES (?,?,?,?,?,?)',
          )
          .bind(name, name, email, email, START, role),
        db
          .prepare(
            "INSERT INTO account_sessions(hash,account,provider,verified_email,issued,expires) VALUES (?,?,'google',?,?,?)",
          )
          .bind(await hash(`${name}-token`), name, email, START, START + 1e11),
      ]);
    }
  });
}

export const ROUTES = {
  '/api/admin/ai-games': record,
  '/api/admin/ai-games/run': run,
  '/api/admin/ai-games/game': game,
  '/api/admin/ai-games/download': download,
  '/api/admin/ai-games/many': many,
  '/api/admin/ai-games/marks': marks,
  '/api/admin/ai-games/pairs': pairs,
  '/api/admin/ai-games/again': again,
  '/api/admin/ai-games/templates': templates,
  '/api/admin/ai-games/queue': queue,
} as const;
export type Path = keyof typeof ROUTES;
type Handler = (request: Request) => Promise<Response>;
let asked = 0;
/** Asks as `who` does. A body makes it a POST. */
export function ask(who: string, path: Path, query = '', body?: unknown) {
  // A new minute each time, as far as the limits on requests can tell.
  const request = new Request(`https://fearville.test${path}${query}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      'cf-connecting-ip': `ai-run-${++asked}`,
      ...(who && { 'x-account-authorization': `Bearer ${who}-token` }),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const route = ROUTES[path] as { GET?: Handler; POST?: Handler };
  return route[body ? 'POST' : 'GET']!(request);
}
export async function admin<T>(
  path: Path,
  query = '',
  body?: unknown,
): Promise<T> {
  const response = await ask('admin', path, query, body);
  const data = await response.json<T>();
  expect(response.status, JSON.stringify(data)).toBe(200);
  return data;
}

export const settings = (over: Partial<RunSettings> = {}): RunSettings => ({
  script: 'horrors',
  seats: Array.from({ length: 5 }, (_, i) => defaultSeat(i)),
  roles: { from: 'random' },
  storyteller: styleOf('balanced'),
  // The fewest wakes. A test that watches a game asks for another speed.
  speed: FAST,
  games: 1,
  ...over,
});
export const start = async (over?: Partial<RunSettings>) =>
  (await admin<{ id: string }>('/api/admin/ai-games', '', settings(over))).id;
export const stub = (id: string) => table(`ai:${id}`);
export const alarm = (id: string) =>
  runInDurableObject(stub(id), (_, state) => state.storage.getAlarm());
/** Lets the object sleep until its alarm, `times` times or to the end. */
export async function sleep(id: string, times = Infinity) {
  for (let i = 0; i < times; i++) {
    const at = await alarm(id);
    if (at === null) return i;
    clock(Math.max(Date.now(), at));
    await runDurableObjectAlarm(stub(id));
  }
  return times;
}
