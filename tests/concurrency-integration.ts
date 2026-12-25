import test from 'node:test';
import { steps } from './cases.ts';
import type { Body, Reply } from './api.ts';
import assert from 'node:assert/strict';
import { hostFixtureFetch } from './host-fixture.ts';

const base = process.env.CT_TEST_URL || 'http://localhost:3000';
async function call<P extends string, B extends Body | undefined = undefined>(
  path: P,
  token = '',
  body?: B,
) {
  const response = await hostFixtureFetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return {
    status: response.status,
    data: (await response.json()) as Reply<P, B>['data'],
  };
}

void test('Commands sent from an out-of-date view', async (t) => {
  const step = steps(t);

  const { code, token, initial, joined, player } = await step(
    'a player joins after the Storyteller reads the table',
    async () => {
      const created = await call('/api/session', '', {
        action: 'create',
        name: 'Concurrency Host',
      });
      assert.equal(created.status, 200, JSON.stringify(created.data));
      const { code, token } = created.data;
      const initial = await call('/api/game', token);
      assert.equal(initial.status, 200);
      const joined = await call('/api/session', '', {
        action: 'join',
        code,
        name: 'First Player',
      });
      assert.equal(joined.status, 200, JSON.stringify(joined.data));
      const latest = await call('/api/game', token);
      assert.equal(latest.status, 200);
      assert.ok(latest.data.version > initial.data.version);
      const player = latest.data.players[0];
      return { code, token, initial, joined, player };
    },
  );

  const safe = await step(
    'assigning a role from the old view is accepted',
    async () => {
      const safe = await call('/api/game', token, {
        action: 'assignRole',
        player: player.id,
        role: 'mortician',
        version: initial.data.version,
      });
      assert.equal(safe.status, 200, JSON.stringify(safe.data));
      assert.equal(safe.data.game.players[0].role, 'mortician');
      return safe;
    },
  );

  const { second, mergedEdit } = await step(
    'an edit from an old form keeps what it did not change',
    async () => {
      const edit = safe.data.game.controls.find(
        (control) =>
          control.action === 'edit' && control.fields[0]?.value === player.id,
      );
      assert.ok(edit);
      const baseFields = Object.fromEntries(
        edit.fields.map((field) => [field.key, field.value ?? '']),
      );
      const second = await call('/api/session', '', {
        action: 'join',
        code,
        name: 'Second Player',
      });
      assert.equal(second.status, 200, JSON.stringify(second.data));
      const mergedEdit = await call('/api/game', token, {
        ...baseFields,
        action: 'edit',
        notes: 'Keep this private reminder',
        base: baseFields,
        version: safe.data.game.version,
      });
      assert.equal(mergedEdit.status, 200, JSON.stringify(mergedEdit.data));
      assert.equal(
        mergedEdit.data.game.players[0].notes,
        'Keep this private reminder',
      );
      return { second, mergedEdit };
    },
  );

  await step('roles assigned at the same time are all kept', async () => {
    const simultaneous = await Promise.all(
      mergedEdit.data.game.players.slice(0, 2).map((seat, index) =>
        call('/api/game', index === 0 ? joined.data.token : second.data.token, {
          action: 'setAvatar',
          avatar: seat.avatar,
          version: initial.data.version,
        }),
      ),
    );
    for (const result of simultaneous)
      assert.equal(result.status, 200, JSON.stringify(result.data));
  });

  await step('starting from an old view is refused', async () => {
    const guarded = await call('/api/game', token, {
      action: 'start',
      version: initial.data.version,
    });
    assert.equal(guarded.status, 409);
    assert.match(guarded.data.error, /table changed/i);
  });

  const quiet = await step(
    'commands that depend on the whole table are refused after a join',
    async () => {
      // A setup or lifecycle command is decided from the whole lobby. Carrying
      // the lobby's phase does not let it through once someone has joined.
      const stale = (await call('/api/game', token)).data.version;
      const third = await call('/api/session', '', {
        action: 'join',
        code,
        name: 'Third Player',
      });
      assert.equal(third.status, 200, JSON.stringify(third.data));
      for (const command of [
        { action: 'start' },
        { action: 'configure', discussion: 90 },
        { action: 'randomAssign' },
        { action: 'setScript', script: 'celestials' },
      ]) {
        const refused = await call('/api/game', token, {
          ...command,
          phaseToken: '0:0:lobby',
          version: stale,
        });
        assert.equal(refused.status, 409, command.action);
        assert.match(refused.data.error, /table changed/i);
      }
      const quiet = (await call('/api/game', token)).data;
      assert.equal(quiet.phase, 'lobby');
      assert.equal(quiet.players.length, 3);
      return quiet;
    },
  );

  await step(
    "a player's avatar change does not block the Storyteller's timers",
    async () => {
      // A change that setup is not decided on, here a player's avatar, moves the
      // table on without making the Storyteller's setup command stale. The setup
      // change itself does.
      const avatar = await call('/api/game', joined.data.token, {
        action: 'setAvatar',
        avatar: quiet.players[0].avatar,
      });
      assert.equal(avatar.status, 200, JSON.stringify(avatar.data));
      assert.ok(
        (await call('/api/game', token)).data.version > quiet.version,
        'the avatar change is a new revision',
      );
      const timers = Object.fromEntries(
        quiet.controls
          .find((control) => control.action === 'configure')!
          .fields.map((field) => [field.key, field.value ?? '']),
      );
      assert.notEqual(timers.discussion, '1:30');
      const unaffected = await call('/api/game', token, {
        ...timers,
        action: 'configure',
        discussion: 90,
        version: quiet.version,
      });
      assert.equal(unaffected.status, 200, JSON.stringify(unaffected.data));
      assert.equal(
        unaffected.data.game.controls
          .find((control) => control.action === 'configure')!
          .fields.find((field) => field.key === 'discussion')!.value,
        '1:30',
      );
    },
  );

  const after = await step(
    'changing the script from an old view is refused',
    async () => {
      const overtaken = await call('/api/game', token, {
        action: 'setScript',
        script: 'celestials',
        phaseToken: '0:0:lobby',
        version: quiet.version,
      });
      assert.equal(overtaken.status, 409, JSON.stringify(overtaken.data));
      const after = (await call('/api/game', token)).data;
      assert.equal(after.script ?? 'horrors', 'horrors');
      return after;
    },
  );

  await step(
    'a preview leaves its request id free for the real command',
    async () => {
      // A preview changes nothing and leaves no receipt: the real command sent
      // under the same request id runs, and only a retry of that is answered
      // from its receipt.
      const requestId = 'preview-then-real';
      const assign = (role: string, extra = {}) =>
        call('/api/game', token, {
          action: 'assignRole',
          player: player.id,
          role,
          requestId,
          version: after.version,
          ...extra,
        });
      const roleNow = async () =>
        (await call('/api/game', token)).data.players.find(
          (p) => p.id === player.id,
        )!.role;
      const previewed = await assign('teacher', { preview: true });
      assert.equal(previewed.status, 200, JSON.stringify(previewed.data));
      assert.equal(previewed.data.game, undefined);
      assert.equal(await roleNow(), 'mortician');
      const refusedPreview = await assign('not-a-role', { preview: true });
      assert.equal(
        refusedPreview.status,
        400,
        JSON.stringify(refusedPreview.data),
      );
      const real = await assign('teacher');
      assert.equal(real.status, 200, JSON.stringify(real.data));
      assert.equal(await roleNow(), 'teacher');
      const retried = await assign('judge');
      assert.equal(retried.status, 200, JSON.stringify(retried.data));
      assert.equal(await roleNow(), 'teacher');
    },
  );
});
