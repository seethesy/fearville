import '../../app/hub.css';
import '../../app/styles/puzzles.css';
import { useEffect, useState } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { CaseBoard } from '@/components/rite/case/board';
import { NO_NOTES, type CaseNotes } from '@/lib/rite/case-notes';
import { openStreet } from '@/lib/rite/grid/answers';
import { KILLING } from '@/lib/rite/grid/vocabulary';
import type { CaseScope, Triple } from '@/lib/rite/types';
import type { SoundRequest } from '@/components/hub/sound';

// Doctor, Librarian and Mortician at the Garden, House and Market; the
// killing was at the House.
const SCOPE: CaseScope = {
  suspects: [1, 2, 4],
  places: [1, 2, 3],
  activities: [0, 11, KILLING],
  scene: 2,
};
const LONG =
  'Whoever was at the Market, whoever was reading and the Doctor were three different people who never met on the street that night.';
const CLUES = [
  { id: 'one', text: 'The Doctor was in the Garden.' },
  { id: 'two', text: LONG },
  { id: 'three', text: 'The Librarian was reading.' },
];

// The clues keep their size for one case, so each test has its own.
let name = '';
let sounds: string[] = [];
const hear = (event: Event) =>
  sounds.push((event as CustomEvent<SoundRequest>).detail.event);
beforeEach(({ task }) => {
  name = task.id;
  sounds = [];
  window.addEventListener('fearville:sound', hear);
});
afterEach(async () => {
  window.removeEventListener('fearville:sound', hear);
  await page.viewport(390, 844);
});

let street: Triple[] = [];
let written: CaseNotes = NO_NOTES;
function Board({
  start = openStreet(SCOPE),
  scope = SCOPE,
  ...rest
}: {
  start?: Triple[];
  scope?: CaseScope;
  locked?: boolean;
  wrong?: number;
}) {
  const [placements, setPlacements] = useState(start);
  const [notes, setNotes] = useState(NO_NOTES);
  useEffect(() => {
    street = placements;
    written = notes;
  });
  return (
    <div style={{ height: 780, display: 'flex' }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        <CaseBoard
          name={name}
          scope={scope}
          placements={placements}
          clues={CLUES}
          notes={notes}
          locked={false}
          onPlace={setPlacements}
          onNotes={setNotes}
          foot={null}
          {...rest}
        />
      </div>
    </div>
  );
}
const button = (name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const at = (place: number) => street.find((row) => row.location === place)!;
const find = (selector: string) =>
  document.querySelector<HTMLElement>(selector)!;
const drag = (from: ReturnType<typeof button>, to: HTMLElement) =>
  userEvent.dragAndDrop(from, to, { steps: 8 });

test('a piece is dragged from its row, on to another place, and off the street', async () => {
  await render(<Board />);
  // Anywhere on a place will do: the piece finds its own slot.
  await drag(button('Doctor'), find('[data-place="1"] > b'));
  expect(at(1).character).toBe(1);
  await expect.element(button('Garden, suspect, Doctor')).toBeVisible();
  await expect.element(button('Doctor')).not.toBeInTheDocument();
  await drag(button('Garden, suspect, Doctor'), find('[data-place="3"] > b'));
  expect([at(1).character, at(3).character]).toEqual([-1, 1]);
  await drag(button('Market, suspect, Doctor'), find('.case-notes h3'));
  expect(at(3).character).toBe(-1);
  await expect.element(button('Doctor')).toBeVisible();
  // A drag is not also a tap.
  await expect
    .element(button('Doctor'))
    .toHaveAttribute('aria-pressed', 'false');
});

test('a filled slot swaps with a piece from the street and gives way to one from its row', async () => {
  await render(<Board />);
  await drag(button('Doctor'), find('[data-place="1"] > b'));
  await drag(button('Librarian'), find('[data-place="2"] > b'));
  await drag(button('Garden, suspect, Doctor'), find('[data-place="2"] > b'));
  expect([at(1).character, at(2).character]).toEqual([2, 1]);
  await drag(button('Mortician'), find('[data-place="2"] > b'));
  expect([at(1).character, at(2).character]).toEqual([2, 4]);
  await expect.element(button('Doctor')).toBeVisible();
});

test('taps alone, and keys alone, place a piece and take it off', async () => {
  await render(<Board />);
  await button('Reading').click();
  await expect
    .element(button('Reading'))
    .toHaveAttribute('aria-pressed', 'true');
  await button('Garden, suspect, empty').click();
  expect(at(1).activity).toBe(0);
  await button('Garden, activity, Reading').click();
  expect(at(1).activity).toBe(-1);

  (button('Mortician').element() as HTMLElement).focus();
  await userEvent.keyboard('{Enter}');
  (button('Market, suspect, empty').element() as HTMLElement).focus();
  await userEvent.keyboard('{Enter}');
  expect(at(3).character).toBe(4);
  // Focus stays on the slot, which now names the suspect.
  await expect.element(button('Market, suspect, Mortician')).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  expect(at(3).character).toBe(-1);
});

test('the killing stays, whatever is tried, and says why', async () => {
  await render(<Board />);
  const crime = button('House, activity, Killing, the scene of the crime');
  const said = page.getByText('The killing stays where it happened.');
  await drag(crime, find('[data-place="1"] > b'));
  await expect.element(said).toBeVisible();
  expect(at(2).activity).toBe(KILLING);
  await button('Reading').click();
  await crime.click({ force: true });
  expect(at(2).activity).toBe(KILLING);
  await expect.element(said).toBeVisible();
});

test('a player who cannot place anything picks nothing up', async () => {
  await render(<Board locked />);
  await drag(button('Doctor'), find('[data-place="1"] > b'));
  await button('Doctor').click({ force: true });
  await expect
    .element(button('Doctor'))
    .toHaveAttribute('aria-pressed', 'false');
  expect(street).toEqual(openStreet(SCOPE));
});

test('a case saved without a killing shows all five of everything', async () => {
  const everything = {
    suspects: [0, 1, 2, 3, 4],
    places: [0, 1, 2, 3, 4],
    activities: [0, 1, 2, 3, 4],
  };
  await render(<Board scope={everything} start={openStreet()} />);
  expect(document.querySelectorAll('.case-piece')).toHaveLength(10);
  expect(document.querySelectorAll('[data-place]')).toHaveLength(5);
  expect(document.querySelectorAll('.case-square')).toHaveLength(75);
  expect(document.querySelector('[data-scene]')).toBeNull();
});

test('a square is ruled out, confirmed and emptied, and its line follows', async () => {
  await render(<Board />);
  const square = (mark: string) => button(`Garden, Doctor, ${mark}`);
  await square('empty').click();
  await square('ruled out').click();
  await expect.element(square('confirmed')).toBeInTheDocument();
  await expect
    .element(button('Garden, Librarian, ruled out by another square'))
    .toBeInTheDocument();
  await expect
    .element(button('House, Doctor, ruled out by another square'))
    .toBeInTheDocument();
  // Only within its own grid.
  await expect.element(button('Reading, Doctor, empty')).toBeInTheDocument();
  expect(written.squares).toEqual(['l1c1y']);
  // The street marks a place the notes rule out, and still takes the piece.
  await button('Librarian').click();
  const out = button('Garden, suspect, empty, ruled out in your notes');
  await out.click();
  expect(at(1).character).toBe(2);
  await square('confirmed').click();
  await expect.element(square('empty')).toBeInTheDocument();
  expect(written.squares).toEqual([]);
  expect(sounds.filter((event) => event === 'case.note')).toHaveLength(3);
});

test('the squares are reached, read and changed with the keyboard', async () => {
  await render(<Board />);
  (button('Garden, Doctor, empty').element() as HTMLElement).focus();
  await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
  await expect.element(button('Reading, Doctor, empty')).toHaveFocus();
  await userEvent.keyboard('{ArrowRight}{Enter}{Space}');
  const square = button('Reading, Librarian, confirmed');
  await expect.element(square).toHaveFocus();
  // Clear of the names along the edges and of the clues over the bottom.
  const box = square.element().getBoundingClientRect();
  const panel = find('.case-clues').getBoundingClientRect();
  const names = find('[data-edge="top"]').getBoundingClientRect();
  expect(box.bottom).toBeLessThanOrEqual(panel.top + 1);
  expect(box.top).toBeGreaterThanOrEqual(names.bottom - 1);
  // The scene of the crime is known, and cannot be changed.
  await button('House, Killing, confirmed, the scene of the crime').click({
    force: true,
  });
  expect(written.squares).toEqual(['a0c2y']);
});

test('the notes move and zoom without marking anything', async () => {
  await render(<Board />);
  const place = () =>
    ['--x', '--y', '--z'].map((name) =>
      parseFloat(find('.case-sheet').style.getPropertyValue(name)),
    );
  await expect.poll(() => place()[2]).toBeCloseTo(0.92);
  await userEvent.dragAndDrop(
    button('Garden, Librarian, empty'),
    find('.case-names[data-edge="corner"]'),
    { steps: 6 },
  );
  expect(place()[0]).toBeLessThan(-40);
  expect(written).toEqual(NO_NOTES);
  await button('Zoom in').click();
  expect(place()[2]).toBeCloseTo(1.15);
  await button('Show the whole grid').click();
  const [x, y, z] = place();
  expect([x, y]).toEqual([0, 0]);
  expect(z).toBeLessThan(0.92);
  const sheet = find('.case-sheet').getBoundingClientRect();
  const last = button('Stargazing, Mortician, empty')
    .element()
    .getBoundingClientRect();
  expect(last.bottom).toBeLessThanOrEqual(sheet.bottom);
  // The wheel zooms about the pointer, and leaves the page alone.
  const turn = new WheelEvent('wheel', {
    deltaY: -200,
    bubbles: true,
    cancelable: true,
  });
  find('.case-sheet').dispatchEvent(turn);
  expect(turn.defaultPrevented).toBe(true);
  expect(place()[2]).toBeGreaterThan(z);
});

const order = () =>
  [...document.querySelectorAll<HTMLElement>('[data-clue]')].map(
    (row) => row.dataset.clue,
  );
test('a crossed-out clue goes to the bottom and comes back to its place', async () => {
  await render(<Board />);
  await expect.element(page.getByText('3 left')).toBeVisible();
  await button('The Doctor was in the Garden.').click();
  await expect.element(page.getByText('2 left')).toBeVisible();
  const crossed = button(/^The Doctor was in the Garden\. ?\(crossed out\)$/);
  await expect.element(crossed).toHaveAttribute('aria-pressed', 'true');
  await expect.element(crossed).toHaveFocus();
  await button('The Librarian was reading.').click();
  await expect.poll(order).toEqual(['two', 'one', 'three']);
  await crossed.click();
  await expect.poll(order).toEqual(['one', 'two', 'three']);
  expect(written.marked).toEqual(['three']);
  expect(sounds).toEqual([
    'case.clue.cross',
    'case.clue.cross',
    'case.clue.wipe',
  ]);
});

test('a rule goes through every line of a clue', async () => {
  await render(<Board />);
  const clue = button(LONG);
  const text = clue.element().querySelector<HTMLElement>('.case-clue-text')!;
  expect(text.getClientRects().length).toBeGreaterThanOrEqual(3);
  expect(getComputedStyle(text).backgroundSize).toMatch(/^0%/);
  await clue.click();
  await expect
    .poll(() => getComputedStyle(text).backgroundSize)
    .toBe('100% 2.5px');
  // One background for the whole run of text, not one for each line.
  expect(getComputedStyle(text).boxDecorationBreak ?? 'slice').toBe('slice');
});

test('the clues open at half the notes, resize by mouse and keys, and fold', async () => {
  await render(<Board />);
  const panel = find('.case-clues');
  const high = () => panel.getBoundingClientRect().height;
  const desk = find('.case-desk').getBoundingClientRect();
  expect(high()).toBeGreaterThanOrEqual(desk.height / 2 - 1);
  const start = high();
  const handle = page.getByRole('separator', { name: 'Height of the clues' });
  (handle.element() as HTMLElement).focus();
  await userEvent.keyboard('{ArrowUp}');
  expect(high()).toBe(start + 32);
  // As far up as the board goes, and no further.
  await userEvent.keyboard('{End}');
  expect(panel.getBoundingClientRect().top).toBeGreaterThanOrEqual(0);
  await userEvent.keyboard('{Home}');
  expect(high()).toBe(100);
  await userEvent.dragAndDrop(handle, find('.case-row'), { steps: 6 });
  expect(high()).toBeGreaterThan(200);
  const pulled = high();
  await button('Fold the clues').click();
  expect(high()).toBeLessThan(60);
  await expect.element(page.getByText('3 left')).toBeVisible();
  await button('Open the clues').click();
  expect(high()).toBe(pulled);
});

test('a wrong check says so once, and never which piece is wrong', async () => {
  const { rerender } = await render(<Board wrong={0} />);
  const said = page.getByText('Someone’s alibi doesn’t hold up.');
  await expect.element(said).not.toBeInTheDocument();
  await rerender(<Board wrong={1} />);
  await expect.element(said).toBeVisible();
});

test.each([320, 390, 768, 1440])(
  'everything on the street fits %ipx: one scene, no clipped name, targets of 44px',
  async (width) => {
    await page.viewport(width, 844);
    const everything = {
      suspects: [0, 1, 2, 3, 4],
      places: [0, 1, 2, 3, 4],
      activities: [0, 2, 11, 13, KILLING],
      scene: 4,
    };
    await render(<Board scope={everything} start={openStreet(everything)} />);
    for (const slot of document.querySelectorAll('.case-slot, .case-piece')) {
      const { width: w, height: h } = slot.getBoundingClientRect();
      expect(Math.min(w, h)).toBeGreaterThanOrEqual(44);
    }
    for (const row of document.querySelectorAll('.case-row')) {
      const tops = [...row.querySelectorAll('.case-piece')].map(
        (piece) => piece.getBoundingClientRect().top,
      );
      expect(new Set(tops).size).toBe(1);
    }
    // No name runs into the next one or off the screen.
    for (const names of ['.case-place > b', '.case-row small']) {
      const boxes = [...document.querySelectorAll(names)].map((name) =>
        name.getBoundingClientRect(),
      );
      boxes.forEach((box, i) => {
        expect(box.left).toBeGreaterThanOrEqual(0);
        expect(box.right).toBeLessThanOrEqual(width);
        const next = boxes[i + 1];
        if (next && next.top === box.top)
          expect(next.left).toBeGreaterThanOrEqual(box.right);
      });
    }
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  },
);

vi.setConfig({ testTimeout: 20_000 });
