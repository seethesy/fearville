import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { RITE_ART } from '../lib/rite/art-assets.ts';
import { grimoireLayout, grimoireLabels } from '../lib/rite/art-layout.ts';
import { CONTROL_COUNTS, controlLabel } from '../lib/rite/ritual.ts';
import { DRAWN_VIAL_SHAPE, vialDrawing } from '../lib/rite/vial-art.ts';
import type { ControlName } from '../lib/rite/types.ts';

void test('every legal puzzle identity has painted art, including every ritual state', () => {
  const keys = new Set(Object.keys(RITE_ART.sprites));
  for (let i = 0; i < 5; i++)
    for (const kind of ['character', 'activity', 'location'])
      assert.ok(keys.has(`sphinx/${kind}-${i}`));
  for (const [control, count] of Object.entries(CONTROL_COUNTS))
    for (let value = 0; value < count; value++)
      assert.ok(keys.has(`divination/${control}-${value}`));
  for (let i = 0; i < 8; i++) assert.ok(keys.has(`divination/symbol-${i}`));
  for (let i = 0; i < 7; i++) assert.ok(keys.has(`laboratory/shell-${i}`));
  for (let i = 0; i < 10; i++) assert.ok(keys.has(`laboratory/liquid-${i}`));
  assert.ok(keys.has('escape/carriage-h2'));
  for (const [length, kinds] of [
    [2, ['wood', 'crates', 'car']],
    [3, ['tree', 'brick', 'coach']],
  ] as const)
    for (const kind of kinds)
      for (const direction of ['h', 'v'])
        assert.ok(keys.has(`escape/${kind}-${direction}${length}`));
});

void test('runtime images are real WebP files and every CSS/art reference ships in public', () => {
  const manifest = JSON.parse(
    readFileSync(
      new URL('../public/rite/manifest.json', import.meta.url),
      'utf8',
    ),
  ) as { files: { file: string; bytes: number }[] };
  const files = new Set(manifest.files.map((f) => f.file));
  for (const entry of manifest.files) {
    const url = new URL('../public' + entry.file, import.meta.url);
    assert.equal(statSync(url).size, entry.bytes, entry.file);
    const bytes = readFileSync(url);
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', entry.file);
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP', entry.file);
  }
  for (const art of [
    ...Object.values(RITE_ART.sprites),
    ...Object.values(RITE_ART.surfaces),
  ]) {
    assert.ok(files.has(art.src), art.src);
    if ('srcSet' in art)
      for (const candidate of art.srcSet.split(', '))
        assert.ok(files.has(candidate.split(' ')[0]), candidate);
  }
  for (const scene of Object.values(RITE_ART.scenes))
    assert.ok(files.has(scene));
  for (const css of [
    '../app/styles/rite/painted.css',
    '../app/styles/puzzles.css',
  ]) {
    const source = readFileSync(new URL(css, import.meta.url), 'utf8');
    for (const [, asset] of source.matchAll(
      /url\(['"]?(\/rite\/[^)'"\s]+)['"]?\)/g,
    ))
      assert.ok(files.has(asset), asset);
  }
});

void test('grimoire rows keep symbols, setting art and complete labels clear at phone and desktop sizes', () => {
  for (const width of [228, 242, 252, 272, 312, 342, 382, 680, 999, 1000, 1200])
    for (const [control, count] of Object.entries(CONTROL_COUNTS) as [
      ControlName,
      number,
    ][]) {
      const layout = grimoireLayout(width, control, count);
      assert.equal(layout.symbolSize, 48);
      assert.equal(layout.controlWidth, 180);
      assert.equal(layout.labelSize, 14);
      assert.ok(width - layout.side * 2 >= 180);
      for (let value = 0; value < count; value++) {
        const labels = grimoireLabels(control, controlLabel(control, value));
        const settingBottom =
          (layout.wide ? 4 : 84) + 80 + 6 + labels.length * 18;
        assert.ok(
          settingBottom < layout.rowHeight,
          `${width}px ${control}: label collides with next entry`,
        );
        assert.ok(
          layout.top + 64 + value * layout.rowHeight + settingBottom <
            layout.height - layout.bottom,
        );
      }
      assert.equal(layout.spread, width >= 1000);
      if (layout.spread) assert.equal(layout.bottom, 160);
    }
});

void test('Escape artwork uses the same 56px cell geometry at all three board sizes', () => {
  for (const board of RITE_ART.boards) {
    assert.equal(board.play.x, 24);
    assert.equal(board.play.y, 24);
    assert.equal(board.play.width, board.n * 56);
    assert.equal(board.canvas.width, board.play.width + 48);
    assert.equal(board.exit.x, board.play.x + board.play.width);
    assert.equal(board.exit.y, board.play.y + 2 * 56);
  }
});

/** Points along an absolute M/H/V/L/Q/C/Z path, with curves sampled. */
function outline(path: string) {
  const tokens = path.match(/[A-Za-z]|-?[\d.]+/g)!;
  const points: [number, number][] = [];
  let x = 0,
    y = 0,
    i = 0;
  const n = () => Number(tokens[i++]);
  while (i < tokens.length) {
    const command = tokens[i++];
    if (command === 'M' || command === 'L') [x, y] = [n(), n()];
    else if (command === 'H') x = n();
    else if (command === 'V') y = n();
    else if (command === 'Z') [x, y] = points[0];
    else {
      const control = command === 'Q' ? [n(), n()] : [n(), n(), n(), n()];
      const end = [n(), n()];
      const [x0, y0] = [x, y];
      for (let step = 1; step <= 24; step++) {
        const t = step / 24,
          u = 1 - t;
        if (command === 'Q') {
          x = u * u * x0 + 2 * u * t * control[0] + t * t * end[0];
          y = u * u * y0 + 2 * u * t * control[1] + t * t * end[1];
        } else {
          x =
            u ** 3 * x0 +
            3 * u * u * t * control[0] +
            3 * u * t * t * control[2] +
            t ** 3 * end[0];
          y =
            u ** 3 * y0 +
            3 * u * u * t * control[1] +
            3 * u * t * t * control[3] +
            t ** 3 * end[1];
        }
        points.push([x, y]);
      }
      continue;
    }
    points.push([x, y]);
  }
  return points;
}

/** The path's width along the horizontal line at `y`. */
function widthAt(points: [number, number][], y: number) {
  const xs: number[] = [];
  points.forEach(([x0, y0], index) => {
    const [x1, y1] = points[(index + 1) % points.length];
    if ((y0 - y) * (y1 - y) <= 0 && y0 !== y1)
      xs.push(x0 + ((y - y0) / (y1 - y0)) * (x1 - x0));
  });
  return xs.length ? Math.max(...xs) - Math.min(...xs) : 0;
}

void test('every saved vial shape draws as wide glass where four layers all show', () => {
  assert.equal(DRAWN_VIAL_SHAPE.length, RITE_ART.vialPaths.length);
  for (let shape = 0; shape < RITE_ART.vialPaths.length; shape++) {
    const drawing = vialDrawing(shape);
    assert.ok([0, 4, 6].includes(drawing.shape), `shape ${shape}`);
    const liquid = outline(drawing.clip);
    const glass = outline(drawing.path);
    const ys = liquid.map(([, y]) => y);
    const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
    // The liquid stays inside the glass outline.
    for (const [x, y] of liquid) {
      const xs = glass.map(([gx]) => gx),
        gys = glass.map(([, gy]) => gy);
      assert.ok(x >= Math.min(...xs) && x <= Math.max(...xs), `shape ${shape}`);
      assert.ok(
        y >= Math.min(...gys) && y <= Math.max(...gys),
        `shape ${shape}`,
      );
    }
    const inner = Math.max(
      ...Array.from({ length: 200 }, (_, k) =>
        widthAt(liquid, top + ((bottom - top) * k) / 199),
      ),
    );
    for (let layer = 0; layer < 4; layer++) {
      const { y, height } = drawing.layer(layer);
      // Each of four layers sits wholly inside the liquid area, is tall
      // enough to read and shows across at least half the inner width.
      assert.ok(
        y >= top && y + height <= bottom + 0.5,
        `shape ${shape} layer ${layer}`,
      );
      assert.ok(height >= 12, `shape ${shape} layer ${layer}`);
      assert.ok(
        widthAt(liquid, y + height / 2) >= inner / 2,
        `shape ${shape} layer ${layer}`,
      );
    }
  }
});

void test('a full vial reaches the same level whatever it holds, and a partial one its share of it', () => {
  for (let shape = 0; shape < DRAWN_VIAL_SHAPE.length; shape++) {
    const four = vialDrawing(shape);
    const bottom = four.layer(0).y + four.layer(0).height;
    const level = four.layer(3).y;
    for (const units of [3, 4, 5, 6]) {
      const { layer } = vialDrawing(shape, units);
      const near = (actual: number, expected: number) =>
        assert.ok(
          Math.abs(actual - expected) < 1e-9,
          `shape ${shape} of ${units}: ${actual}, not ${expected}`,
        );
      for (let filled = 1; filled <= units; filled++) {
        const { y, height } = layer(filled - 1);
        near(bottom - y, ((bottom - level) * filled) / units);
        near(height, (bottom - level) / units);
      }
    }
    assert.deepEqual(vialDrawing(shape, 4).layer(2), four.layer(2));
  }
});
