// The laboratory's shelves as drawn: the board fits its field, the drawing
// follows a vial's button, and a full vial's light moves only while it may.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { LaboratoryShelves } from '@/components/rite/art/laboratory/shelves';
import {
  SHELF_MARGIN,
  SHELF_OVERHANG,
} from '@/components/rite/art/laboratory/shelf';
import { MOTION_OFF_KEY } from '@/lib/motion';
import type { Vial } from '@/lib/rite/types';

const shelves = (...boards: string[]): Vial[] =>
  boards.map((liquids, i) => ({
    id: `v${i}`,
    shape: i % 7,
    layers: Array.from(liquids, Number),
  }));
/** A vigil's board: ten liquids of four units and two spare vials. */
const VIGIL = shelves(
  ...'0123 4567 8901 2345 6789 0246 8135 7902 4681 3579'.split(' '),
  '',
  '',
);

const board = (vials: Vial[], selected = '', width = '100%') => (
  <div style={{ width }}>
    <LaboratoryShelves
      vials={vials}
      selected={selected}
      disabled={false}
      onSelect={() => {}}
      takePour={() => null}
    />
  </div>
);
const canvas = () => document.querySelector<HTMLCanvasElement>('.lab-canvas')!;
const vials = () => [...document.querySelectorAll<HTMLElement>('.vial')];
const field = () =>
  document.querySelector('.lab-shelves')!.getBoundingClientRect();
const picture = () => canvas().toDataURL();
const frames = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));

beforeEach(() => page.viewport(390, 844));
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.setItem(MOTION_OFF_KEY, 'off');
});

for (const [name, width, height] of [
  ['phone', 390, 844],
  ['PC', 1280, 800],
] as const)
  test(`a vigil's twelve vials show whole on a ${name}, all one size and unnumbered`, async () => {
    await page.viewport(width, height);
    await render(board(VIGIL, '', name === 'PC' ? '664px' : '100%'));
    const boxes = vials().map((vial) => vial.getBoundingClientRect());
    const room = field();
    expect(boxes).toHaveLength(12);
    expect(room.height).toBeLessThan(height);
    for (const box of boxes) {
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.width).toBe(boxes[0].width);
      expect(box.height).toBe(boxes[0].height);
      expect(box.top).toBeGreaterThanOrEqual(room.top);
      expect(box.bottom).toBeLessThanOrEqual(room.bottom);
      expect(box.left).toBeGreaterThanOrEqual(room.left);
      expect(box.right).toBeLessThanOrEqual(room.right);
    }
    expect(document.querySelector('.lab-shelves')!.textContent).toBe('');
  });

/** Whether anything opaque is drawn `above` pixels over the vial's rest. */
function drawnAbove(vial: HTMLElement, rest: DOMRect, above: number) {
  const scale = canvas().width / canvas().clientWidth;
  const room = field();
  const pixel = canvas()
    .getContext('2d')!
    .getImageData(
      Math.round(
        (rest.left - room.left + rest.width / 2 + SHELF_MARGIN) * scale,
      ),
      Math.round((rest.top - room.top + 14 - above + SHELF_OVERHANG) * scale),
      1,
      1,
    ).data;
  return pixel[3] > 150;
}

test('the picked vial is drawn lifted, where its button is', async () => {
  const { rerender } = await render(board(VIGIL));
  const [first] = vials();
  const rest = first.getBoundingClientRect();
  expect(drawnAbove(first, rest, 0)).toBe(true);
  expect(drawnAbove(first, rest, 14)).toBe(false);
  await rerender(board(VIGIL, 'v0'));
  await expect
    .poll(() => first.getBoundingClientRect().top)
    .toBe(rest.top - 14);
  await expect.poll(() => drawnAbove(first, rest, 14)).toBe(true);
});

test('a vial shows its colors before the pictures of its liquids have loaded', async () => {
  vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(
    false,
  );
  await render(board(shelves('012', '', '', '')));
  const [first] = vials();
  const box = first.getBoundingClientRect(),
    room = field(),
    scale = canvas().width / canvas().clientWidth;
  /** The color down the vial's middle, `part` of the way down its button. */
  const at = (part: number) =>
    canvas()
      .getContext('2d')!
      .getImageData(
        Math.round(
          (box.left - room.left + box.width / 2 + SHELF_MARGIN) * scale,
        ),
        Math.round(
          (box.top - room.top + box.height * part + SHELF_OVERHANG) * scale,
        ),
        1,
        1,
      ).data;
  const [red, , blue] = at(0.62);
  expect(red).toBeGreaterThan(blue * 2);
  const [lowRed, green, lowBlue] = at(0.85);
  expect(green).toBeGreaterThan(Math.max(lowRed, lowBlue) * 1.5);
});

const FULL = shelves('0000', '7777', '1212', '2121', '', '');

test('a full vial shows its cork at once, and its light rests under Reduce motion', async () => {
  await render(board(FULL));
  const [full, , mixed] = vials();
  expect(drawnAbove(full, full.getBoundingClientRect(), 8)).toBe(true);
  expect(drawnAbove(mixed, mixed.getBoundingClientRect(), 8)).toBe(false);
  // The pictures of the liquids arrive, then nothing changes.
  await frames(400);
  const still = picture();
  await frames(300);
  expect(picture()).toBe(still);
});

test('the light of a full vial moves, and stops while the page is hidden', async () => {
  localStorage.removeItem(MOTION_OFF_KEY);
  await render(board(FULL));
  await frames(400);
  const before = picture();
  await expect.poll(picture).not.toBe(before);

  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  document.dispatchEvent(new Event('visibilitychange'));
  const stopped = picture();
  await frames(300);
  expect(picture()).toBe(stopped);
  hidden.mockReturnValue(false);
  document.dispatchEvent(new Event('visibilitychange'));
  await expect.poll(picture).not.toBe(stopped);
});

test('a board with no full vial draws no frames of its own', async () => {
  localStorage.removeItem(MOTION_OFF_KEY);
  await render(board(VIGIL));
  await frames(400);
  const frame = vi.spyOn(window, 'requestAnimationFrame');
  await frames(200);
  expect(frame).not.toHaveBeenCalled();
});
