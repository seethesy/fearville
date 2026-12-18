import test from 'node:test';
import assert from 'node:assert/strict';
import { MOTION } from '../lib/motion.ts';
import {
  GAME_END_MAX,
  gameEndTimeline,
} from '../components/session-recap/game-end-timing.ts';

void test('the winner line comes before the first player and the buttons after the last', () => {
  for (const n of [1, 5, 12, 20]) {
    const t = gameEndTimeline(n);
    assert.ok(t.header < t.players[0], `${n} players`);
    assert.ok(t.prompt < t.players[0], `${n} players`);
    assert.ok(t.buttons > t.players.at(-1)!, `${n} players`);
    for (let i = 1; i < n; i++) assert.ok(t.players[i] > t.players[i - 1]);
  }
});

void test('twelve players take about the game-end time', () => {
  const t = gameEndTimeline(12);
  assert.ok(Math.abs(t.end - MOTION.gameEnd) < 1, String(t.end));
});

void test('twenty players finish within three seconds, and bigger tables close the gap', () => {
  assert.ok(gameEndTimeline(20).end <= GAME_END_MAX);
  const huge = gameEndTimeline(60);
  assert.ok(huge.end <= GAME_END_MAX + 1e-9);
  assert.ok(huge.step < gameEndTimeline(12).step);
});

void test('a popup with no players still brings in its buttons', () => {
  const t = gameEndTimeline(0);
  assert.deepEqual(t.players, []);
  assert.ok(t.buttons > t.prompt);
});
