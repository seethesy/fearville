import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STILL,
  pourAngle,
  pourMotion,
  sloshStill,
  stepSlosh,
  type PourInput,
  type VialRow,
} from '../lib/rite/pour-motion.ts';

const FIELD = 390;
/** Pours over a phone's shelves: every vial size, both directions, the edges
 * of the field, one shelf to another, lifted or not. */
function pours(): PourInput[] {
  const list: PourInput[] = [];
  const spots = [
    { x: 12, y: 40 },
    { x: 172, y: 40 },
    { x: 330, y: 40 },
    { x: 12, y: 260 },
    { x: 330, y: 260 },
  ];
  for (const size of [3, 4, 5, 6])
    for (let units = 1; units < size; units++)
      for (const source of spots)
        for (const target of spots) {
          if (source === target) continue;
          const lift = list.length % 2 ? 14 : 0;
          const before = Math.min(1, size - units);
          list.push({
            geometry: {
              field: FIELD,
              width: 48,
              height: size * 26 + 16.5,
              unit: 26,
              source,
              target,
              lift,
            },
            // Poured from a vial with something under the liquid, or emptied.
            source: [
              ...(lift ? [2] : []),
              ...Array<number>(Math.min(units, size - 1)).fill(1),
            ],
            target: Array<number>(before).fill(1),
            units,
          });
        }
  return list;
}
const total = (rows: VialRow[]) =>
  rows.reduce((sum, row) => sum + row.amount, 0);
const near = (a: number, b: number, by = 1e-6) =>
  assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);

void test('a pour starts at the resting source and ends with both vials at rest', () => {
  for (const input of pours()) {
    const { geometry: g } = input;
    const { poseAt, times } = pourMotion(input);
    for (const ms of [-50, 0]) {
      const { source, target, stream, wet } = poseAt(ms);
      near(source.x - source.pivot.x, g.source.x);
      near(source.y - source.pivot.y, g.source.y - g.lift!);
      near(source.rotation, 0);
      near(total(source.rows), input.source.length);
      near(total(target.rows), input.target.length);
      assert.equal(stream, null);
      assert.equal(wet, 0);
    }
    for (const ms of [times.home, times.home + 500]) {
      const { source, target, stream } = poseAt(ms);
      near(source.x - source.pivot.x, g.source.x);
      near(source.y - source.pivot.y, g.source.y);
      near(source.rotation, 0);
      assert.deepEqual(
        source.rows.map((row) => row.color),
        input.source.slice(0, -input.units),
      );
      near(total(target.rows), input.target.length + input.units);
      assert.equal(stream, null);
    }
  }
});

void test('nothing jumps: a tiny step in time is a tiny change in the picture', () => {
  const step = 0.02;
  for (const input of pours()) {
    const { poseAt, times } = pourMotion(input);
    const edges = [
      0,
      times.travel * 0.22,
      times.travel,
      times.travel + 95,
      times.travel + times.pour,
      times.travel + times.pour + 30,
      times.travel + times.pour + 95,
      times.landed,
      times.home,
    ];
    const moments = [
      ...edges.map((ms) => ms - step / 2),
      ...Array.from({ length: 60 }, (_, i) => (times.home * i) / 60),
    ];
    for (const ms of moments) {
      const a = poseAt(ms),
        b = poseAt(ms + step);
      near(a.source.x, b.source.x, 0.1);
      near(a.source.y, b.source.y, 0.1);
      near(a.source.rotation, b.source.rotation, 0.002);
      near(a.target.rock, b.target.rock, 0.001);
      near(a.wet, b.wet, 0.001);
      near(total(a.source.rows), total(b.source.rows), 0.001);
      near(total(a.target.rows), total(b.target.rows), 0.001);
    }
  }
});

void test('liquid only leaves the source and only joins the target; the rest is in the air', () => {
  for (const input of pours()) {
    const { poseAt, times } = pourMotion(input);
    const all = input.source.length + input.target.length;
    let left = Infinity,
      held = 0;
    for (let ms = 0; ms <= times.home; ms += 7) {
      const { source, target, stream } = poseAt(ms);
      const from = total(source.rows),
        to = total(target.rows);
      assert.ok(from <= left + 1e-9 && to >= held - 1e-9);
      const air = all - from - to;
      assert.ok(air > -1e-5 && air < 1, `${air} units in the air`);
      if (air > 1e-3) assert.ok(stream, `a stream at ${ms}`);
      left = from;
      held = to;
    }
    near(left + held, all);
  }
});

void test('the stream runs from the lip to the surface while the source is tipped', () => {
  const [input] = pours();
  const { poseAt, times } = pourMotion(input);
  const { travel, pour } = times;
  assert.equal(poseAt(travel).stream, null);
  const mid = poseAt(travel + pour / 2);
  assert.ok(mid.stream);
  assert.equal(mid.stream.head, 1);
  assert.equal(mid.stream.tail, 0);
  near(mid.stream.from.x, mid.source.x);
  near(mid.stream.from.y, mid.source.y);
  assert.ok(mid.stream.to.y > mid.stream.from.y);
  assert.ok(poseAt(travel + pour + 60).stream!.tail > 0);
  assert.equal(poseAt(times.landed).stream, null);
  assert.ok(times.sound < travel && times.sound > travel - 100);
  assert.ok(times.landed < times.home);
});

void test('the source tips toward the target, from a side with room for it', () => {
  for (const input of pours()) {
    const { geometry: g } = input;
    const { side, poseAt, times } = pourMotion(input);
    const { rotation } = poseAt(times.travel + times.pour / 2).source;
    assert.equal(Math.sign(rotation), side);
    const centre = g.target.x + g.width / 2;
    const room = side > 0 ? centre : g.field - centre;
    assert.ok(room >= Math.min(g.height * 0.72, g.field / 2));
  }
  const at = (source: number, target: number) => {
    const { geometry, ...rest } = pours()[0];
    return pourMotion({
      ...rest,
      geometry: {
        ...geometry,
        source: { x: source, y: 40 },
        target: { x: target, y: 40 },
      },
    }).side;
  };
  assert.equal(at(100, 170), 1);
  assert.equal(at(240, 170), -1);
  // No room beyond the target's own side: tip from the other one.
  assert.equal(at(5, 12), -1);
  assert.equal(at(338, 330), 1);
});

void test('a vial tips further the less it holds, without a jump', () => {
  let last = -1;
  for (let depth = 110; depth > 4; depth -= 0.5) {
    const angle = pourAngle(48, 112, depth);
    assert.ok(angle > last && angle < Math.PI / 2);
    assert.ok(last < 0 || angle - last < 0.05);
    last = angle;
  }
});

void test('a longer pour takes longer', () => {
  const [input] = pours();
  const time = (units: number) =>
    pourMotion({ ...input, source: [1, 1, 1], target: [], units }).times.pour;
  assert.ok(time(1) < time(2) && time(2) < time(3));
});

void test('the slosh stays small and settles soon after the vial is home, at any frame rate', () => {
  for (const frame of [8, 16.7, 33, 40])
    for (const input of pours()) {
      const { poseAt, times } = pourMotion(input);
      let slosh = STILL,
        ms = 0,
        x = poseAt(0).source.x;
      while (ms < times.home || !sloshStill(slosh)) {
        ms += frame;
        const pose = poseAt(ms);
        slosh = stepSlosh(
          slosh,
          ((pose.source.x - x) / frame) * 1000,
          frame,
          !!pose.stream,
        );
        x = pose.source.x;
        assert.ok(Math.abs(slosh.angle) <= 0.3);
        assert.ok(ms < times.home + 700, 'still sloshing');
      }
    }
});
