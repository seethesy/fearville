import '../../app/styles/table-marks.css';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { SeatRing, type RingSeat } from '@/components/table-marks/seat-ring';
import { PlayerTile, PlayerTiles } from '@/components/table-marks/player-tile';
import { PathLanterns, VoteLanterns } from '@/components/table-marks/lanterns';
import {
  DoomedPlank,
  NightRiteMark,
  Stars,
} from '@/components/table-marks/marks';

const seats = (count: number): RingSeat[] =>
  Array.from({ length: count }, (_, i) => ({
    seat: i + 1,
    player: { id: `p${i + 1}`, name: `Player ${i + 1}` },
  }));
const all = (selector: string) => [
  ...document.querySelectorAll<HTMLElement>(selector),
];
const animations = (selector: string) =>
  all(selector).flatMap((el) => el.getAnimations().length);

beforeEach(() => {
  localStorage.removeItem('fearville-motion');
});
afterEach(async () => {
  localStorage.setItem('fearville-motion', 'off');
  document.documentElement.classList.remove('reduce-motion');
  await page.viewport(414, 896);
});

for (const count of [5, 12, 20])
  test(`${count} seats at 320px are each at least 44px and never overlap`, async () => {
    await page.viewport(320, 720);
    await render(
      <div style={{ padding: '0 16px' }}>
        <SeatRing label="The table" seats={seats(count)} onSeat={() => {}} />
      </div>,
    );
    const ring = document.querySelector('.seat-ring')!.getBoundingClientRect();
    const boxes = all('.ring-seat').map((el) => el.getBoundingClientRect());
    expect(boxes).toHaveLength(count);
    boxes.forEach((a, i) => {
      expect(a.width).toBeGreaterThanOrEqual(44);
      expect(a.height).toBeGreaterThanOrEqual(44);
      expect(a.left).toBeGreaterThanOrEqual(ring.left - 0.5);
      expect(a.right).toBeLessThanOrEqual(ring.right + 0.5);
      expect(a.bottom).toBeLessThanOrEqual(ring.bottom + 0.5);
      for (const b of boxes.slice(i + 1))
        expect(
          a.right <= b.left + 0.01 ||
            b.right <= a.left + 0.01 ||
            a.bottom <= b.top + 0.01 ||
            b.bottom <= a.top + 0.01,
        ).toBe(true);
    });
    // Seat 1 is at the front, and the second to its left: clockwise.
    expect(boxes[0].bottom).toBeCloseTo(ring.bottom, 0);
    expect(boxes[1].left).toBeLessThan(boxes[0].left);
  });

test('a seat says its number, who sits there and what is marked on it', async () => {
  const onSeat = vi.fn();
  const table: RingSeat[] = [
    ...seats(3),
    { seat: 4 },
    {
      seat: 5,
      mine: true,
      note: 'voted Yes',
      player: { id: 'me', name: 'Sam', dead: true },
    },
  ];
  const screen = await render(
    <SeatRing label="The table" seats={table} onSeat={onSeat}>
      <p>The middle</p>
    </SeatRing>,
  );
  await expect
    .element(screen.getByRole('list', { name: 'The table' }))
    .toBeVisible();
  expect(all('.ring-seat').map((el) => el.getAttribute('aria-label'))).toEqual([
    'Seat 1, Player 1',
    'Seat 2, Player 2',
    'Seat 3, Player 3',
    'Seat 4, empty',
    'Seat 5, Sam, you, dead, voted Yes',
  ]);
  // Names under the pictures, and the number of an empty seat and a dead
  // player's.
  expect(all('.ring-name').map((el) => el.textContent)).toEqual([
    'Player 1',
    'Player 2',
    'Player 3',
    'You',
  ]);
  expect(all('.ring-number').map((el) => el.textContent)).toEqual(['4', '5']);
  await screen.getByRole('button', { name: 'Seat 4, empty' }).click();
  expect(onSeat).toHaveBeenCalledWith(table[3]);
});

test('above twelve seats show their numbers, and names are only spoken', async () => {
  await render(<SeatRing label="The table" seats={seats(13)} />);
  expect(all('.ring-name')).toHaveLength(0);
  expect(all('.ring-number')).toHaveLength(13);
  // Nothing to tap: a picture of the table.
  expect(all('.seat-ring button')).toHaveLength(0);
  expect(all('.ring-seat .sr-only')[12].textContent).toBe('Seat 13, Player 13');
});

test('dead, chosen and unavailable tiles are told apart by words and marks, not color', async () => {
  const choose = vi.fn();
  const tile = (name: string, more: object) => (
    <PlayerTile
      player={{ id: name, name, dead: name === 'Dana' }}
      onChoose={() => choose(name)}
      {...more}
    />
  );
  const screen = await render(
    <PlayerTiles label="Choose a player">
      {tile('Ana', {})}
      {tile('Ben', { chosen: true })}
      {tile('Dana', {})}
      {tile('Eve', { unavailable: 'Chosen last night' })}
    </PlayerTiles>,
  );
  const [ana, ben, dana, eve] = all('.player-tile');
  expect([ana, ben, dana, eve].map((el) => el.innerText)).toEqual([
    'Ana',
    'Ben',
    expect.stringMatching(/^Dana\s+Dead$/),
    expect.stringMatching(/^Eve\s+Chosen last night$/),
  ]);
  expect(ben.getAttribute('aria-pressed')).toBe('true');
  expect(all('.player-tile-check')).toHaveLength(1);
  expect(ben.querySelector('.player-tile-check')).not.toBeNull();
  // The dead have a gray picture and nothing drawn over it.
  expect(getComputedStyle(dana.querySelector('.player-avatar')!).filter).toBe(
    'grayscale(1)',
  );
  expect(dana.querySelectorAll('svg')).toHaveLength(0);
  expect((eve as HTMLButtonElement).disabled).toBe(true);
  await screen.getByRole('button', { name: 'Dana Dead' }).click();
  expect(choose.mock.calls).toEqual([['Dana']]);
});

test('vote lanterns light from the left, flare as they light and go out still', async () => {
  const screen = await render(<VoteLanterns yes={2} needed={5} />);
  const lit = () => all('.lantern').map((el) => el.hasAttribute('data-lit'));
  expect(lit()).toEqual([true, true, false, false, false]);
  expect(all('[data-flare]')).toHaveLength(0);
  await expect
    .element(screen.getByRole('img', { name: '2 Yes of 5 needed' }))
    .toBeVisible();
  await screen.rerender(<VoteLanterns yes={3} needed={5} />);
  expect(lit()).toEqual([true, true, true, false, false]);
  const flaring = all('[data-flare]');
  expect(flaring).toEqual([all('.lantern')[2]]);
  expect(flaring[0].getAnimations()[0].effect?.getTiming().duration).toBe(500);
  await screen.rerender(<VoteLanterns yes={1} needed={5} />);
  expect(lit()).toEqual([true, false, false, false, false]);
  expect(all('[data-flare]')).toHaveLength(0);
});

test('more than ten vote lanterns stand in even rows', async () => {
  await page.viewport(320, 720);
  await render(<VoteLanterns yes={0} needed={11} />);
  const rows = new Map<number, number>();
  for (const el of all('.lantern')) {
    const { top, width } = el.getBoundingClientRect();
    rows.set(top, (rows.get(top) ?? 0) + 1);
    expect(width).toBeGreaterThan(20);
  }
  expect([...rows.values()]).toEqual([6, 5]);
});

test('a path says which step is done, current, waiting and put off', async () => {
  await render(
    <PathLanterns
      label="Tonight"
      steps={(['done', 'later', 'current', 'waiting'] as const).map(
        (state) => ({
          key: state,
          state,
          content: <p>{state} step</p>,
        }),
      )}
    />,
  );
  expect(all('.path-lanterns li').map((el) => el.textContent)).toEqual([
    'Donedone step',
    'Put offlater step',
    'Nowcurrent step',
    'Waitingwaiting step',
  ]);
  expect(all('[aria-current="step"]')).toHaveLength(1);
  expect(all('[data-lit]')).toHaveLength(1);
  expect(all('.path-later')).toHaveLength(1);
});

test('the plank slams on, lifts off, and just hangs when it is up already', async () => {
  const picture = (up: boolean) => (
    <span style={{ position: 'relative', width: 60, height: 60 }}>
      <DoomedPlank up={up} />
    </span>
  );
  const screen = await render(picture(true));
  const plank = all('.doomed-plank')[0];
  expect(plank.getAnimations()).toHaveLength(0);
  expect(plank.querySelector('.sr-only')?.textContent).toBe('Doomed');
  await screen.rerender(picture(false));
  expect(plank.querySelector('.sr-only')).toBeNull();
  await expect.poll(() => getComputedStyle(plank).opacity).toBe('0');
  await screen.rerender(picture(true));
  expect(plank.getAnimations()[0].effect?.getTiming().duration).toBe(300);
});

test('with Reduce motion lanterns and the plank change at once', async () => {
  document.documentElement.classList.add('reduce-motion');
  const marks = (yes: number, up: boolean) => (
    <>
      <VoteLanterns yes={yes} needed={4} />
      <DoomedPlank up={up} />
    </>
  );
  const screen = await render(marks(0, false));
  await screen.rerender(marks(4, true));
  expect(animations('.lantern, .doomed-plank').some(Boolean)).toBe(false);
  expect(getComputedStyle(all('.doomed-plank')[0]).opacity).toBe('1');
  await screen.rerender(marks(4, false));
  expect(getComputedStyle(all('.doomed-plank')[0]).opacity).toBe('0');
});

test('stars and the Night Rite mark', async () => {
  const screen = await render(
    <>
      <Stars value={3} />
      <NightRiteMark />
    </>,
  );
  await expect
    .element(screen.getByRole('img', { name: '3 of 5 stars' }))
    .toBeVisible();
  expect(
    all('.stars img').map((el) => el.getAttribute('src')!.includes('empty')),
  ).toEqual([false, false, false, true, true]);
  // The name stands beside the mark, so the picture itself says nothing.
  expect(all('.night-rite-mark')[0].getAttribute('alt')).toBe('');
});
