import test from 'node:test';
import assert from 'node:assert/strict';
import { RITE_ART } from '../lib/rite/art-assets.ts';
import { LAB_EMPTY, LAB_SIZES } from '../lib/rite/lab.ts';
import { liquidLevel } from '../lib/rite/liquid-surface.ts';
import {
  shelfLayout,
  TAP_WIDTH,
  type ShelfLayout,
} from '../lib/rite/vial-layout.ts';

/** Fields from a small phone's to a desktop's. */
const FIELDS = [
  [272, 300],
  [294, 392],
  [358, 480],
  [366, 598],
  [398, 700],
  [640, 330],
  [700, 440],
  [860, 480],
];
const BOARDS = LAB_SIZES.map(({ colors, units }) => ({
  count: colors + LAB_EMPTY,
  units,
}));

/** Each vial's tap target, in the field's coordinates. */
const targets = ({ spots, target }: ShelfLayout) =>
  spots.map(({ x, y }) => ({
    left: x + target.x,
    right: x + target.x + target.width,
    top: y + target.y,
    bottom: y + target.y + target.height,
  }));

void test('every size of board shows whole in every field, with a tap target for each vial', () => {
  for (const [width, height] of FIELDS)
    for (const board of BOARDS) {
      const layout = shelfLayout({ ...board, width, height });
      const where = `${board.count} vials of ${board.units} in ${width}x${height}`;
      assert.equal(layout.spots.length, board.count, where);
      assert.ok(layout.shelves >= 1 && layout.shelves <= 3, where);
      const boxes = targets(layout);
      boxes.forEach((a, i) => {
        assert.ok(a.right - a.left >= TAP_WIDTH, where);
        assert.ok(a.left >= 0 && a.right <= width, where);
        assert.ok(a.top >= 0 && a.bottom <= height, where);
        for (const b of boxes.slice(i + 1))
          assert.ok(
            a.right <= b.left ||
              b.right <= a.left ||
              a.bottom <= b.top ||
              b.bottom <= a.top,
            `${where}: two targets overlap`,
          );
      });
    }
});

void test('a phone stands twelve vials on three shelves, and a short screen on two', () => {
  const board = { count: 12, units: 6 };
  assert.equal(shelfLayout({ ...board, width: 366, height: 598 }).shelves, 3);
  const short = shelfLayout({ ...board, width: 294, height: 392 });
  assert.equal(short.shelves, 2);
  assert.ok(short.glass.unit >= 17);
  assert.equal(shelfLayout({ ...board, width: 860, height: 480 }).shelves, 2);
  assert.equal(
    shelfLayout({ count: 5, units: 3, width: 366, height: 598 }).shelves,
    2,
  );
});

void test('the painted shelves carry the vials and the room fills the field', () => {
  for (const [width, height] of FIELDS)
    for (const board of BOARDS) {
      const { scene, spots, glass } = shelfLayout({ ...board, width, height });
      const where = `${board.count} vials in ${width}x${height}`;
      const { shelfBaselines } = RITE_ART.lab[scene.name];
      [...new Set(spots.map(({ y }) => y))].forEach((y, shelf) => {
        const painted = scene.top + shelfBaselines[shelf] * scene.height;
        assert.ok(Math.abs(y + glass.height - painted) <= 2, where);
      });
      assert.ok(scene.left <= 0 && scene.left + scene.width >= width, where);
      assert.ok(scene.top <= 1, `${where}: a gap above the room`);
      assert.ok(scene.top + scene.height >= height - 1, `${where}: below it`);
    }
});

void test('liquid keeps its volume as its vial tips, and its surface stays level', () => {
  const width = 40,
    rim = -60,
    floor = 140;
  assert.equal(liquidLevel(width, rim, floor, 0, 30 * width), 30 - floor);
  for (const tilt of [-1.2, -0.4, 0.1, 0.8, 1.4]) {
    const volume = 45 * width;
    const level = liquidLevel(width, rim, floor, tilt, volume);
    // Count the wet part of the vial on a fine grid.
    let wet = 0;
    const step = 0.25;
    for (let x = step / 2; x < width; x += step)
      for (let y = rim + step / 2; y < floor; y += step)
        if (-x * Math.sin(tilt) - y * Math.cos(tilt) <= level)
          wet += step * step;
    assert.ok(Math.abs(wet - volume) < volume * 0.01, `tilt ${tilt}: ${wet}`);
  }
});
