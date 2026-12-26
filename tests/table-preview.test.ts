// What a table says of itself to someone with its code, and the facts beside
// the way back in.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  holdsSeat,
  previewTable,
  STARTED,
  tableCode,
  tableFacts,
} from '../lib/game/preview.ts';
import { newSandboxGame } from '../lib/game/sandbox.ts';
import { newAutomaticGame } from '../lib/game/storyteller/table.ts';
import { newGame, newPlayer } from '../lib/game/types.ts';

function lobby(players: number) {
  const game = newGame('123456', 'Mara');
  for (let i = 1; i <= players; i++)
    game.players.push({ ...newPlayer(`Secret name ${i}`, i), role: 'witch' });
  return game;
}

void test('a lobby names its Storyteller, script and seated count and nothing else', () => {
  const preview = previewTable(lobby(7));
  assert.deepEqual(preview, {
    code: '123456',
    hostName: 'Mara',
    hostAvatar: 'scarf:sea',
    script: 'horrors',
    scriptName: 'Horrors of Fearville',
    players: 7,
    seats: 10,
    lobby: true,
  });
  assert.doesNotMatch(JSON.stringify(preview), /Secret|witch/);
});

void test('a full table is still a known table and says it is full', () => {
  const preview = previewTable(lobby(10));
  assert.equal(preview?.hostName, 'Mara');
  assert.match(preview?.refusal ?? '', /This table is full/);
});

void test('a started game says so and tells a stranger nothing more', () => {
  const game = lobby(7);
  game.phase = 'night';
  game.night = 2;
  const preview = previewTable(game);
  assert.equal(preview?.lobby, false);
  assert.equal(preview?.refusal, STARTED);
  assert.ok(!('night' in preview!) && !('phase' in preview!));
});

void test('a finished game and a sandbox are no table to a stranger', () => {
  const ended = lobby(7);
  ended.phase = 'ended';
  assert.equal(previewTable(ended), null);
  assert.equal(previewTable(newSandboxGame('123456', 'Mara')), null);
});

void test('whoever holds a seat is let back in, whatever the phase', () => {
  for (const phase of ['lobby', 'night', 'ended'] as const) {
    const game = lobby(10);
    game.phase = phase;
    const mine = [{ player: game.players[0].id, host: 0 }];
    const preview = previewTable(game, mine);
    assert.equal(preview?.seated, true, phase);
    assert.equal(preview?.refusal, undefined, phase);
    assert.equal(
      previewTable(game, [{ player: 'host', host: 1 }])?.seated,
      true,
    );
    game.players[0].departed = true;
    assert.equal(holdsSeat(game, mine), false);
  }
});

void test('a table the AI Storyteller runs carries its notice, not its organizer', () => {
  const { game } = newAutomaticGame('123456', 'Secret name', 'account');
  const preview = previewTable(game);
  assert.equal(preview?.hostName, 'AI Storyteller');
  assert.equal(preview?.notice?.storyteller, 'ai');
  assert.equal(preview?.players, 1);
  assert.doesNotMatch(JSON.stringify(preview), /Secret|account/);
});

void test('players who left are not counted', () => {
  const game = lobby(6);
  game.players[2].departed = true;
  assert.equal(tableFacts(game).players, 5);
});

void test('only six digits or six letters can be a code', () => {
  assert.equal(tableCode(' abcdef '), 'ABCDEF');
  assert.equal(tableCode('012345'), '012345');
  for (const wrong of ['12345', '1234567', 'ABC123', '', null, undefined])
    assert.equal(tableCode(wrong), '');
});
