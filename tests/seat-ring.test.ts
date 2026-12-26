import test from 'node:test';
import assert from 'node:assert/strict';

import { NAMED_SEATS, seatRing } from '../components/table-marks/ring.ts';

// A 320px phone with 16px margins: the narrowest ring.
const WIDTH = 288;

void test('no two seats overlap on the narrowest phone, at any table size', () => {
  for (let count = 5; count <= 20; count += 1) {
    const { seat, height, spots } = seatRing(count);
    assert.equal(spots.length, count);
    assert.ok(seat.width >= 44 && seat.height >= 44);
    const boxes = spots.map(({ x, y }) => ({
      left: x * (WIDTH - seat.width),
      top: y * (height - seat.height),
    }));
    boxes.forEach((a, i) => {
      assert.ok(a.left >= -0.01 && a.top >= -0.01);
      for (const [j, b] of boxes.entries())
        assert.ok(
          j <= i ||
            Math.abs(a.left - b.left) >= seat.width ||
            Math.abs(a.top - b.top) >= seat.height,
          `${count} seats: ${i + 1} and ${j + 1} overlap`,
        );
    });
  }
});

void test('names show up to twelve seats, and a ring fits on one screen', () => {
  assert.equal(NAMED_SEATS, 12);
  assert.ok(seatRing(12).seat.width > seatRing(13).seat.width);
  for (let count = 5; count <= 20; count += 1)
    assert.ok(seatRing(count).height <= 490, `${count} seats`);
});
