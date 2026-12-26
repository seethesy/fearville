import test from 'node:test';
import assert from 'node:assert/strict';
import { pourSound } from '../lib/rite/pour-sound.ts';
import { createPourSounds } from '../components/rite/pour-sounds.ts';
import type { playSound } from '../components/hub/sound.ts';

const SIZES = [3, 4, 5, 6];
/** How long file `n`'s stream runs at its own speed, in seconds. */
const stream = (n: number) => 0.32 + n * 0.135;

void test('the ring rises with the level in the vial being filled, at every vial size', () => {
  for (const size of SIZES)
    for (let units = 1; units < size; units++) {
      let last = 0;
      for (let before = 0; before + units <= size; before++) {
        const { rate, variant } = pourSound({ units, before, size });
        assert.equal(variant, units);
        assert.ok(rate > last, `${units} onto ${before} of ${size}`);
        assert.ok(rate > 0.8 && rate < 1.2);
        last = rate;
      }
    }
});

void test('the last unit into a vial rings well above the first', () => {
  for (const size of SIZES) {
    const first = pourSound({ units: 1, before: 0, size }).rate;
    const last = pourSound({ units: 1, before: size - 1, size }).rate;
    // Three semitones or more are easy to hear.
    assert.ok(12 * Math.log2(last / first) > 3, `size ${size}`);
  }
});

void test('a pour centred on half full plays its file as it is', () => {
  assert.equal(pourSound({ units: 2, before: 1, size: 4 }).rate, 1);
});

void test('from the same level, a longer pour lasts longer', () => {
  for (const size of SIZES)
    for (let before = 0; before < size; before++) {
      let last = 0;
      for (let units = 1; units < size && before + units <= size; units++) {
        const { variant, rate } = pourSound({ units, before, size });
        const lasts = stream(variant) / rate;
        assert.ok(lasts > last, `${units} onto ${before} of ${size}`);
        last = lasts;
      }
    }
});

function recorder() {
  const log: string[] = [];
  const play: typeof playSound = (event, occurrence, options) => {
    const name = options?.variant ? `${event}.${options.variant}` : event;
    assert.equal(occurrence, undefined);
    log.push(name);
    return { stop: () => void log.push(`stop ${name}`) };
  };
  return { log, sounds: createPourSounds(play) };
}

void test('a new pour fades out the one before it, and leaves a swell alone', () => {
  const { log, sounds } = recorder();
  sounds.pour({ units: 1, before: 0, size: 4 });
  sounds.fill();
  sounds.pour({ units: 3, before: 1, size: 4 });
  assert.deepEqual(log, [
    'rite.move.lab.1',
    'rite.fill.lab',
    'stop rite.move.lab.1',
    'rite.move.lab.3',
  ]);
});

void test('stop fades out what still sounds, once', () => {
  const { log, sounds } = recorder();
  sounds.stop();
  sounds.pour({ units: 2, before: 0, size: 4 });
  sounds.fill();
  log.length = 0;
  sounds.stop();
  sounds.stop();
  assert.deepEqual(log, ['stop rite.move.lab.2', 'stop rite.fill.lab']);
});
