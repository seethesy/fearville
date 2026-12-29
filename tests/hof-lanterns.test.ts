import test from 'node:test';
import assert from 'node:assert/strict';
import { execute, nightChoiceTask, tasks } from '../lib/game/engine.ts';
import { pendingDeath } from '../lib/game/hms.ts';
import { presetById } from '../lib/game/hof/presets.ts';
import { newGame, newPlayer, type Game } from '../lib/game/types.ts';
import { controls, view } from '../lib/game/view.ts';

const host = { id: 'host', host: true };
const roles = [
  'hoflibrarian',
  'watchman',
  'teacher',
  'drifter',
  'detective',
  'carpenter',
  'succubus',
  'monster',
];
const masks = { bluff1: 'doctor', bluff2: 'judge', bluff3: 'vigilante' };

function lobby() {
  const g = newGame('LIGHTS', 'Host');
  const preset = presetById('horrors-8-lanterns')!;
  assert.deepEqual([...preset.roles].sort(), [...roles].sort());
  g.players = roles.map((_, i) => newPlayer('P' + (i + 1), i + 1));
  execute(g, host, { action: 'choosePreset', preset: preset.id }, 0);
  roles.forEach((role, i) =>
    execute(
      g,
      host,
      { action: 'assignRole', player: g.players[i].id, role },
      0,
    ),
  );
  return g;
}

function deal(g: Game) {
  return {
    action: 'start',
    curse_amnesiac: g.players[5].id,
    redHerring: g.players[1].id,
    ...masks,
  };
}

void test('Lanterns requires manual named picks and distinct unused masks', () => {
  const g = lobby();
  const fields = controls(g, host).find((c) => c.action === 'start')!.fields;
  for (const key of ['curse_amnesiac', 'redHerring', ...Object.keys(masks)]) {
    assert.equal(fields.find((f) => f.key === key)?.value, '');
    assert.throws(() =>
      execute(structuredClone(g), host, { ...deal(g), [key]: '' }, 1),
    );
  }
  for (const bluff3 of ['judge', 'watchman', 'psychic'])
    assert.throws(() =>
      execute(structuredClone(g), host, { ...deal(g), bluff3 }, 1),
    );
});

void test('only a saved Psychic may keep that role in a Horrors correction', () => {
  const g = lobby();
  execute(g, host, deal(g), 1);
  const p = g.players[0];
  const edit = { action: 'edit', player: p.id, name: p.name, role: p.role };
  for (const key of ['role', 'shown'])
    assert.throws(
      () => execute(structuredClone(g), host, { ...edit, [key]: 'psychic' }, 2),
      /retired/,
    );
  p.role = p.shown = 'psychic';
  execute(g, host, { ...edit, role: p.role, notes: 'Keep this seat' }, 3);
  assert.ok(tasks(g).some((t) => t.role === 'psychic' && t.player === p.id));
});

void test('a retired Psychic cannot enter a new deal as a mask through an override', () => {
  const g = lobby();
  assert.throws(
    () =>
      execute(
        g,
        host,
        { action: 'configure', ...g.timers, bluff1: 'psychic' },
        1,
      ),
    /retired/,
  );
  assert.throws(
    () =>
      execute(g, host, { ...deal(g), bluff3: 'psychic', override: true }, 1),
    /retired/,
  );
  assert.deepEqual(g.bluffs, []);
});

void test('Lanterns resolves introductions, clues, a fatal attack and a prevented attack in order', () => {
  const g = lobby();
  const seat = (n: number) => g.players[n - 1];
  const id = (n: number) => seat(n).id;
  const player = (n: number) => ({ id: id(n), host: false });
  const last = (n: number) => g.messages.findLast((m) => m.to === id(n))!.text;
  let now = 1;
  const command = (action: string, fields = {}) =>
    execute(g, host, { action, ...fields }, now++);
  const choose = (n: number, target: number, target2?: number) => {
    const { key, round } = nightChoiceTask(g, id(n))!;
    execute(
      g,
      player(n),
      {
        action: 'nightChoice',
        task: key,
        round,
        target: id(target),
        ...(target2 && { target2: id(target2) }),
      },
      now++,
    );
  };
  const resolve = (role: string, fields = {}) => {
    const task = tasks(g).find((t) => !t.done);
    assert.equal(task?.role, role);
    const control = controls(g, host).find((c) => c.action === 'night')!;
    command('night', {
      ...Object.fromEntries(control.fields.map((f) => [f.key, f.value])),
      choiceId: g.nightChoices?.[task!.key]?.id,
      ...fields,
    });
  };
  const nextNight = () => {
    for (const phase of ['discovery', 'discussion', 'nomination']) {
      assert.equal(g.phase, phase);
      command('advance');
    }
    command('finishDay');
    assert.equal(g.phase, 'night');
  };

  execute(g, host, deal(g), now++);
  assert.equal(g.redHerring, id(2));
  assert.equal(seat(2).curse, undefined);
  assert.equal(seat(6).curse, 'amnesiac');
  assert.doesNotMatch(last(6), /Carpenter/);
  assert.equal(view(g, player(7), 1, now).glimpse, null);
  choose(5, 2, 4);
  choose(7, 1);
  resolve('minioninfo');
  resolve('demoninfo');
  assert.deepEqual(
    Object.keys(g.nightIntroductions!).sort(),
    [id(7), id(8)].sort(),
  );
  assert.doesNotMatch(last(7), /masks/i);
  assert.match(last(8), /Doctor, Judge, Vigilante/);
  resolve('succubus');
  resolve('hoflibrarian', {
    target: id(2),
    target2: id(6),
    reveal: 'watchman',
  });
  assert.match(last(1), /P2 and P6.*Watchman/);
  resolve('teacher', { reveal: 'watchman' });
  assert.match(last(3), /P4 and P2.*Watchman/);
  resolve('carpenter');
  assert.equal(last(6), '1.');
  resolve('detective');
  assert.match(last(5), /P2 and P4: Yes/);
  assert.equal(g.hms!.deathQueue.length, 0);
  command('dawn');

  nextNight();
  choose(8, 1);
  choose(7, 2);
  choose(5, 4, 6);
  choose(2, 1);
  resolve('monster');
  assert.equal(g.hms!.deathQueue[0].player, id(1));
  assert.equal(pendingDeath(g), null);
  resolve('succubus');
  resolve('detective');
  assert.match(last(5), /P4 and P6: No/);
  resolve('watchman');
  assert.match(last(2), /P8/);
  resolve('deaths');
  const death = pendingDeath(g)!.id;
  assert.throws(() => command('dawn'), /queued death/);
  command('resolveDeath', { death, monsterFear: id(8) });
  assert.equal(seat(1).alive, false);
  assert.equal(seat(1).publicAlive, true);
  assert.equal(seat(8).fearNight, 3);
  command('dawn');
  assert.deepEqual(g.dawnAnnouncement?.playerIds, [id(1)]);

  nextNight();
  assert.ok(seat(8).feared);
  choose(8, 2);
  choose(7, 2);
  choose(5, 4, 6);
  choose(2, 3);
  for (const role of ['monster', 'succubus', 'detective', 'watchman', 'deaths'])
    resolve(role);
  assert.ok(pendingDeath(g)?.impaired);
  command('resolveDeath', { death: pendingDeath(g)!.id });
  assert.equal(g.hms!.deathQueue.length, 0);
  assert.ok(g.players.every((p) => !p.fearNight));
  command('dawn');
  assert.deepEqual(g.dawnAnnouncement?.playerIds, []);
  assert.ok(seat(2).alive);
});
