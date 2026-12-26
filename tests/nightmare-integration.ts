import test from 'node:test';
import { steps } from './cases.ts';
import type { Body, Command, GameView, Reply, SessionAnswer } from './api.ts';
import { hostFixtureFetch } from './host-fixture.ts';
import { nightChoiceWindowClosed } from './wait-for.ts';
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

void test('An executed Nightmare', async (t) => {
  const step = steps(t);
  const created = await ok('/api/session', '', {
    action: 'create',
    name: 'Nightmare QA',
  });
  const host = created.token;
  const joins: SessionAnswer[] = [];
  for (let i = 1; i <= 8; i++)
    joins.push(
      await ok('/api/session', '', {
        action: 'join',
        code: created.code,
        name: 'Dream ' + i,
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

  await step('eight players start with a fixed deal', async () => {
    // The Prophet and Nightmare are Plus-only, which seats 8 or more.
    await hostAction({ action: 'setScript', script: 'celestialsPlus' });
    // An executed Nightmare visits a player who picks players at night,
    // learns their role, and once on a later night sends their visit elsewhere.
    // Seats 6-8 only gather information, so they never change the plot.
    const roles = [
      'astronaut',
      'prophet',
      'halo',
      'nightmare',
      'miasma',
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
    await hostAction({
      action: 'configure',
      nightChoice: 5,
      discovery: 300,
      discussion: 120,
      nomination: 120,
      defense: 30,
      voting: 30,
    });
    // No curses: the fixed deal is a testing setup. The override never skips the
    // Horror masks, a required pick.
    await hostAction({
      action: 'start',
      bluff1: 'stargazer',
      bluff2: 'oracle',
      bluff3: 'eclipse',
      override: true,
      reason: 'Nightmare integration setup',
    });
  });
  async function submit(seat: number, command: Record<string, unknown>) {
    const view = await ok('/api/game', joins[seat - 1].token);
    assert.ok(view.nightChoice, `seat ${seat} should have a choice`);
    return ok('/api/game', joins[seat - 1].token, {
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
  const messages = async (seat: number) =>
    (await ok('/api/game', joins[seat - 1].token)).messages.map((m) => m.text);

  const ids = await step('the Nightmare is executed on day 1', async () => {
    // Dawn waits for the players' night-choice window.
    await nightChoiceWindowClosed(() => ok('/api/game', host), game.version);
    await hostAction({
      action: 'dawn',
      override: true,
      reason: 'Nightmare integration setup',
    });
    await hostAction({
      action: 'overridePhase',
      phase: 'dayReview',
      reason: 'Nightmare integration setup',
    });
    const ids = game.players.map((player) => player.id);
    await hostAction({
      action: 'execute',
      target: ids[3],
      override: true,
      reason: 'Nightmare integration setup',
    });
    game = await ok('/api/game', host);
    const death = game.controls.find(
      (control) => control.action === 'resolveDeath',
    );
    assert.ok(death);
    await hostAction({
      action: 'resolveDeath',
      ...Object.fromEntries(
        death.fields.map((field) => [field.key, field.value ?? '']),
      ),
    });
    await hostAction({
      action: 'finishDay',
      ruling: 'continue',
      override: true,
      reason: 'Nightmare integration setup',
    });
    return ids;
  });

  await step(
    'night 2: the Nightmare haunts the Halo and the Horror learns whom',
    async () => {
      // Night 2: the dead Nightmare visits the Halo and binds.
      const first = await ok('/api/game', joins[3].token);
      assert.match(first.nightChoice!.label, /If they pick players at night/);
      await submit(4, { target: ids[2] });
      await submit(3, { target: ids[0] });
      await submit(5, { target: ids[0] });
      await finishNight();
      assert.ok(
        (await messages(4)).some((m) => m.startsWith('Dream 3 is the Halo.')),
        'the Nightmare learns the role',
      );
      assert.ok(
        (await messages(5)).includes('The Nightmare haunts Dream 3, the Halo.'),
        'the Horror learns who is haunted',
      );
      assert.ok(
        !(await messages(3)).some((m) => /Nightmare/.test(m)),
        'the haunted player is not told',
      );
      await hostAction({ action: 'dawn' });
      await hostAction({
        action: 'overridePhase',
        phase: 'dayReview',
        reason: 'Nightmare integration setup',
      });
      await hostAction({
        action: 'finishDay',
        ruling: 'continue',
        override: true,
        reason: 'Nightmare integration setup',
      });
    },
  );

  await step(
    "night 3: the Nightmare sends the Halo's visit elsewhere",
    async () => {
      // Night 3: the Nightmare may send the Halo's visit elsewhere, once.
      const later = await ok('/api/game', joins[3].token);
      assert.equal(later.nightChoice!.optional, true);
      assert.match(later.nightChoice!.label, /Dream 3’s visit/);
      await submit(4, { target: ids[4] });
      await submit(3, { target: ids[1] });
      await submit(5, { target: ids[1] });
      const haunted = await ok('/api/game', joins[2].token);
      assert.ok(
        !JSON.stringify(haunted).includes('visit goes to'),
        'the redirect stays private',
      );
      await finishNight();
      assert.ok(
        (await messages(4)).includes(
          'Tonight Dream 3’s visit goes to Dream 5.',
        ),
      );
      // The Halo is told about the player they picked, not where the visit went.
      assert.ok(
        (await messages(3)).some((m) =>
          /of Dream 2’s living neighbors/.test(m),
        ),
      );
    },
  );
});
