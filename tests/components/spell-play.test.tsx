import '../../app/styles/puzzles.css';
import '../../app/styles/spell.css';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { PuzzlePlayer } from '@/components/puzzles/player';
import { SpellGivenUp } from '@/components/puzzles/spell-player';
import { campaignPuzzle } from '@/lib/puzzles/campaign';
import { openPuzzle } from '@/lib/puzzles/open';
import { dealRoomPuzzle, type SpellPuzzle } from '@/lib/puzzles/room-deals';
import { startSpell } from '@/lib/puzzles/spell/play';

const stage = (n: number) => campaignPuzzle('spell', n) as SpellPuzzle;
const small = stage(1);
/** Eight letters and twelve words. */
const large = dealRoomPuzzle({ pattern: 'spell', level: 10, seed: 's0' });

let heard: string[] = [];
const hear = (event: Event) =>
  heard.push((event as CustomEvent<{ event: string }>).detail.event);
beforeEach(() => {
  heard = [];
  window.addEventListener('fearville:sound', hear);
});
afterEach(async () => {
  window.removeEventListener('fearville:sound', hear);
  localStorage.setItem('fearville-motion', 'off');
  await page.viewport(390, 844);
});

async function open(puzzle: SpellPuzzle) {
  const screen = await render(
    <section className="night-rite puzzle-play">
      <PuzzlePlayer pattern="spell" puzzle={openPuzzle(puzzle, 'salt')} />
    </section>,
  );
  await expect.element(control('Enter: cast the word')).toBeInTheDocument();
  return screen;
}
const control = (name: string) =>
  page.getByRole('button', { name, exact: true });
const stones = () =>
  [...document.querySelectorAll<HTMLElement>('.spell-stone')].slice(0, -2);
const lit = () =>
  stones()
    .filter((stone) => stone.getAttribute('aria-pressed') === 'true')
    .map((stone) => stone.getAttribute('aria-label')!.at(-1)!.toLowerCase());
/** The stones of a word, each once. */
function stonesOf(word: string) {
  const free = new Set(stones());
  return word.split('').map((letter) => {
    const stone = [...free].find((each) =>
      each.getAttribute('aria-label')!.endsWith(letter.toUpperCase()),
    )!;
    free.delete(stone);
    return stone;
  });
}
const middle = (element: Element) => {
  const { left, top, width, height } = element.getBoundingClientRect();
  return { clientX: left + width / 2, clientY: top + height / 2 };
};
type Spot = { clientX: number; clientY: number };
function point(type: string, at: Spot, more: PointerEventInit = {}) {
  const board = document.querySelector('.spell-scene')!;
  const target =
    type === 'pointerdown'
      ? document.elementFromPoint(at.clientX, at.clientY)!
      : board;
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      isPrimary: true,
      pointerId: 1,
      pointerType: 'touch',
      ...at,
      ...more,
    }),
  );
}
/** Down on the first stone and over the rest, without letting go. */
function drag(word: string) {
  const board = document.querySelector<HTMLElement>('.spell-scene')!;
  board.setPointerCapture = () => {};
  const spots = stonesOf(word).map(middle);
  point('pointerdown', spots[0]);
  for (const spot of spots.slice(1)) point('pointermove', spot);
  return spots.at(-1)!;
}
const words = () => document.querySelector('.spell-board ol')!.textContent;
const said = () => document.querySelector('.puzzle-player')!.textContent;

test('a word is spelled by finger, by taps and by keyboard, each alone', async () => {
  await open(small);
  const [first, second, third] = small.answer.words;

  // A finger over the stones casts as it lets go.
  const end = drag(first);
  await expect.poll(lit).toHaveLength(first.length);
  point('pointerup', end);
  await expect.poll(words).toContain(first);
  expect(lit()).toEqual([]);

  // Tapped letters stay lit until Enter.
  for (const stone of stonesOf(second)) await userEvent.click(stone);
  await expect.poll(lit).toHaveLength(second.length);
  await new Promise((done) => setTimeout(done, 400));
  expect(lit()).toHaveLength(second.length);
  await control('Enter: cast the word').click();
  await expect.poll(words).toContain(second);

  // So do typed ones, wherever the focus is.
  (document.activeElement as HTMLElement).blur();
  await userEvent.keyboard(third);
  await expect.poll(lit).toHaveLength(third.length);
  await userEvent.keyboard('{Enter}');
  await expect.poll(words).toContain(third);
  expect(said()).toContain(`${third} is right`);
});

test('the last letter goes back, the one before goes back, and Escape clears', async () => {
  await open(small);
  const [word] = small.answer.words;
  const at = stonesOf(word);
  for (const stone of at.slice(0, 3)) await userEvent.click(stone);
  await expect.poll(lit).toHaveLength(3);
  await userEvent.click(at[2]);
  await expect.poll(lit).toHaveLength(2);
  await userEvent.click(at[0]);
  await expect.poll(lit).toHaveLength(1);
  // A dialog around the board closes only on an Escape with nothing chosen.
  const heard: string[] = [];
  const listen = (event: KeyboardEvent) => heard.push(event.key);
  document.addEventListener('keydown', listen);
  await userEvent.keyboard('{Escape}');
  await expect.poll(lit).toHaveLength(0);
  expect(heard).toEqual([]);
  await userEvent.keyboard('{Escape}');
  expect(heard).toEqual(['Escape']);
  document.removeEventListener('keydown', listen);
  await userEvent.keyboard(word.slice(0, 2));
  await userEvent.keyboard('{Backspace}');
  await expect.poll(lit).toHaveLength(1);
});

test('a finger that leaves, is taken away or is joined by another casts nothing', async () => {
  await open(small);
  const [word] = small.answer.words;
  drag(word);
  point('pointermove', { clientX: 4, clientY: 60 });
  point('pointerup', { clientX: 4, clientY: 60 });
  await expect.poll(lit).toEqual([]);
  drag(word);
  point('pointercancel', { clientX: 4, clientY: 60 });
  await expect.poll(lit).toEqual([]);
  const end = drag(word);
  point('pointerdown', end, { pointerId: 2, isPrimary: false });
  await expect.poll(lit).toEqual([]);
  point('pointerup', end);
  expect(words()).not.toContain(word);
  expect(heard).not.toContain('spell.wrong');
  // The page neither scrolls nor selects under the finger.
  const board = getComputedStyle(document.querySelector('.spell-scene')!);
  expect([board.touchAction, board.userSelect]).toEqual(['none', 'none']);
});

test('extra, repeated and wrong words are told apart, and only the first two are kept', async () => {
  await open(small);
  const [word] = small.answer.words;
  const cast = async (letters: string) => {
    await userEvent.keyboard(letters);
    await userEvent.keyboard('{Enter}');
  };
  await cast(word);
  await cast(word);
  await cast(small.answer.extras[0]);
  await cast(small.answer.extras[0]);
  await cast(small.board.letters.slice(0, 2));
  expect(heard.filter((event) => !/first|join|open/.test(event))).toEqual([
    expect.stringMatching(/^spell\.(irons|embers|fireflies|ring)$/),
    ...heard.filter((event) => /quill|burn|seep|carry|line/.test(event)),
    'spell.glint',
    'spell.extra',
    'spell.wrong',
    'spell.wrong',
  ]);
  expect(said()).toContain('is not one of the words');
});

test('shuffling moves every letter once, and not while letters are lit', async () => {
  await open(large);
  const order = () => stones().map((stone) => stone.ariaLabel);
  const before = order();
  await control('Shuffle the letters').click();
  await expect.poll(order).not.toEqual(before);
  const after = order();
  expect(new Set(after)).toEqual(new Set(before));
  await userEvent.click(stones()[0]);
  await expect
    .element(control('Shuffle the letters'))
    .toHaveAttribute('aria-disabled', 'true');
  stones().at(-1)!.focus();
  document
    .querySelector<HTMLElement>('[aria-label="Shuffle the letters"]')!
    .click();
  expect(order()).toEqual(after);
});

test('three right words at once, and all of them end in place', async () => {
  localStorage.removeItem('fearville-motion');
  await open(large);
  await expect.poll(() => heard).toContain('spell.open');
  const [first, second, third] = large.answer.words;
  await new Promise((done) => setTimeout(done, 3200));
  for (const word of [first, second, third])
    await userEvent.keyboard(`${word}{Enter}`);
  for (const word of [first, second, third])
    await expect.poll(words).toContain(word);
  await expect
    .poll(() => heard.filter((event) => event === 'spell.wrong'))
    .toEqual([]);
});

for (const motion of ['on', 'off'])
  test(`the result waits for the ending, with motion ${motion}`, async () => {
    if (motion === 'on') localStorage.removeItem('fearville-motion');
    await open(small);
    if (motion === 'on') await new Promise((done) => setTimeout(done, 4200));
    const all = small.answer.words;
    for (const word of all) await userEvent.keyboard(`${word}{Enter}`);
    expect(!document.querySelector('.puzzle-solved')).toBe(motion === 'on');
    await expect
      .poll(() => document.querySelector('.puzzle-solved h2'), {
        timeout: 12_000,
      })
      .not.toBeNull();
    expect(heard.filter((event) => event === 'spell.win')).toHaveLength(1);
    expect(heard).toContain('spell.last');
  }, 30_000);

for (const [width, height] of [
  [320, 568],
  [390, 844],
  [768, 1024],
  [1440, 900],
])
  test(`everything fits at ${width}px, with stones of 44px`, async () => {
    await page.viewport(width, height);
    for (const puzzle of [small, large]) {
      const screen = await open(puzzle);
      const scene = document
        .querySelector('.spell-scene')!
        .getBoundingClientRect();
      const at = [...document.querySelectorAll('.spell-stone')].map((each) =>
        each.getBoundingClientRect(),
      );
      for (const stone of at) {
        expect(stone.width).toBeGreaterThanOrEqual(43.5);
        expect(stone.left).toBeGreaterThanOrEqual(scene.left);
        expect(stone.right).toBeLessThanOrEqual(scene.right);
        expect(stone.bottom).toBeLessThanOrEqual(scene.bottom);
      }
      await page.screenshot({
        path: `../../work/shots/c-${width}-${puzzle.board.letters.length}.png`,
      });
      await screen.unmount();
    }
  });

test('given up, every missing word shows, and one opened again is still', async () => {
  localStorage.removeItem('fearville-motion');
  const board = openPuzzle(small, 'salt').spell!;
  const state = startSpell(board);
  const answer = { ...state, placed: small.answer.words };
  let ended = 0;
  const givenUp = (live: boolean) => (
    <SpellGivenUp
      board={board}
      state={state}
      answer={answer}
      live={live}
      onEnded={() => ended++}
    />
  );
  const screen = await render(givenUp(true));
  await expect.poll(() => heard).toEqual(['spell.concede']);
  for (const word of small.answer.words) expect(words()).toContain(word);
  expect(ended).toBe(0);
  // Skip.
  await screen.rerender(givenUp(false));
  await expect.poll(() => ended).toBe(1);
  await screen.unmount();
  await render(givenUp(false));
  await expect.poll(() => document.querySelector('.spell-waiting')).toBeNull();
  expect(heard).toEqual(['spell.concede']);
});
