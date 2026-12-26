// A pour on the laboratory's shelves: what plays, what sounds, on whose device,
// and that the next pour never waits for the last one.
import { useEffect, useState } from 'react';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { LaboratoryShelves } from '@/components/rite/art/laboratory/shelves';
import { SOUND_REQUEST_EVENT, type SoundRequest } from '@/components/hub/sound';
import { useVialTaps } from '@/hooks/use-vials';
import { MOTION_OFF_KEY } from '@/lib/motion';
import type { Vial } from '@/lib/rite/types';

const shelves = (...boards: string[]): Vial[] =>
  boards.map((liquids, i) => ({
    id: `v${i}`,
    shape: 0,
    layers: Array.from(liquids, Number),
  }));
const written = (vials: Vial[]) =>
  vials.map((v) => v.layers.join('')).join(' ');

let heard: string[] = [];
const listen = (event: Event) => {
  const {
    event: name,
    variant,
    rate,
  } = (event as CustomEvent<SoundRequest>).detail;
  heard.push(
    name === 'rite.move.lab'
      ? `pour ${variant} ${rate! > 1 ? 'high' : 'low'}`
      : name,
  );
};
beforeEach(async () => {
  await page.viewport(390, 844);
  localStorage.removeItem(MOTION_OFF_KEY);
  heard = [];
  window.addEventListener(SOUND_REQUEST_EVENT, listen);
});
afterEach(() => {
  window.removeEventListener(SOUND_REQUEST_EVENT, listen);
  localStorage.setItem(MOTION_OFF_KEY, 'off');
});

/** The shelves on a device that pours, and the boards others send it. */
async function open(start: Vial[], watching = false) {
  const rested: string[] = [];
  const board = { show: (_: Vial[]) => {}, vials: start };
  function Device() {
    const [vials, setVials] = useState(start);
    const [field, setField] = useState<HTMLElement | null>(null);
    const { from, takePour, tap } = useVialTaps({
      vials,
      shelves: { current: field },
      onRefused: () => {},
      onPour: (_, after) => setVials(after),
    });
    useEffect(() => {
      board.show = setVials;
      board.vials = vials;
    }, [vials]);
    return (
      <div ref={setField}>
        <LaboratoryShelves
          vials={vials}
          selected={from}
          disabled={false}
          onSelect={tap}
          takePour={takePour}
          watching={watching}
          onRest={(at) => rested.push(written(at))}
        />
      </div>
    );
  }
  await render(<Device />);
  return { board, rested };
}
const vial = (n: number) =>
  document.querySelector<HTMLElement>(`[data-vial="v${n}"]`)!;
const pouring = () =>
  document.querySelector<HTMLElement>('.lab-shelves')!.dataset.pouring;
/** Two taps, each its own event as a finger's are. */
const pour = async (from: number, to: number) => {
  vial(from).click();
  await Promise.resolve();
  vial(to).click();
  await Promise.resolve();
};
const name = (n: number) => vial(n).getAttribute('aria-label');

test('a pour plays and sounds once on the device that made it, whatever the server repeats', async () => {
  const { board, rested } = await open(shelves('011', '1', '22', ''));
  expect(rested).toEqual(['011 1 22 ']);
  await pour(0, 1);
  await expect.poll(pouring).toBe('v0 v1');
  board.show(structuredClone(board.vials));
  await expect.poll(() => heard).toEqual(['pour 2 low']);
  expect(rested).toHaveLength(1);
  board.show(structuredClone(board.vials));
  await expect.poll(pouring).toBeUndefined();
  expect(heard).toEqual(['pour 2 low']);
  expect(rested).toEqual(['011 1 22 ', '0 111 22 ']);
});

test('the ring is higher the fuller the vial is', async () => {
  await open(shelves('01', '111', '02', ''));
  await pour(2, 3);
  await expect.poll(() => heard).toEqual(['pour 1 low']);
  await pour(0, 1);
  await expect.poll(() => heard).toContain('pour 1 high');
});

test('ten quick pours all register, and each finishes the one before', async () => {
  const { board, rested } = await open(shelves('0', '', '1212', '2121'));
  for (let i = 0; i < 10; i++) await pour(i % 2, (i + 1) % 2);
  await expect.poll(() => rested.length).toBe(11);
  expect(written(board.vials)).toBe('0  1212 2121');
  expect(pouring()).toBeUndefined();
});

test('filling a vial sounds once as it locks, and an undo shows at once', async () => {
  const start = shelves('011', '11', '0', '');
  const { board } = await open(start);
  await pour(0, 1);
  await expect.poll(() => heard).toEqual(['pour 2 high', 'rite.fill.lab']);
  await expect.poll(pouring).toBeUndefined();
  board.show(start);
  await expect.poll(() => name(1)).toMatch(/room for 2/);
  expect(pouring()).toBeUndefined();
  expect(heard).toHaveLength(2);
});

test('the solving pour leaves its last sound to the solve', async () => {
  const { rested } = await open(shelves('0', '000', '1111'));
  await pour(0, 1);
  await expect.poll(() => rested.length).toBe(2);
  expect(heard).toEqual(['pour 1 high']);
});

test('a pour the server takes back stops at once', async () => {
  const start = shelves('0', '000', '12', '21');
  const { board, rested } = await open(start, true);
  await pour(0, 1);
  await expect.poll(pouring).toBe('v0 v1');
  board.show(structuredClone(start));
  await expect.poll(pouring).toBeUndefined();
  await new Promise((resolve) => setTimeout(resolve, 1200));
  expect(rested.at(-1)).toBe(written(start));
  expect(heard).toEqual([]);
});

test('a pour by another member plays without a sound; an undone one only shows', async () => {
  const start = shelves('011', '1', '22', '');
  const { board } = await open(start, true);
  board.show(shelves('0', '111', '22', ''));
  await expect.poll(pouring).toBe('v0 v1');
  await expect.poll(pouring).toBeUndefined();
  board.show(start);
  await expect.poll(() => name(1)).toMatch(/1 unit of red/);
  expect(pouring()).toBeUndefined();
  expect(heard).toEqual([]);
});

test('under Reduce motion the board is right at once, and still sounds', async () => {
  localStorage.setItem(MOTION_OFF_KEY, 'off');
  const { rested } = await open(shelves('011', '11', '0', ''));
  await pour(0, 1);
  await expect.poll(() => rested).toEqual(['011 11 0 ', '0 1111 0 ']);
  expect(pouring()).toBeUndefined();
  expect(heard).toEqual(['pour 2 high', 'rite.fill.lab']);
});

test('a board that opens with full vials plays nothing', async () => {
  await open(shelves('0000', '1111', '23', '32'));
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(pouring()).toBeUndefined();
  expect(heard).toEqual([]);
});
