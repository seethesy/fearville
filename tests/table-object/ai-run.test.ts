// AI games on the server, through the addresses an admin's page asks: played
// by the object's own alarm with nobody connected, kept in D1, and closed to
// everybody who is not an admin.
import {
  abortAllDurableObjects,
  runDurableObjectAlarm,
  runInDurableObject,
} from 'cloudflare:test';
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import * as download from '@/app/api/admin/ai-games/download/route';
import * as game from '@/app/api/admin/ai-games/game/route';
import * as many from '@/app/api/admin/ai-games/many/route';
import * as marks from '@/app/api/admin/ai-games/marks/route';
import * as pairs from '@/app/api/admin/ai-games/pairs/route';
import * as record from '@/app/api/admin/ai-games/route';
import * as run from '@/app/api/admin/ai-games/run/route';
import { database } from '@/db';
import { PART_IDS } from '@/lib/ai-games/enjoyment';
import type { GameLog } from '@/lib/ai-games/log';
import { QUESTIONS, type Loaded } from '@/lib/ai-games/marks';
import type { GameMarks } from '@/lib/ai-games/marks-store';
import type { Pairs, Results } from '@/lib/ai-games/pairs-store';
import type { RunView } from '@/lib/ai-games/keeper';
import type { GameRow, Figures } from '@/lib/ai-games/library';
import { defaultSeat, type RunSettings } from '@/lib/ai-games/settings';
import { ARCHETYPES, SKILLS } from '@/lib/game/cpu/types';
import { styleOf } from '@/lib/game/storyteller/styles';
import { table } from '@/lib/game/table-client';
import { hash } from '@/lib/http';

/**
 * A month from now, so that no alarm goes off by itself: the clock moves only
 * when a test moves it.
 */
const START = Date.now() + 30 * 86_400_000;
beforeEach(() => clock(START));
afterEach(() => vi.useRealTimers());
const clock = (now: number) => {
  vi.useFakeTimers({ toFake: ['Date'], now });
};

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

const ROUTES = {
  '/api/admin/ai-games': record,
  '/api/admin/ai-games/run': run,
  '/api/admin/ai-games/game': game,
  '/api/admin/ai-games/download': download,
  '/api/admin/ai-games/many': many,
  '/api/admin/ai-games/marks': marks,
  '/api/admin/ai-games/pairs': pairs,
} as const;
type Path = keyof typeof ROUTES;
type Handler = (request: Request) => Promise<Response>;
let asked = 0;
/** Asks as `who` does. A body makes it a POST. */
function ask(who: string, path: Path, query = '', body?: unknown) {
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
async function admin<T>(path: Path, query = '', body?: unknown): Promise<T> {
  const response = await ask('admin', path, query, body);
  const data = await response.json<T>();
  expect(response.status, JSON.stringify(data)).toBe(200);
  return data;
}

const settings = (over: Partial<RunSettings> = {}): RunSettings => ({
  script: 'horrors',
  seats: Array.from({ length: 5 }, (_, i) => defaultSeat(i)),
  roles: { from: 'random' },
  storyteller: styleOf('balanced'),
  speed: 8,
  games: 1,
  ...over,
});
const start = async (over?: Partial<RunSettings>) =>
  (await admin<{ id: string }>('/api/admin/ai-games', '', settings(over))).id;
const ways = (archetype: string, skill: string) => ({ archetype, skill });
const stub = (id: string) => table(`ai:${id}`);
const alarm = (id: string) =>
  runInDurableObject(stub(id), (_, state) => state.storage.getAlarm());
/** Lets the object sleep until its alarm, `times` times or to the end. */
async function sleep(id: string, times = Infinity) {
  for (let i = 0; i < times; i++) {
    const at = await alarm(id);
    if (at === null) return i;
    clock(Math.max(Date.now(), at));
    await runDurableObjectAlarm(stub(id));
  }
  return times;
}

test('every address refuses a player, a guest and somebody signed out', async () => {
  const id = await start();
  const bodies: Record<Path, unknown> = {
    '/api/admin/ai-games': settings(),
    '/api/admin/ai-games/run': { id, action: 'stop' },
    '/api/admin/ai-games/game': { id: 1, action: 'delete' },
    '/api/admin/ai-games/download': null,
    '/api/admin/ai-games/many': { action: 'delete', job: id, games: [1] },
    '/api/admin/ai-games/marks': { text: '{}' },
    '/api/admin/ai-games/pairs': { n: 1, first: 1, second: 2, answer: 'same' },
  };
  for (const who of ['player', 'nobody', ''])
    for (const path of Object.keys(ROUTES) as Path[]) {
      const query = path.endsWith('/run') ? `?id=${id}` : '?id=1&game=1';
      const answers = [];
      if ('GET' in ROUTES[path]) answers.push(await ask(who, path, query));
      if (bodies[path]) answers.push(await ask(who, path, '', bodies[path]));
      for (const response of answers) {
        expect(response.status, `${who} ${path}`).toBe(403);
        expect(Object.keys(await response.json<object>())).toEqual([
          'error',
          'requestId',
        ]);
      }
    }
  // None of it did anything.
  expect(await alarm(id)).not.toBeNull();
  await admin('/api/admin/ai-games/run', '', { id, action: 'stop' });
});

test('a run plays by its own alarm, goes on after the server restarts, and is kept in full', async () => {
  const id = await start({ games: 2 });
  await sleep(id, 30);
  const query = (game = 0, after = 0) =>
    `?id=${id}&game=${game}&after=${after}`;
  const before = await admin<RunView>('/api/admin/ai-games/run', query());
  expect(before.game!.events.length).toBeGreaterThan(5);
  expect(before.game!.seats).toHaveLength(5);

  await abortAllDurableObjects();
  const after = await admin<RunView>('/api/admin/ai-games/run', query());
  expect(after.game!.events).toEqual(before.game!.events);
  expect(after.game!.phase).toBe(before.game!.phase);

  // The record page says what is running, and where.
  type Page = {
    live: { id: string; place: number; game: { id: number } }[];
    figures: Figures;
    games: GameRow[];
  };
  const page = await admin<Page>('/api/admin/ai-games');
  const live = page.live.find((r) => r.id === id)!;
  expect(live).toMatchObject({ place: 1, game: { id: before.game!.id } });

  await sleep(id);
  const done = await ask('admin', '/api/admin/ai-games/run', query());
  expect(done.status).toBe(404);
  expect(await done.json()).toMatchObject({ code: 'AI_GAME_OVER' });
  // Nothing is left behind in the object.
  expect(
    await runInDurableObject(stub(id), (_, s) =>
      s.storage.sql
        .exec("SELECT name FROM sqlite_master WHERE name LIKE 'ai_%'")
        .toArray(),
    ),
  ).toHaveLength(0);

  const { games } = await admin<Page>('/api/admin/ai-games');
  const mine = games.filter((g) => g.run === id);
  expect(mine.map((g) => [g.place, g.state])).toEqual([
    [2, 'won'],
    [1, 'won'],
  ]);
  const kept = await admin<{ row: GameRow; log: GameLog }>(
    '/api/admin/ai-games/game',
    `?id=${mine[1].id}`,
  );
  expect(kept.log.events.slice(0, before.game!.events.length)).toEqual(
    before.game!.events,
  );
  expect(kept.log.result.winner).toBe(kept.row.winner);

  const zip = await ask(
    'admin',
    '/api/admin/ai-games/download',
    `?game=${mine[0].id}`,
  );
  expect(zip.headers.get('content-disposition')).toBe(
    `attachment; filename="fearville-ai-game-${mine[0].id}.zip"`,
  );
  const bytes = new Uint8Array(await zip.arrayBuffer());
  expect(new TextDecoder('latin1').decode(bytes.slice(0, 4))).toBe(
    'PK\x03\x04',
  );

  // Deleted once, and gone.
  const remove = { id: mine[0].id, action: 'delete' };
  await admin('/api/admin/ai-games/game', '', remove);
  expect(
    (await ask('admin', '/api/admin/ai-games/game', '', remove)).status,
  ).toBe(404);
  expect(
    (await admin<Page>('/api/admin/ai-games')).games.some(
      (g) => g.id === mine[0].id,
    ),
  ).toBe(false);
});

test('an admin loads marks, which are kept with the game and written to the audit log', async () => {
  const id = await start();
  await sleep(id);
  const game = (await database()
    .prepare('SELECT id FROM ai_games WHERE run=?')
    .bind(id)
    .first<number>('id'))!;
  const reading = Object.fromEntries(
    PART_IDS.map((p) => [p, { mark: 4, event: 1, why: 'The first night.' }]),
  );
  const text = JSON.stringify({
    format: 'fearville-ai-game-marks',
    questions: QUESTIONS,
    model: 'reader',
    games: [{ game, readings: [reading, reading, reading] }],
  });
  const load = () => admin<Loaded>('/api/admin/ai-games/marks', '', { text });
  expect(await load()).toMatchObject({ taken: [game], unchecked: [] });
  expect(await load()).toMatchObject({ taken: [], same: [game] });
  const kept = await admin<{ marks: GameMarks }>(
    '/api/admin/ai-games/game',
    `?id=${game}`,
  );
  expect(kept.marks).toMatchObject({ model: 'reader', checked: true });
  // Once for the file that changed something, and not for the other.
  expect(
    (
      await database()
        .prepare(
          "SELECT admin,parameters FROM admin_audit WHERE action='ai games marks'",
        )
        .all()
    ).results,
  ).toEqual([
    {
      admin: 'admin',
      parameters: JSON.stringify({ taken: 1, replaced: 0, refused: 0 }),
    },
  ]);
  const wrong = await ask('admin', '/api/admin/ai-games/marks', '', {
    text: 'no marks',
  });
  expect(wrong.status).toBe(400);
  expect((await ask('admin', '/api/admin/ai-games/marks', '', {})).status).toBe(
    400,
  );
});

type Picked = { kept: number[]; none: number[] };
const MANY = '/api/admin/ai-games/many';
const pick = (set: string) => admin<Picked>(MANY, `?set=${set}&bots=all`);
test('an admin deletes many games in one go, which is written to the audit log once', async () => {
  const id = await start({ games: 2 });
  await sleep(id);
  const query = `set=${id}&bots=all`;
  const { kept: games } = await pick(id);
  expect(games).toHaveLength(2);
  const job = crypto.randomUUID();
  const body = { action: 'delete', job, games, filters: query };
  expect(await admin(MANY, '', body)).toEqual({ left: 0 });
  // The page never heard of it, and asks again.
  expect(await admin(MANY, '', body)).toEqual({ left: 0 });
  expect(await pick(id)).toMatchObject({ kept: [], none: [] });
  const history = () =>
    database()
      .prepare(
        'SELECT admin,action,target,parameters FROM admin_audit WHERE id=?',
      )
      .bind(job)
      .all();
  expect((await history()).results).toEqual([
    {
      admin: 'admin',
      action: 'ai games delete',
      target: 'AI games',
      parameters: JSON.stringify({
        games: 2,
        oldest: games[1],
        newest: games[0],
        filters: `the set ${id.slice(0, 8)}, all bots versions`,
      }),
    },
  ]);
  // Another change cannot pass for the one that was written down.
  const next = await start();
  await sleep(next);
  const other = (await pick(next)).kept[0];
  const forged = await ask('admin', MANY, '', { ...body, games: [other] });
  expect(forged.status).toBe(400);
  expect((await pick(next)).kept).toEqual([other]);
  for (const wrong of [
    { games: [] },
    { games: [other, other] },
    { games: ['x'] },
    { job: 'x' },
    { action: 'keep' },
  ])
    expect((await ask('admin', MANY, '', { ...body, ...wrong })).status).toBe(
      400,
    );
});

test('an admin removes a log, and the game stays with all its numbers and who did it', async () => {
  const id = await start();
  await sleep(id);
  const other = (await pick(id)).kept[0];
  const logs = { action: 'logs', job: crypto.randomUUID(), games: [other] };
  expect(await admin(MANY, '', logs)).toEqual({ left: 0 });
  expect(await pick(id)).toMatchObject({ kept: [], none: [other] });
  const bare = await admin<{ row: GameRow; seats: object[] }>(
    '/api/admin/ai-games/game',
    `?id=${other}`,
  );
  expect(bare).toMatchObject({ log: null, remover: 'admin' });
  expect(bare.row).toMatchObject({ state: 'won', log_by: 'admin' });
  expect(bare.row.suspense).not.toBeNull();
  expect(bare.seats).toHaveLength(5);
  const zip = await ask(
    'admin',
    '/api/admin/ai-games/download',
    `?game=${other}`,
  );
  expect(zip.status).toBe(200);
  await zip.arrayBuffer();
});

test('an admin compares two games and finds the answer again', async () => {
  await sleep(await start({ games: 2 }));
  const path = '/api/admin/ai-games/pairs';
  const { pair } = await admin<Pairs>(path);
  expect(pair).toMatchObject({ n: 1, answer: null });
  expect(pair!.games).toHaveLength(2);
  const { n, first, second } = pair!;
  const next = await admin<Pairs>(path, '', {
    n,
    first,
    second,
    answer: 'second',
  });
  expect(next).toMatchObject({ answered: 1, last: 1 });
  expect((await admin<Pairs>(path, '?n=1')).pair).toEqual({
    ...pair,
    answer: 'second',
  });
  expect(await admin<Results>(path, '?results=all')).toEqual({
    answered: 1,
    admins: 1,
    left: 29,
    verdict: null,
  });
  const wrong = await ask('admin', path, '', { n, first, second, answer: '?' });
  expect(wrong.status).toBe(400);
});

test('an admin pauses, resumes, speeds up and stops a run', async () => {
  const id = await start({ speed: 1, games: 3 });
  const order = (body: object) =>
    admin('/api/admin/ai-games/run', '', { id, ...body });
  const look = () => admin<RunView>('/api/admin/ai-games/run', `?id=${id}`);
  await sleep(id, 5);
  await order({ action: 'pause' });
  expect(await alarm(id)).toBeNull();
  expect((await look()).state).toBe('paused');
  await order({ action: 'resume' });
  await order({ action: 'speed', speed: 4 });
  expect(await look()).toMatchObject({ state: 'running', speed: 4 });
  const wrong = await ask('admin', '/api/admin/ai-games/run', '', {
    id,
    action: 'speed',
    speed: 3,
  });
  expect(wrong.status).toBe(400);
  await order({ action: 'stop' });
  const again = await ask('admin', '/api/admin/ai-games/run', '', {
    id,
    action: 'pause',
  });
  expect(again.status).toBe(404);
  expect(
    (
      await database()
        .prepare('SELECT state FROM ai_games WHERE run=?')
        .bind(id)
        .all()
    ).results,
  ).toEqual([{ state: 'stopped' }]);
});

test('players left open are drawn for each game, and only what they were is kept', async () => {
  const seats = Array.from({ length: 5 }, (_, i) => defaultSeat(i));
  seats[1].cpu = { archetype: 'Leader', skill: 'Expert', randomness: 20 };
  const id = await start({ games: 2, seats });
  await sleep(id);
  const { results } = await database()
    .prepare(
      'SELECT g.place, s.seat, s.archetype, s.skill FROM ai_games g JOIN ai_game_seats s ON s.game = g.id WHERE g.run = ? ORDER BY g.place, s.seat',
    )
    .bind(id)
    .all<{ place: number; seat: number; archetype: string; skill: string }>();
  expect(results).toHaveLength(10);
  for (const s of results) {
    expect(ARCHETYPES).toContain(s.archetype);
    expect(s.archetype).not.toBe('Breaker');
    expect(SKILLS).toContain(s.skill);
    if (s.seat === 2) expect(s).toMatchObject(ways('Leader', 'Expert'));
  }
  const table = (place: number) =>
    results.filter((s) => s.place === place).map((s) => [s.archetype, s.skill]);
  expect(table(1)).not.toEqual(table(2));
  // The set itself still says they are left open.
  const set = await database()
    .prepare('SELECT settings FROM ai_runs WHERE id = ?')
    .bind(id)
    .first<{ settings: string }>();
  expect(JSON.parse(set!.settings).seats[0].cpu).toMatchObject(ways('', ''));
});

test('no more than five runs go on at once', async () => {
  const ids = [];
  for (let i = 0; i < 5; i++) ids.push(await start({ games: 100 }));
  const sixth = await ask('admin', '/api/admin/ai-games', '', settings());
  expect(sixth.status).toBe(400);
  for (const id of ids)
    await admin('/api/admin/ai-games/run', '', { id, action: 'stop' });
});

test('a run that nothing keeps any more is marked stopped, not shown forever', async () => {
  const id = await start();
  await sleep(id, 3);
  await runInDurableObject(stub(id), async (_, state) => {
    await state.storage.deleteAlarm();
    await state.storage.deleteAll();
  });
  await abortAllDurableObjects();
  const { live } = await admin<{ live: { id: string }[] }>(
    '/api/admin/ai-games',
  );
  expect(live.some((r) => r.id === id)).toBe(false);
  clock(Date.now() + 120_000);
  await admin('/api/admin/ai-games');
  expect(
    await database()
      .prepare(
        'SELECT r.state,g.state AS game FROM ai_runs r JOIN ai_games g ON g.run=r.id WHERE r.id=?',
      )
      .bind(id)
      .first(),
  ).toEqual({ state: 'stopped', game: 'stopped' });
});

test('an object that holds a real table never plays, and one that plays never holds a table', async () => {
  const code = 'QUIET1';
  // A name no table has: its alarm finds nothing and leaves nothing.
  await runInDurableObject(table(code), async (_, state) => {
    await state.storage.setAlarm(Date.now() - 1);
  });
  await runDurableObjectAlarm(table(code));
  expect(
    await runInDurableObject(table(code), (_, s) =>
      s.storage.sql
        .exec("SELECT name FROM sqlite_master WHERE name LIKE 'ai_%'")
        .toArray(),
    ),
  ).toHaveLength(0);
});
