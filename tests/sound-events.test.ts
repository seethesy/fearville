import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { isGame } from '../lib/puzzles/games.ts';
import { LEVELS } from '../lib/rite/levels.ts';
import {
  isPuzzleSound,
  SOUND_EVENTS,
  soundFileMap,
} from '../lib/sound/events.ts';

// The inventory's first column lists every event ID; the player knows the
// same set, so a row without a player event (or the other way round) fails.
const inventory = readFileSync(
  new URL('../docs/audio/sfx-events.md', import.meta.url),
  'utf8',
);
const ids = [...inventory.matchAll(/^\| +`([a-z0-9.]+)` +\|/gm)].map(
  (m) => m[1],
);

void test('the inventory and the sound player list the same events', () => {
  assert.equal(new Set(ids).size, ids.length, 'an event is listed twice');
  assert.deepEqual([...ids].sort(), Object.keys(SOUND_EVENTS).sort());
});

void test('a file belongs to the event it is named after, WAV before MP3', () => {
  const map = soundFileMap([
    'ui.tap.mp3',
    'ui.tap.wav',
    'night.start.mp3',
    'not.an.event.wav',
    'page.change.ogg',
    '.gitkeep',
    'rite.move.lab.2.mp3',
    'rite.move.lab.02.mp3',
    'rite.move.lab.x.mp3',
    'rite.move.lab.1.2.mp3',
    'not.an.event.1.mp3',
  ]);
  assert.deepEqual(Object.fromEntries(map), {
    'ui.tap': '/audio/sfx/ui.tap.wav',
    'night.start': '/audio/sfx/night.start.mp3',
    'rite.move.lab.2': '/audio/sfx/rite.move.lab.2.mp3',
  });
});

void test('every file in the sound folder has a name the player knows, and every pour and level has its file', () => {
  const files = readdirSync(
    new URL('../public/audio/sfx/', import.meta.url),
  ).filter((name) => name !== '.gitkeep');
  const map = soundFileMap(files);
  assert.equal(map.size, files.length);
  for (const units of [1, 2, 3, 4, 5])
    assert.ok(map.has(`rite.move.lab.${units}`), `${units} units`);
  assert.ok(map.has('rite.fill.lab'));
  for (const level of LEVELS)
    assert.ok(map.has(`puzzle.level.${level}`), `level ${level}`);
});

void test('a table in one room hears no puzzle, and all of the game', () => {
  const heard = Object.keys(SOUND_EVENTS).filter((id) => !isPuzzleSound(id));
  // A game of the Puzzle Room names its sounds after itself.
  assert.deepEqual(
    heard.filter((id) => isGame(id.split('.')[0])),
    [],
  );
  for (const id of ['souls.win', 'seal.win', 'spell.win', 'rite.move.lab'])
    assert.ok(isPuzzleSound(id), id);
  for (const id of ['night.start', 'vote.cast.self', 'ui.tap'])
    assert.ok(!isPuzzleSound(id), id);
});
