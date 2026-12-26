import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countDiffers,
  leaderText,
  swayText,
  tellerTitle,
} from '../app/table/page/teller-text.ts';
import type { GameView } from '../lib/game/view.ts';

const name = (id: string) => `Player ${id}`;
const sway = { player: '2', by: '5', own: false, counts: true };

void test('the vote page says why its count differs from the visible votes', () => {
  assert.equal(
    countDiffers({ counted: 4, sway }, 3, name),
    '4 count: Player 2’s No counts as Player 5’s Yes.',
  );
  assert.equal(
    countDiffers({ counted: 1, sway: { ...sway, own: null } }, 0, name),
    '1 counts: Player 2’s no vote counts as Player 5’s Yes.',
  );
});

void test('nothing is said while the count and the visible votes agree', () => {
  assert.equal(countDiffers({ counted: 3, sway }, 3, name), null);
  assert.equal(countDiffers({ counted: 3 }, 2, name), null);
  // A player's view has neither field.
  assert.equal(countDiffers({}, 2, name), null);
});

void test('a closed vote says whose answer counted as whose', () => {
  assert.equal(
    swayText(sway, name),
    'Player 2 answered No. It counted as Player 5’s Yes.',
  );
});

void test('the day’s votes say who leads, a tie or nobody', () => {
  const leader = (patch: object) =>
    ({
      leader: { target: null, name: null, count: 0, tied: false, ...patch },
    }) as unknown as GameView;
  assert.equal(
    leaderText(leader({ target: '7', name: 'Player 7', count: 6 })),
    'Player 7 leads with 6.',
  );
  assert.equal(leaderText(leader({})), 'Nobody has enough votes.');
  assert.match(leaderText(leader({ tied: true })), /^Tied for the lead/);
});

void test('the vote page is titled with its question, for the Storyteller alone', () => {
  const game = {
    host: true,
    phase: 'voting',
    active: { target: '7' },
    players: [{ id: '7', name: 'Player 7' }],
  } as unknown as GameView;
  assert.equal(tellerTitle(game), 'Execute Player 7?');
  assert.equal(tellerTitle({ ...game, host: false }), null);
  assert.equal(tellerTitle({ ...game, phase: 'defense' }), null);
});
