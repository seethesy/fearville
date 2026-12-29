import test from 'node:test';
import assert from 'node:assert/strict';
import {
  carriageWay,
  ENDING,
  ESCAPE_LANDING,
  FRAME_SIDE,
  frameLight,
  glintLives,
  landingLeft,
  RING_RADII,
  ringShare,
  ringTimes,
  RIPPLES,
  rippleRadius,
  rippleStrength,
} from '../lib/rite/escape-ending.ts';

const WIDTHS = [300, 366, 600];
/** What the eye sees where the light's own picture is `strength` strong. */
const seen = (t: number, width: number, strength: number) => {
  const { all, sides } = frameLight(t, width);
  return 1 - (1 - all * strength) * (1 - sides * strength);
};

void test('each ripple reaches the frame in turn and leaves its light a step brighter', () => {
  for (const width of WIDTHS) {
    const settled = ENDING.steps.map((step, n) => {
      const arrives = ENDING.glow + ENDING.hit + n * ENDING.gap;
      assert.ok(
        Math.abs(rippleRadius(arrives, n, width) - width * FRAME_SIDE) < 0.01,
      );
      // The step is done 40 ms after the ripple, before the next begins.
      return { step, light: seen(arrives + 60, width, 1) };
    });
    for (const [n, { light }] of settled.entries())
      if (n) assert.ok(light > settled[n - 1].light + 0.1, `step ${n}`);
    assert.deepEqual(frameLight(ENDING.total, width), {
      all: 1,
      sides: 0,
      haze: 1,
    });
  }
});

void test('the frame’s light never dims, in its bright middle or its faint edge', () => {
  for (const width of WIDTHS)
    for (const strength of [1, 0.6, 0.1]) {
      let last = 0;
      for (let t = 0; t <= ENDING.total; t += 5) {
        const light = seen(t, width, strength);
        assert.ok(light >= last - 1e-9, `${width}px at ${t} ms`);
        last = light;
      }
    }
});

void test('the ripples are very faint and gone when the result shows', () => {
  for (const n of [0, 1, 2]) {
    for (let t = 0; t <= ENDING.total; t += 10)
      assert.ok(rippleStrength(t, n, 366, 700) <= 0.112);
    assert.equal(rippleStrength(ENDING.total, n, 366, 700), 0);
  }
  // Wherever a ripple is, its rings together make one whole ripple.
  for (let radius = 1; radius < 1500; radius += 7) {
    const shares = RING_RADII.map((_, ring) => ringShare(radius, ring));
    assert.ok(Math.abs(shares.reduce((a, b) => a + b) - 1) < 1e-9);
  }
});

void test('a glint shines at one place at a time from its ripple’s start to the end', () => {
  for (const n of [0, 1, 2])
    for (let i = 0; i < 13; i++) {
      const lives = glintLives(n, i);
      assert.ok(lives[0].from <= ENDING.start + n * ENDING.gap);
      for (const [k, life] of lives.entries())
        if (k) assert.ok(Math.abs(life.from - lives[k - 1].to) < 1e-6);
      assert.equal(lives[lives.length - 1].to, ENDING.total);
    }
});

void test('the carriage only gathers speed, and is away before the harp’s last chime', () => {
  assert.equal(carriageWay(0), 0);
  assert.equal(carriageWay(1), 1);
  for (let q = 0.1; q < 1; q += 0.1)
    assert.ok(
      carriageWay(q + 0.1) - carriageWay(q) >
        carriageWay(q) - carriageWay(q - 0.1),
    );
  assert.ok(ENDING.exit < 910);
});

void test('the scene waits only for what is left of the last block’s landing', () => {
  assert.equal(landingLeft(1000, 1000), ESCAPE_LANDING);
  assert.equal(landingLeft(1000, 1100), ESCAPE_LANDING - 100);
  assert.equal(landingLeft(1000, 9000), 0);
  // This device's board did not change at all.
  assert.equal(landingLeft(-Infinity, 1000), 0);
});

void test('a ring is on the page whenever it shows, and never all of them at once', () => {
  const end = 700;
  for (const width of WIDTHS) {
    let most = 0;
    for (let t = 0; t <= ENDING.total; t += 5) {
      let on = 0;
      for (const n of RIPPLES)
        for (const ring of RING_RADII.keys()) {
          const { from, to } = ringTimes(n, ring, width, end);
          const there = t >= from && t < to;
          if (there) on++;
          const strength =
            rippleStrength(t, n, width, end) *
            ringShare(rippleRadius(t, n, width), ring);
          if (strength > 1e-6)
            assert.ok(there, `ripple ${n}, ring ${ring} at ${t}`);
        }
      most = Math.max(most, on);
    }
    assert.ok(most <= 6, `${most} rings at ${width}px`);
  }
});
