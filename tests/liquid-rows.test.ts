// Where each unit of liquid is drawn: every picture reaches the uneven edge
// under it, at rest, tipped and partly poured, so no straight seam shows.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LIQUID_PICTURE,
  liquidScale,
  placeLiquid,
} from '../lib/rite/liquid-rows.ts';
import { pourAngle, rowsUpTo } from '../lib/rite/pour-motion.ts';
import { VIAL_FOOT, VIAL_NECK, type Glass } from '../lib/rite/vial-layout.ts';

const glass = (width: number, unit: number, units: number): Glass => ({
  width,
  unit,
  units,
  height: units * unit + VIAL_NECK + VIAL_FOOT,
});
/** From the thinnest units a board shows to the largest. */
const GLASSES = [
  glass(12, 6, 6),
  glass(33, 17, 6),
  glass(56, 33, 4),
  glass(56, 42, 3),
];
const COLORS = [0, 4, 7, 2, 9, 5];
const { width: PICTURE_WIDTH, height: HEIGHT, above, wave } = LIQUID_PICTURE;
/** How far a row's edge may stray from its level, as it is drawn. */
const strays = (row: { height: number }) => (wave * row.height) / HEIGHT;
const near = (a: number, b: number) =>
  assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);

void test('at rest a row stands on its level, with its edge above it and its picture across the glass', () => {
  for (const vial of GLASSES) {
    const { rows, scale, left, right, middle } = placeLiquid(
      vial,
      rowsUpTo(COLORS, vial.units),
    );
    assert.equal(rows.length, vial.units);
    rows.forEach((row, i) => {
      near(row.level, vial.height - VIAL_FOOT - (i + 1) * vial.unit);
      near(row.level - row.top, (above * row.height) / HEIGHT);
      assert.ok(row.height >= HEIGHT * scale - 1e-6);
    });
    // One picture spans the glass, so no mirrored one shows at rest.
    assert.ok(middle - (PICTURE_WIDTH * scale) / 2 <= left);
    assert.ok(middle + (PICTURE_WIDTH * scale) / 2 >= right);
    // The highest wave stays under the vial's lip.
    assert.ok(rows.at(-1)!.level - strays(rows.at(-1)!) > 3);
  }
});

void test('every picture reaches past the deepest dip under it, tipped or partly poured', () => {
  for (const vial of GLASSES)
    for (let amount = 0.02; amount <= vial.units; amount += 0.07)
      for (let tilt = -1.5; tilt <= 1.5; tilt += 0.05) {
        const { rows, bottom } = placeLiquid(
          vial,
          rowsUpTo(COLORS, amount),
          tilt,
        );
        rows.forEach((row, i) => {
          const under = rows[i - 1];
          const dip = under ? under.level + strays(under) : bottom;
          const where = `${amount} units at ${tilt}, row ${i}`;
          const reach = row.top + row.height;
          assert.ok(reach >= dip - 1e-6, where);
          // What is left out of it is covered.
          assert.ok(row.top + row.height * row.shown >= dip - 1e-6, where);
          // The flat color stays hidden behind the picture's edge.
          assert.ok(row.body > row.level + strays(row), where);
        });
      }
});

void test('a tipped vial keeps every level flat and in order, up to its lip as it pours', () => {
  const vial = GLASSES[2];
  const reach = vial.height - VIAL_FOOT - 3;
  for (const amount of [1, 2, 3, 3.5]) {
    const tilt = pourAngle(vial.width, reach, amount * vial.unit);
    const { rows } = placeLiquid(vial, rowsUpTo(COLORS, amount), tilt);
    rows.slice(1).forEach((row, i) => assert.ok(row.level < rows[i].level));
    // The lip's own height, once the drawing is turned level.
    const lip = vial.width * Math.sin(tilt) + 3 * Math.cos(tilt);
    if (amount >= 2)
      assert.ok(Math.abs(rows.at(-1)!.level - lip) < 2, `${amount} units`);
  }
});

void test('a row that begins to pour in comes out from behind the edge under it', () => {
  const vial = GLASSES[2];
  const begun = placeLiquid(vial, rowsUpTo([0, 4], 1.001)).rows;
  assert.ok(begun[1].level - strays(begun[1]) >= begun[0].level + wave * 0.9);
  assert.ok(begun[1].far < 0.01 && begun[0].far > 0.99);
  let last = begun[1].level;
  for (let amount = 1.01; amount < 2; amount += 0.01) {
    const [under, row] = placeLiquid(vial, rowsUpTo([0, 4], amount)).rows;
    assert.ok(row.level < last);
    last = row.level;
    near(under.far + row.far, 1);
  }
  near(last, placeLiquid(vial, rowsUpTo([0, 4], 1.99)).rows[1].level);
});

void test('a picture is as big as its unit needs, or as its vial is wide', () => {
  const deep = HEIGHT - above;
  for (const vial of GLASSES) {
    const scale = liquidScale(vial);
    assert.ok(scale * PICTURE_WIDTH >= vial.width);
    assert.ok(scale * (deep - wave) >= vial.unit);
    assert.ok(scale * deep <= vial.unit * 1.25);
  }
});
