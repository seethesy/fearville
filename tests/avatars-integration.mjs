import { hostFixtureFetch } from './host-fixture.mjs';
import assert from 'node:assert/strict';
import { AVATARS, AVATAR_COLORS, presetAvatar } from '../lib/game/avatars.ts';
const base = process.env.CT_TEST_URL || 'http://localhost:3000';
async function call(path, token, body) {
  const r = await hostFixtureFetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: r.status, data: await r.json() };
}
const created = await call('/api/session', '', {
  action: 'createSandbox',
  name: 'Avatar uniqueness QA',
});
assert.equal(created.status, 200);
const token = created.data.token;
let game = (await call('/api/game', token)).data;
async function act(command) {
  const r = await call('/api/game', token, {
    ...command,
    version: game.version,
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  game = r.data.game;
  return r;
}
await act({ action: 'addDummy', name: 'First' });
await act({ action: 'addDummy', name: 'Second' });
assert.equal(
  new Set(game.players.map((p) => p.avatar)).size,
  game.players.length,
);
const ids = game.players.slice(0, 2).map((p) => p.id);
// FEAR-44: a preset is an avatar and color pair; find one nobody uses.
const free = AVATARS.flatMap((a) =>
  AVATAR_COLORS.map((c) => presetAvatar(a.id, c.id)),
).find((preset) => game.players.every((p) => p.avatar !== preset));
const race = await Promise.all(
  ids.map((pov) =>
    call('/api/game', token, {
      action: 'setAvatar',
      avatar: free,
      pov,
      version: game.version,
    }),
  ),
);
assert.equal(race.filter((r) => r.status === 200).length, 1);
assert.ok(
  race
    .filter((r) => r.status !== 200)
    .every((r) => [400, 409].includes(r.status)),
);
game = (await call('/api/game', token)).data;
assert.equal(game.players.filter((p) => p.avatar === free).length, 1);
const loser = game.players.find((p) => p.avatar !== free);
const duplicate = await call('/api/game', token, {
  action: 'setAvatar',
  avatar: free,
  pov: loser.id,
  version: game.version,
});
assert.equal(duplicate.status, 400);
assert.match(duplicate.data.error, /already taken/);
// The same avatar on another color is allowed.
const [freeAvatar] = free.split(':');
const otherColor = AVATAR_COLORS.map((c) =>
  presetAvatar(freeAvatar, c.id),
).find((preset) => game.players.every((p) => p.avatar !== preset));
await act({ action: 'setAvatar', avatar: otherColor, pov: loser.id });
assert.equal(game.players.find((p) => p.id === loser.id).avatar, otherColor);
await act({ action: 'overridePhase', phase: 'night' });
const locked = await call('/api/game', token, {
  action: 'setAvatar',
  avatar: loser.avatar,
  deathEffect: 'embers',
  pov: loser.id,
  version: game.version,
});
assert.equal(locked.status, 400);
assert.match(locked.data.error, /pregame lobby/);
console.log(
  'PASS: unique join defaults, simultaneous preset claims, duplicate rejection, and in-game cosmetic lock over HTTP.',
);
