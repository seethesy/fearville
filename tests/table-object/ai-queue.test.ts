// The queue of AI games on the server: two admins at once, a restart, a set
// that fails, a signal that is lost, and how full it gets.
import { abortAllDurableObjects, runInDurableObject } from 'cloudflare:test';
import { afterEach, expect, test } from 'vitest';
import { database } from '@/db';
import { keepQueue } from '@/lib/ai-games/objects';
import type { AiRecordPage } from '@/lib/ai-games/service';
import { defaultSeat, FAST } from '@/lib/ai-games/settings';
import { styleOf } from '@/lib/game/storyteller/styles';
import {
  admin,
  aiAdmin,
  alarm,
  ask,
  clock,
  settings,
  sleep,
  start,
  stub,
} from './ai-admin';

aiAdmin();
const QUEUE = '/api/admin/ai-games/queue';
const order = (body: object) => admin(QUEUE, '', body);
const page = () => admin<AiRecordPage>('/api/admin/ai-games');
const ids = (sets: readonly { id: string }[]) => sets.map((s) => s.id);
const games = async (run: string) =>
  (
    await database()
      .prepare('SELECT place,state FROM ai_games WHERE run=? ORDER BY place')
      .bind(run)
      .all()
  ).results;
const stateOf = (run: string) =>
  database()
    .prepare('SELECT state FROM ai_runs WHERE id=?')
    .bind(run)
    .first<string>('state');

// Every test leaves the queue as it opens.
afterEach(async () => {
  await order({ action: 'clear' });
  for (const { id } of (await page()).live)
    await admin('/api/admin/ai-games/run', '', { id, action: 'stop' });
  await order({ action: 'lanes', lanes: 1 });
  await order({ action: 'continue' });
});

test('sets that are started at the same moment are all added, and never too many are played', async () => {
  const both = await Promise.all([start(), start(), start(), start()]);
  let { live, queue } = await page();
  expect(live).toHaveLength(1);
  expect(queue).toMatchObject({ lanes: 1, left: 4, room: 1996 });
  expect([...ids(live), ...ids(queue.waiting)].toSorted()).toEqual(
    both.toSorted(),
  );
  expect(live[0]).toMatchObject({ by: 'admin', state: 'running' });
  await order({ action: 'lanes', lanes: 2 });
  ({ live, queue } = await page());
  expect(ids(live)).toHaveLength(2);
  expect(ids(queue.waiting)).toHaveLength(2);
  // Both end at once, and two others take their lanes.
  await Promise.all(live.map((run) => sleep(run.id)));
  const after = await page();
  expect(ids(after.live).toSorted()).toEqual(ids(queue.waiting).toSorted());
});

test('the server restarts in the middle of a set, and the next one still follows', async () => {
  const [first, second] = [await start({ games: 2 }), await start()];
  for (let i = 0; i < 6; i++) {
    await sleep(first, 9);
    await abortAllDurableObjects();
  }
  await sleep(first);
  expect(await games(first)).toEqual([
    { place: 1, state: 'won' },
    { place: 2, state: 'won' },
  ]);
  // It started by itself, with an alarm of its own.
  expect(await alarm(second)).not.toBeNull();
  await sleep(second);
  expect(await games(second)).toEqual([{ place: 1, state: 'won' }]);
});

test('a set that cannot be saved is shown as failed, and the next one starts', async () => {
  const [bad, next] = [await start(), await start()];
  await database().exec(
    `CREATE TRIGGER full BEFORE UPDATE ON ai_games WHEN NEW.run='${bad}' AND NEW.state='won' BEGIN SELECT RAISE(ABORT,'no room'); END`,
  );
  await sleep(bad);
  await database().exec('DROP TRIGGER full');
  const { live, queue } = await page();
  expect(ids(live)).toEqual([next]);
  expect(queue.failed).toMatchObject([
    { id: bad, why: 'it could not be saved', by: 'admin' },
  ]);
  await order({ action: 'remove', id: bad });
  expect((await page()).queue.failed).toEqual([]);
});

test('when nobody hears that a set ended, the cron trigger moves the queue on', async () => {
  const [lost, next] = [await start(), await start()];
  await sleep(lost, 3);
  // It is over, and its object is gone before it could say so.
  await runInDurableObject(stub(lost), async (_, state) => {
    await state.storage.deleteAlarm();
    await state.storage.deleteAll();
  });
  await abortAllDurableObjects();
  await database()
    .prepare("UPDATE ai_runs SET state='done' WHERE id=?")
    .bind(lost)
    .run();
  expect(await alarm(next)).toBeNull();
  clock(Date.now() + 3_600_000);
  await keepQueue(database(), Date.now());
  expect(await alarm(next)).not.toBeNull();
  expect(await stateOf(next)).toBe('running');
  // An admin's session does not last that long.
  clock(Date.now() - 3_600_000);
});

test('a paused queue starts nothing, and goes on where it was', async () => {
  await order({ action: 'pause' });
  const [a, b, c] = [await start(), await start(), await start()];
  let now = await page();
  expect(now.live).toEqual([]);
  expect(ids(now.queue.waiting)).toEqual([a, b, c]);
  await order({ action: 'up', id: c });
  await order({ action: 'down', id: a });
  await order({ action: 'remove', id: b });
  // It is first already, so this changes nothing and is not written down.
  await order({ action: 'up', id: c });
  now = await page();
  expect(ids(now.queue.waiting)).toEqual([c, a]);
  expect((await ask('admin', QUEUE, '', { action: 'up', id: b })).status).toBe(
    400,
  );
  expect(
    (await ask('admin', QUEUE, '', { action: 'remove', id: b })).status,
  ).toBe(400);
  await order({ action: 'continue' });
  now = await page();
  expect([ids(now.live), ids(now.queue.waiting)]).toEqual([[c], [a]]);
  // What is played is not taken out with the ones that wait.
  expect(
    (await ask('admin', QUEUE, '', { action: 'remove', id: c })).status,
  ).toBe(400);

  const { results } = await database()
    .prepare(
      `SELECT action,target,parameters FROM admin_audit
       WHERE action LIKE 'ai games queue%' ORDER BY rowid DESC LIMIT 5`,
    )
    .all<{ action: string; target: string; parameters: string }>();
  expect(
    results
      .toReversed()
      .map((r) => [
        r.action.replace('ai games queue ', ''),
        r.target,
        r.parameters,
      ]),
  ).toEqual([
    ['pause', 'AI games queue', '{}'],
    ['up', `ai:${c}`, '{"place":2}'],
    ['down', `ai:${a}`, '{"place":2}'],
    ['remove', `ai:${b}`, '{}'],
    ['continue', 'AI games queue', '{}'],
  ]);
});

const add = (body: object) => ask('admin', '/api/admin/ai-games', '', body);

test('several sets are added with one request and play in its order, and the same request adds them once', async () => {
  await order({ action: 'pause' });
  const sets = [
    settings({ games: 2 }),
    settings({
      script: 'horrorsPlus',
      seats: Array.from({ length: 9 }, (_, i) => defaultSeat(i)),
      storyteller: styleOf('neutral'),
      games: 3,
    }),
    settings({ speed: 4 }),
  ];
  const job = crypto.randomUUID();
  // Pressed twice at once, and once more when no answer came.
  const both = await Promise.all([add({ sets, job }), add({ sets, job })]);
  both.push(await add({ sets, job }));
  const said = await Promise.all(both.map((r) => r.json<{ id: string }>()));
  expect(both.map((r) => r.status)).toEqual([200, 200, 200]);
  const { waiting, left } = (await page()).queue;
  expect(left).toBe(6);
  expect(
    waiting.map((s) => [s.script, s.players, s.style, s.games, s.speed]),
  ).toEqual([
    ['horrors', 5, 'balanced', 2, FAST],
    ['horrorsPlus', 9, 'neutral', 3, FAST],
    ['horrors', 5, 'balanced', 1, 4],
  ]);
  expect(said).toEqual(said.map(() => ({ id: waiting[0].id, waiting: true })));
  expect(waiting.every((s) => s.by === 'admin')).toBe(true);
  // No two of them have the same deals.
  expect(new Set(ids(waiting).map((id) => id.slice(0, 8))).size).toBe(3);
  expect(
    (
      await database()
        .prepare('SELECT action,target,parameters FROM admin_audit WHERE id=?')
        .bind(job)
        .all()
    ).results,
  ).toEqual([
    {
      action: 'ai games start',
      target: 'AI games queue',
      parameters: '{"sets":3,"games":6}',
    },
  ]);
  await order({ action: 'continue' });
  await sleep(waiting[0].id);
  const { live, queue } = await page();
  expect(ids(live)).toEqual([waiting[1].id]);
  expect(ids(queue.waiting)).toEqual([waiting[2].id]);
});

test('one set that is wrong keeps all of them out, and is named', async () => {
  const wrong = settings({ seats: settings().seats.slice(1) });
  const answer = await add({ sets: [settings(), wrong, settings()] });
  expect(answer.status).toBe(400);
  expect(await answer.json()).toMatchObject({ code: 'AI_SET_2' });
  const deals = { run: crypto.randomUUID() };
  expect(
    await (
      await add({ sets: [settings(), settings(), { ...settings(), deals }] })
    ).json(),
  ).toMatchObject({ code: 'AI_SET_3', error: 'There is no such AI game.' });
  for (const body of [
    { sets: [] },
    { sets: 'all' },
    { sets: Array.from({ length: 21 }, () => settings()) },
    { sets: [settings()], job: 'again' },
  ])
    expect((await add(body)).status).toBe(400);
  const { live, queue } = await page();
  expect([...live, ...queue.waiting]).toEqual([]);
});

test('the queue takes 2,000 games and says how many there is room for', async () => {
  await order({ action: 'pause' });
  await database().batch(
    Array.from({ length: 19 }, (_, i) =>
      database()
        .prepare(
          "INSERT INTO ai_runs(id,settings,games,speed,state,created,sort) VALUES (?,?,100,8,'waiting',1,?)",
        )
        .bind(`full-${i}`, JSON.stringify(settings({ games: 100 })), i),
    ),
  );
  await start({ games: 60 });
  const add = (n: number) =>
    ask('admin', '/api/admin/ai-games', '', settings({ games: n }));
  // Sets that go over it are all refused, and the first with no place is named.
  const several = await ask('admin', '/api/admin/ai-games', '', {
    sets: [20, 15, 10].map((n) => settings({ games: n })),
  });
  expect(several.status).toBe(400);
  expect(await several.json()).toMatchObject({
    error:
      'The queue has room for 40 more games, and these are 45. Choose fewer games, or remove a set.',
    code: 'AI_SET_3',
  });
  expect((await page()).queue.left).toBe(1960);
  const over = await add(41);
  expect(over.status).toBe(400);
  expect(await over.json()).toMatchObject({
    error: 'The queue has room for 40 more games, and this is 41.',
    code: 'AI_QUEUE_FULL',
  });
  // Two at once that fit alone and not together.
  const both = await Promise.all([add(30), add(30)]);
  expect(both.map((r) => r.status).toSorted((a, b) => a - b)).toEqual([
    200, 400,
  ]);
  expect((await add(10)).status).toBe(200);
  const full = await add(1);
  expect(await full.json()).toMatchObject({
    error: expect.stringMatching(
      /^The queue is full with 2000 games/,
    ) as string,
  });
  expect((await page()).queue).toMatchObject({ left: 2000, room: 0 });
});

test('the number of sets at once is from one to five', async () => {
  for (const lanes of [0, 6, 1.5, 'all', undefined])
    expect(
      (await ask('admin', QUEUE, '', { action: 'lanes', lanes })).status,
    ).toBe(400);
  expect((await ask('admin', QUEUE, '', { action: 'jump' })).status).toBe(400);
});
