import { expect, test } from 'vitest';
import { execute, tasks } from '@/lib/game/engine';
import type { DawnPlan } from '@/lib/game/dawn-plan';
import { enqueueDeath } from '@/lib/game/rules/night';
import type { Command, Game } from '@/lib/game/types';
import { connect, openTable, until } from './table';

/** Night 2 with every task done and one player attacked by the Monster. */
async function openDawn() {
  let victim = '';
  const table = await openTable('night-2-no-rite', (game: Game, now) => {
    const host = { id: 'host', host: true };
    game.nightChoiceTasks = [];
    while (tasks(game).some((t) => !t.done))
      execute(game, host, { action: 'nightSkip' }, now);
    victim = game.players.find((p) => p.role === 'judge')!.id;
    enqueueDeath(game, victim, 'Monster', { by: 'monster' });
  });
  return { table, victim, night: 2 };
}

test('the dawn is worked out over the connection, refused as a whole and announced as a whole', async () => {
  const { table, victim, night } = await openDawn();
  const teller = await connect(table, table.host);
  const player = await connect(table, table.first);
  await until(() => player.frames.length === 2);
  const before = await table.stored();
  const alive = (game: Game) => game.players.filter((p) => p.alive).length;
  const dawn = (more: Partial<Command>): Command => ({
    action: 'announceDawn',
    night,
    deaths: [victim],
    kill: [],
    spare: [],
    picks: {},
    viewByPush: true,
    ...more,
  });

  // A preview answers in the reply, though the page takes views by push.
  teller.send('look-1', dawn({ preview: true }));
  const look = await teller.reply('look-1');
  const plan = look!.data!.dawn as DawnPlan;
  expect(plan.announced).toEqual([victim]);
  expect(plan.missing).toMatch(/^Choose which neighbor/);
  const ask = plan.events[0].asks[0];

  // The neighbor is not chosen yet, so nobody dies.
  teller.send('dawn-1', dawn({}));
  expect(await teller.reply('dawn-1')).toMatchObject({
    ok: false,
    error: plan.missing,
  });
  expect((await table.stored())!.game).toEqual(before!.game);
  expect(player.frames).toHaveLength(2);

  const picks = { [victim]: { [ask.key]: ask.options![0].value } };
  teller.send('dawn-2', dawn({ picks }));
  expect(await teller.reply('dawn-2')).toMatchObject({ ok: true });
  // One change reaches every device: the day, with its dead.
  await until(() => player.frames.length === 3);
  const { game } = (await table.stored())!;
  expect(game.phase).toBe('discovery');
  expect(alive(game)).toBe(alive(before!.game) - 1);
  expect(player.frames[2]).toMatchObject({ type: 'view', cause: 'dawn-2' });
});

test('a player can neither look at the dawn nor announce it', async () => {
  const { table, victim, night } = await openDawn();
  const player = await connect(table, table.first);
  for (const preview of [true, false]) {
    const id = `dawn-${String(preview)}`;
    player.send(id, {
      action: 'announceDawn',
      night,
      deaths: [victim],
      preview,
    });
    const reply = await player.reply(id);
    expect(reply!.ok).toBe(false);
    expect(JSON.stringify(reply)).not.toContain(victim);
  }
});
