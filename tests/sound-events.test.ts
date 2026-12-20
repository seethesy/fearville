import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SOUND_EVENTS, soundFileMap } from '../lib/sound/events.ts';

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
  ]);
  assert.deepEqual(Object.fromEntries(map), {
    'ui.tap': '/audio/sfx/ui.tap.wav',
    'night.start': '/audio/sfx/night.start.mp3',
  });
});
