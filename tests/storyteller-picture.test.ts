// The Storyteller's own picture at a table: who sees it, when it changes and
// what a game stored without one shows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { anonymiseSeat } from '../lib/accounts/deletion.ts';
import {
  AI_STORYTELLER_AVATAR,
  DEFAULT_AVATAR,
  hostPicture,
} from '../lib/game/avatars.ts';
import { execute } from '../lib/game/engine.ts';
import { recapOf, returnToLobby } from '../lib/game/lobby.ts';
import { savedGame } from '../lib/game/saved-state.ts';
import { newAutomaticGame } from '../lib/game/storyteller/table.ts';
import { newGame, newPlayer, type Game } from '../lib/game/types.ts';
import { view } from '../lib/game/view.ts';

const HOST = { id: 'host', host: true };
const PHOTO = 'data:image/jpeg;base64,/9j/AA==';

function table(avatar?: string) {
  const g = newGame('123456', 'Mara', { avatar });
  g.players = [
    { ...newPlayer('Ada', 1), avatar: 'wizard:gold' },
    { ...newPlayer('Bea', 2), avatar: 'witch:rose' },
  ];
  return g;
}
const picture = (g: Game, avatar: unknown) =>
  execute(g, HOST, { action: 'setAvatar', avatar } as never, 1);
const shown = (g: Game, actor: Parameters<typeof view>[1]) =>
  view(g, actor, 1, 1).hostAvatar;

void test('players, observers and the Storyteller see the picture the table opened with', () => {
  const g = table('witch:gold');
  for (const actor of [
    HOST,
    { id: g.players[0].id, host: false },
    { id: 'watcher', host: false, observer: true },
  ])
    assert.equal(shown(g, actor), 'witch:gold');
});

void test('the Storyteller changes it in the lobby, a photo included, and it stays with the game', () => {
  const g = table();
  picture(g, PHOTO);
  assert.equal(shown(g, { id: g.players[0].id, host: false }), PHOTO);
  assert.equal(recapOf(g, 5).hostAvatar, PHOTO);
  assert.equal(recapOf(g, 5).hostName, 'Mara');
  returnToLobby(g, 9);
  assert.equal(g.hostAvatar, PHOTO);
  assert.equal(g.recaps?.[0].hostAvatar, PHOTO);
});

void test('it is locked once the game starts and checked like any picture', () => {
  const g = table();
  assert.throws(
    () => picture(g, 'data:image/jpeg;base64,/9j/' + 'A'.repeat(16000)),
    /small JPEG/,
  );
  assert.throws(() => picture(g, 'https://example.com/me.jpg'), /small JPEG/);
  g.phase = 'night';
  assert.throws(() => picture(g, 'witch:gold'), /only be changed in the lobby/);
});

void test('the Storyteller takes no seat and no player’s character and color', () => {
  const g = table();
  picture(g, 'wizard:gold');
  assert.equal(g.players.length, 2);
  assert.equal(g.players[0].avatar, 'wizard:gold');
  const actor = { id: g.players[1].id, host: false };
  assert.ok(!view(g, actor, 1, 1).players.some((p) => p.id === 'host'));
  // A player may also use the pair the Storyteller shows.
  picture(g, 'scarf:moss');
  execute(g, actor, { action: 'setAvatar', avatar: 'scarf:moss' }, 2);
  assert.equal(g.players[1].avatar, 'scarf:moss');
});

void test('a game stored without a picture opens with the default one', () => {
  const g = table();
  g.phase = 'night';
  const stored = savedGame(JSON.stringify(g));
  assert.equal(stored.hostAvatar, undefined);
  assert.equal(
    shown(stored, { id: g.players[0].id, host: false }),
    DEFAULT_AVATAR,
  );
  // A picture the app no longer draws falls back as well.
  assert.equal(hostPicture({ hostAvatar: 'gone' }), DEFAULT_AVATAR);
});

void test('the AI Storyteller has one picture that nobody changes', () => {
  const { game: g } = newAutomaticGame('123456', 'Ada', 'account');
  assert.equal(
    shown(g, { id: g.players[0].id, host: false }),
    AI_STORYTELLER_AVATAR,
  );
  assert.throws(() => picture(g, 'witch:gold'), /runs itself/);
});

void test('a deleted account leaves no photo of its Storyteller behind', () => {
  const g = table(PHOTO);
  const out = anonymiseSeat(
    { ...g, recaps: [recapOf(g, 5)] } as never,
    'host',
    'Mara',
  ) as unknown as Game;
  assert.doesNotMatch(JSON.stringify(out), /image\/jpeg/);
});

void test('an account brings its scene to the seat it takes', () => {
  const { player } = newAutomaticGame('123456', 'Ada', 'account', {
    avatar: 'witch:gold',
    backdrop: 'lake',
    deathEffect: 'spirit',
  });
  assert.equal(player.avatar, 'witch:gold');
  assert.equal(player.backdrop, 'lake');
});
