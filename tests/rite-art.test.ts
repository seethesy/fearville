import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { RITE_ART } from '../lib/rite/art-assets.ts';
import { grimoireLayout, grimoireLabels } from '../lib/rite/art-layout.ts';
import { CONTROL_COUNTS, controlLabel } from '../lib/rite/ritual.ts';
import { KILLING, PASTIMES } from '../lib/rite/grid/vocabulary.ts';
import { LAB_COLORS } from '../lib/rite/lab.ts';
import { BOARD_SIZES, type ControlName } from '../lib/rite/types.ts';

void test('every legal puzzle identity has painted art, including every ritual state', () => {
  const keys = new Set(Object.keys(RITE_ART.sprites));
  for (let i = 0; i < 5; i++)
    for (const kind of ['character', 'activity', 'location'])
      assert.ok(keys.has(`sphinx/${kind}-${i}`));
  for (const activity of [...PASTIMES.keys(), KILLING])
    assert.ok(keys.has(`sphinx/activity-${activity}`));
  // A street for every run of three, four or five places, for both widths.
  for (const size of [3, 4, 5])
    for (let first = 0; first + size <= 5; first++)
      for (const width of ['street', 'street-wide'])
        assert.ok(`case/${width}-${first}-${size}` in RITE_ART.surfaces);
  for (const [control, count] of Object.entries(CONTROL_COUNTS))
    for (let value = 0; value < count; value++)
      assert.ok(keys.has(`divination/${control}-${value}`));
  for (let i = 0; i < 8; i++) assert.ok(keys.has(`divination/symbol-${i}`));
  assert.equal(RITE_ART.liquids.length, LAB_COLORS);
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
  for (const image of [...Object.values(RITE_ART.scenes), ...RITE_ART.liquids])
    assert.ok(files.has(image), image);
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

void test('every playable Escape size has a painted board with square cells and its gate on the carriage row', () => {
  const gateRow = { 5: 2, 6: 2, 7: 3 };
  for (const size of BOARD_SIZES) {
    const board = RITE_ART.boards.find(({ n }) => n === size);
    assert.ok(board, `${size} by ${size}`);
    const { canvas, play, exit } = board;
    const cell = play.width / size;
    assert.equal(play.width, play.height);
    // The same rim on all four sides.
    assert.equal(play.x, play.y);
    assert.equal(canvas.width, play.width + play.x * 2);
    assert.equal(canvas.height, canvas.width);
    // The gate fills the rim beside the carriage's row.
    assert.equal(exit.x, play.x + play.width);
    assert.equal(exit.x + exit.width, canvas.width);
    assert.ok(Math.abs(exit.y - play.y - gateRow[size] * cell) < 0.001);
    assert.ok(Math.abs(exit.height - cell) < 0.001);
    const art = RITE_ART.surfaces[board.asset];
    assert.equal(art.width, canvas.width);
    assert.equal(art.height, canvas.height);
  }
});

void test('a phone 320px wide has room for 40px squares on the largest Escape board', () => {
  const board = RITE_ART.boards.find(({ n }) => n === 7)!;
  const square = board.play.width / board.canvas.width / 7;
  // 8px beside the frame on each side.
  assert.ok((320 - 16) * square >= 40);
  assert.ok((390 - 16) * square >= 44);
});

void test('the boards for other sizes weigh no more than the 6 by 6 board', () => {
  const bytes = (src: string) =>
    statSync(new URL('../public' + src, import.meta.url)).size;
  const { surfaces } = RITE_ART;
  for (const id of ['escape/board-5x5', 'escape/board-7x7'] as const)
    for (const file of ['src', 'src2x'] as const)
      assert.ok(
        bytes(surfaces[id][file]) <= bytes(surfaces['escape/board-6x6'][file]),
        surfaces[id][file],
      );
});

void test("the red carriage's glow stays still and inside the carriage's own squares", () => {
  const css = readFileSync(
    new URL('../app/styles/rite/painted.css', import.meta.url),
    'utf8',
  );
  const glow = css.match(/\.rite-wreckage-key::after \{([^}]*)\}/)?.[1] ?? '';
  // The glow's box sits this far inside the squares and is cut off this far
  // outside its box, so it ends where the neighbouring squares begin.
  const inset = glow.match(/\binset: ([\d.]+)px;/)?.[1];
  const reach = glow.match(/clip-path: inset\(-([\d.]+)px\)/)?.[1];
  assert.ok(inset && reach);
  assert.ok(Number(reach) <= Number(inset));
  assert.doesNotMatch(glow, /animation|transition/);
});

void test('a phone loads at most 230 KB of pictures for the fullest laboratory', () => {
  const weigh = (file: string) =>
    statSync(new URL('../public' + file, import.meta.url)).size;
  const liquids = RITE_ART.liquids.reduce((sum, file) => sum + weigh(file), 0);
  for (const room of [RITE_ART.lab.two, RITE_ART.lab.three])
    assert.ok(liquids + weigh(RITE_ART.scenes[room.scene]) <= 230_000);
});
