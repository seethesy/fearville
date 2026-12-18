// Over HTTP, the Storyteller chooses a role preset, places it on
// the seats, changes one seat and deals. The preset never names a player,
// players never see the role set, and dealing still runs the setup checks.
import { hostFixtureFetch } from './host-fixture.mjs';
import assert from 'node:assert/strict';
import { startPicks } from './start-picks.mjs';
import { placeCommands } from '../lib/staging/role-set.ts';

const base = process.env.CT_TEST_URL || 'http://localhost:3000';
async function call(path, token = '', body) {
  const response = await hostFixtureFetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, data: await response.json() };
}

const created = await call('/api/session', '', {
  action: 'createSandbox',
  name: 'Presets QA',
});
assert.equal(created.status, 200, JSON.stringify(created.data));
const { token } = created.data;
let game = (await call('/api/game', token)).data;
async function act(command, pov) {
  const result = await call('/api/game', token, {
    ...command,
    ...(pov ? { pov } : {}),
    version: game.version,
  });
  game = (await call('/api/game', token)).data;
  return result;
}
const must = async (command) => {
  const result = await act(command);
  assert.equal(result.status, 200, JSON.stringify(result.data));
  return result.data;
};

// A new Sandbox seats 6 in Horrors of Fearville; three dummies make 9.
for (let i = 1; i <= 3; i++)
  await must({ action: 'addDummy', name: `Dummy ${i}` });
assert.equal(game.players.length, 9);
assert.equal(game.roleSet, null);
// No random role set in Horrors of Fearville.
assert.ok(!game.controls.some((c) => c.action === 'randomAssign'));
assert.equal((await act({ action: 'randomAssign' })).status, 400);

// Fear and fire sets the role set and its curse, and no seat.
await must({ action: 'choosePreset', preset: 'horrors-9-fear-and-fire' });
assert.deepEqual(game.roleSet, {
  preset: 'horrors-9-fear-and-fire',
  roles: [
    'detective',
    'doctor',
    'judge',
    'apothecary',
    'mortician',
    'teacher',
    'executioner',
    'basilisk',
    'monster',
  ],
  curses: ['fractured'],
});
assert.ok(game.players.every((p) => !p.role));
// A player's view (the Sandbox point of view) never carries the role set.
const pov = (await call(`/api/game?pov=${game.players[0].id}`, token)).data;
assert.equal(pov.host, false);
assert.equal(pov.roleSet, null);
assert.ok(!JSON.stringify(pov).includes('fear-and-fire'));

// Nothing places the set at random: the Storyteller places each role.
assert.ok(!game.controls.some((c) => c.action === 'shuffleRoles'));
assert.equal((await act({ action: 'shuffleRoles' })).status, 400);
for (const command of placeCommands(game.players, game.roleSet.roles))
  await must(command);
const byName = (a, b) => a.localeCompare(b);
assert.deepEqual(
  game.players.map((p) => p.role).sort(byName),
  [...game.roleSet.roles].sort(byName),
);

// Change one seat: the Teacher becomes a Watchman.
const teacher = game.players.find((p) => p.role === 'teacher');
await must({ action: 'assignRole', player: teacher.id, role: 'watchman' });
assert.equal(game.players.find((p) => p.id === teacher.id).role, 'watchman');
assert.ok(game.roleSet.roles.includes('watchman'));
assert.equal(game.roleSet.preset, null);

// Dealing still runs the setup checks (curse, masks, target, Sinful).
const refused = await act({ action: 'start' });
assert.equal(refused.status, 400);
assert.equal(game.phase, 'lobby');
const fields = game.controls.find((c) => c.action === 'start').fields;
assert.deepEqual(
  fields.filter((f) => f.key.startsWith('curse_')).map((f) => f.key),
  ['curse_fractured'],
);
await must({ action: 'start', ...startPicks(game) });
assert.equal(game.phase, 'night');
assert.equal(game.players.filter((p) => p.curse === 'fractured').length, 1);
console.log('presets integration passed');
