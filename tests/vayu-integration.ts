import test from 'node:test';
import { steps } from './cases.ts';
import type { Body, Command, GameView, Reply, SessionAnswer } from './api.ts';
import { hostFixtureFetch } from './host-fixture.ts';
import { claimSeats } from './claim-seats.ts';
import { settledIn } from './night-answer.ts';
import assert from 'node:assert/strict';
const base = process.env.CT_TEST_URL || 'http://localhost:3000';
async function request<
  P extends string,
  B extends Body | undefined = undefined,
>(path: P, token = '', body?: B) {
  const response = await hostFixtureFetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return {
    status: response.status,
    data: (await response.json()) as Reply<P, B>['data'],
  };
}
async function ok<P extends string, B extends Body | undefined = undefined>(
  path: P,
  token = '',
  body?: B,
) {
  const result = await request(path, token, body);
  assert.equal(result.status, 200, JSON.stringify(result.data));
  return result.data;
}

void test('Vayu sends a visitor on', async (t) => {
  const step = steps(t);
  const created = await ok('/api/session', '', {
    action: 'create',
    name: 'Vayu QA',
  });
  const host = created.token;
  const joins: SessionAnswer[] = [];
  for (let i = 1; i <= 8; i++)
    joins.push(
      await ok('/api/session', '', {
        action: 'join',
        code: created.code,
        name: 'Wind ' + i,
      }),
    );
  await claimSeats(
    base,
    joins.map((s) => s.token),
  );
  let game: GameView = await ok('/api/game', host);
  async function hostAction(command: Command) {
    game = await ok('/api/game', host);
    const result = await ok('/api/game', host, {
      ...command,
      version: game.version,
    });
    game = result.game;
    return result;
  }
  const seat = (n: number) => ok('/api/game', joins[n - 1].token);
  async function submit(n: number, command: Record<string, unknown>) {
    const view = await seat(n);
    assert.ok(view.nightChoice, `seat ${n} should have a choice`);
    return ok('/api/game', joins[n - 1].token, {
      action: 'nightChoice',
      task: view.nightChoice.task,
      round: view.nightChoice.round,
      ...command,
    });
  }
  // Confirms every remaining night task with the form's values.
  async function finishNight() {
    for (let i = 0; i < 40; i++) {
      game = await ok('/api/game', host);
      const control =
        game.controls.find((c) => c.action === 'resolveDeath') ??
        game.controls.find((c) => c.action === 'night');
      if (!control) return;
      const command = {
        action: control.action,
        ...Object.fromEntries(
          control.fields.map((field) => [field.key, field.value ?? '']),
        ),
        choiceId: game.nightConfirmation?.choice?.id ?? '',
        poisonAcknowledged: true,
      };
      await hostAction(
        control.action === 'night' ? settledIn(game, command) : command,
      );
    }
    assert.fail('night tasks did not finish');
  }
  const messages = async (n: number) =>
    (await seat(n)).messages.map((m) => m.text);

  const ids = await step('eight players start with a fixed deal', async () => {
    await hostAction({ action: 'setScript', script: 'holyMoonStars' });
    // Vayu sits beside the Horror; the Halo's visit is the one they move.
    const roles = [
      'astronaut',
      'priest',
      'halo',
      'vayu',
      'grimreaper',
      'polestar',
      'insomniac',
      'astrologist',
    ];
    for (let i = 0; i < roles.length; i++)
      await hostAction({
        action: 'edit',
        player: game.players[i].id,
        name: game.players[i].name,
        seat: i + 1,
        role: roles[i],
        alive: true,
        ghost: true,
      });
    // No curses: the fixed deal is a testing setup. The override never skips the
    // Horror masks, a required pick.
    await hostAction({
      action: 'start',
      bluff1: 'stargazer',
      bluff2: 'oracle',
      bluff3: 'comet',
      override: true,
      reason: 'Vayu integration setup',
    });
    return game.players
      .slice()
      .sort((a, b) => a.seat - b.seat)
      .map((p) => p.id);
  });

  await step('Vayu waits until everybody else has chosen', async () => {
    await submit(3, { target: ids[3] });
    const early = await seat(4);
    assert.equal(early.nightChoice, null);
    assert.equal(
      early.nightNote,
      'Once everyone else has chosen, you learn who is visiting you.',
    );
    // The last other choice opens their round, before the time is over.
    await submit(5, { target: ids[1] });
    game = await ok('/api/game', host);
    assert.equal(
      game.nightNote,
      'Wind 4 (Vayu) is deciding where tonight’s visitors go.',
    );
    // Nobody else can tell that the night waits for one player more.
    for (const n of [1, 3, 5]) {
      const view = await seat(n);
      assert.equal(view.nightNote, null);
      assert.ok(view.serverNow >= (view.nightChoiceDeadline ?? 0));
    }
  });

  await step('Vayu sends the Halo on, and the Halo is not told', async () => {
    const choice = (await seat(4)).nightChoice!;
    assert.deepEqual(
      choice.visitors!.map((v) => v.id),
      [ids[2]],
    );
    await submit(4, { sends: [{ visitor: ids[2], to: ids[0] }] });
    await finishNight();
    assert.ok(
      (await messages(4)).includes(
        'Wind 3 is visiting you tonight. You send Wind 3 to Wind 1.',
      ),
    );
    // One of Vayu's own neighbors is Evil; none of Wind 1's is. The Halo reads
    // the number of the player they reached beside the name they picked.
    const halo = await seat(3);
    assert.ok(
      halo.messages.some((m) =>
        m.text.startsWith('0 of Wind 4’s living neighbors are Evil.'),
      ),
      JSON.stringify(halo.messages.map((m) => m.text)),
    );
    assert.ok(!/Vayu|You send/.test(JSON.stringify(halo.messages)));
  });

  await step('a night without visitors asks Vayu for nothing', async () => {
    await hostAction({ action: 'dawn' });
    await hostAction({
      action: 'overridePhase',
      phase: 'dayReview',
      reason: 'Vayu integration setup',
    });
    await hostAction({
      action: 'finishDay',
      ruling: 'continue',
      override: true,
      reason: 'Vayu integration setup',
    });
    await submit(3, { target: ids[0] });
    await submit(5, { target: ids[2] });
    const view = await seat(4);
    assert.equal(view.nightChoice, null);
    assert.equal(view.nightNote, 'Nobody is visiting you tonight.');
  });
});
