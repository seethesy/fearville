// Games played once more on the server, and the templates every admin shares.
import { expect, test } from 'vitest';
import { database } from '@/db';
import type { Kept } from '@/lib/ai-games/again';
import { orderOf, runOf } from '@/lib/ai-games/draft';
import { againDraft } from '@/lib/ai-games/reopen';
import { defaultSeat, type RunSettings } from '@/lib/ai-games/settings';
import type { Template } from '@/lib/ai-games/templates';
import { admin, aiAdmin, ask, settings, sleep, start } from './ai-admin';

aiAdmin();
const AGAIN = '/api/admin/ai-games/again';
const TEMPLATES = '/api/admin/ai-games/templates';

/** Every game of a set as it went, without what is another each time. */
async function played(run: string) {
  const { results } = await database()
    .prepare(
      `SELECT g.id,g.seed,g.winner,g.day,g.reason,g.table_ms,g.enjoyment,
       (SELECT group_concat(s.name||s.role||s.curse||s.archetype||s.skill||s.votes)
        FROM ai_game_seats s WHERE s.game=g.id) AS seats
       FROM ai_games g WHERE g.run=? ORDER BY g.place`,
    )
    .bind(run)
    .all<{ id: number; seed: string; winner: string }>();
  return results.map(({ id: _, ...game }) => game);
}
const idOf = async (run: string) =>
  (await database()
    .prepare('SELECT id FROM ai_games WHERE run=? AND place=1')
    .bind(run)
    .first<number>('id'))!;
const begin = async (body: object) => {
  const { id } = await admin<{ id: string }>('/api/admin/ai-games', '', body);
  await sleep(id);
  return id;
};

test('the same deals give the same games with the same winners', async () => {
  const id = await start({ games: 2 });
  await sleep(id);
  const kept = await admin<Kept>(AGAIN, `?set=${id}`);
  expect(kept).toMatchObject({ run: id, games: 2, game: null });
  const next = await begin(orderOf(againDraft(kept, 'set', true)));
  expect(await played(next)).toEqual(await played(id));
});

test('new deals are of the same settings and other seeds', async () => {
  const id = await start();
  const kept = await admin<Kept>(AGAIN, `?set=${id}`);
  const next = await begin(orderOf(againDraft(kept)));
  await sleep(id);
  const [[old], [now]] = [await played(id), await played(next)];
  expect(now.seed).not.toBe(old.seed);
  const settingsOf = async (run: string) =>
    (await admin<Kept>(AGAIN, `?set=${run}`)).settings;
  expect(await settingsOf(next)).toEqual(await settingsOf(id));
});

test('one game of a set is played again with its own players, then with new deals', async () => {
  const id = await start({ games: 2 });
  await sleep(id);
  const [first] = await played(id);
  const game = await idOf(id);
  const kept = await admin<Kept>(AGAIN, `?game=${game}`);
  const draft = againDraft(kept, 'game', true);
  expect(runOf(draft).seats.every((s) => s.cpu.archetype && s.cpu.skill)).toBe(
    true,
  );
  expect(runOf(againDraft(kept, 'set')).seats[0].cpu.archetype).toBe('');
  // The deals are known by the game, also once it is not there any more.
  const next = await begin(orderOf({ ...draft, games: 2 }));
  const again = await played(next);
  expect(again[0]).toEqual(first);
  expect(again[1].seed).not.toBe(first.seed);
  // And a set that was itself played again hands its deals on.
  const third = await admin<Kept>(AGAIN, `?set=${next}`);
  const last = await begin(
    orderOf({ ...againDraft(third, 'set', true), games: 1 }),
  );
  expect(await played(last)).toEqual([first]);
});

test('a set of an older build can be played again', async () => {
  const id = crypto.randomUUID();
  const old: RunSettings = settings();
  old.seats = old.seats.map((s, i) => ({
    ...s,
    cpu: {
      archetype: (['Sleuth', 'Leader', 'Quiet'] as const)[i % 3],
      skill: 'Casual',
      randomness: 20,
    },
  }));
  await database()
    .prepare(
      "INSERT INTO ai_runs(id,settings,games,speed,state,created) VALUES (?,?,1,8,'done',1)",
    )
    .bind(id, JSON.stringify(old))
    .run();
  const kept = await admin<Kept>(AGAIN, `?set=${id}`);
  const next = await begin(orderOf(againDraft(kept, 'set', true)));
  const [game] = await played(next);
  expect(game.seed).toBe(`${id.replaceAll('-', '').slice(0, 10)}-1`);
  expect(game.winner).toBeTruthy();
});

test('games that are not there cannot be played again', async () => {
  for (const query of ['', '?game=99999', '?set=nothing'])
    expect((await ask('admin', AGAIN, query)).status, query).toBe(404);
  for (const deals of [{ run: 'nothing' }, { run: 'x', game: 99999 }, null])
    expect(
      (await ask('admin', '/api/admin/ai-games', '', { ...settings(), deals }))
        .status,
    ).toBe(404);
});

type All = { id: string; templates: Template[] };
// The allowlist admits one address, so these are one admin on two devices.
// Templates are kept without an owner, so any other admin has the same ones.
test('templates are shared, and nobody writes over a change they have not seen', async () => {
  const save = (name: string) =>
    ask('admin', TEMPLATES, '', { action: 'save', name, settings: settings() });
  const saved = await save('  Two   Experts ');
  const { id, templates } = await saved.json<All>();
  expect(templates).toEqual([
    { id, name: 'Two Experts', settings: settings(), revision: 1 },
  ]);
  const seen = async () => (await admin<All>(TEMPLATES)).templates;
  expect(await seen()).toEqual(templates);

  // Names are one of a kind, whoever and however.
  const taken = await save('two experts');
  expect(taken.status).toBe(400);
  expect(await taken.json()).toMatchObject({
    error: expect.stringContaining('Two Experts already') as string,
  });
  expect((await save(' ')).status).toBe(400);

  const update = (revision: number, games: number) =>
    ask('admin', TEMPLATES, '', {
      action: 'update',
      id,
      revision,
      settings: settings({ games }),
    });
  expect((await update(1, 7)).status).toBe(200);
  const late = await update(1, 9);
  expect(late.status).toBe(409);
  expect(await late.json()).toMatchObject({ code: 'AI_TEMPLATE_CHANGED' });
  expect((await seen())[0]).toMatchObject({
    revision: 2,
    settings: { games: 7 },
  });
  // Two at the very same moment: one of them is told.
  const both = await Promise.all([update(2, 3), update(2, 4)]);
  expect(both.map((r) => r.status).toSorted((a, b) => a - b)[0]).toBe(200);
  expect(both.filter((r) => r.ok)).toHaveLength(1);

  const rename = { action: 'rename', id, revision: 3, name: 'Three Experts' };
  await admin(TEMPLATES, '', rename);
  const other = await (await save('Two Experts')).json<All>();
  expect(other.templates.map((t) => t.name)).toEqual([
    'Three Experts',
    'Two Experts',
  ]);
  const back = { ...rename, revision: 4, name: 'two experts' };
  expect((await ask('admin', TEMPLATES, '', back)).status).toBe(400);
  await admin(TEMPLATES, '', { action: 'delete', id, revision: 4 });
  expect(await seen()).toHaveLength(1);
  const gone = { action: 'delete', id, revision: 4 };
  expect((await ask('admin', TEMPLATES, '', gone)).status).toBe(404);

  const { results } = await database()
    .prepare(
      'SELECT admin,action,parameters FROM admin_audit WHERE target=? ORDER BY at,rowid',
    )
    .bind(`AI template ${id}`)
    .all<{ admin: string; action: string; parameters: string }>();
  expect(
    results.map((r) => [
      r.admin,
      r.action.replace('ai games template ', ''),
      (JSON.parse(r.parameters) as { template: string }).template,
    ]),
  ).toEqual([
    ['admin', 'save', 'Two Experts'],
    ['admin', 'update', 'Two Experts'],
    ['admin', 'update', 'Two Experts'],
    ['admin', 'rename', 'Three Experts'],
    ['admin', 'delete', 'Three Experts'],
  ]);
});

test('a template keeps only settings that can be played', async () => {
  const wrong = { ...settings(), seats: [defaultSeat(0)] };
  for (const body of [
    { action: 'save', name: 'Alone', settings: wrong },
    { action: 'copy', name: 'Alone' },
    { action: 'delete', id: 'nothing', revision: 1 },
  ])
    expect((await ask('admin', TEMPLATES, '', body)).ok).toBe(false);
});
