// The AI games of the Admin console in a phone's width.
import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { PARTS } from '@/lib/ai-games/enjoyment';
import type { RunSettings } from '@/lib/ai-games/settings';
import {
  button,
  events,
  felt,
  fits,
  heading,
  lines,
  log,
  open,
  posted,
  rowOf,
  seats,
  segment,
  server,
  standIn,
} from './ai-console';

standIn();

test('a game is set up and started from the keyboard, exactly as the page shows it', async () => {
  await open();
  await button('New AI game').click();
  // The page says where it is to somebody who does not see it change.
  await expect.element(heading('New AI game')).toHaveFocus();
  fits();
  const start = button(/^Start/);
  await expect.element(start).toBeEnabled();

  const press = async (keys: string) => {
    await userEvent.keyboard(keys);
  };
  const focus = (locator: { element: () => Element }) =>
    (locator.element() as HTMLElement).focus();
  // Tab goes from the heading over Cancel and Save as template to the version,
  // and on from there.
  await press('{Tab}{Tab}{Tab}');
  await expect
    .element(page.getByRole('radio', { name: 'Standard' }))
    .toHaveFocus();
  await press('{Tab}{Tab}{Backspace}5{Tab}{Tab}{Tab}');
  await expect
    .element(page.getByLabelText('Players', { exact: true }))
    .toHaveValue('5');
  await expect
    .element(page.getByLabelText('Games', { exact: true }))
    .toHaveFocus();
  // The speed has the button for what it means before it.
  await press('{Backspace}{Backspace}2{Tab}{Tab}{Tab}{ArrowLeft}');
  await expect.element(page.getByRole('radio', { name: '4x' })).toBeChecked();
  await press('{Tab}{ArrowLeft}');
  await expect
    .element(page.getByRole('radio', { name: 'Choose' }))
    .toBeChecked();

  // Each team says how many it has and needs, and the start waits for them.
  const team = (name: string) => page.getByRole('group', { name });
  await expect.element(team('Villagers 0 of 3')).toBeVisible();
  await expect.element(start).toBeDisabled();
  await expect
    .element(page.getByText('Villagers: 0 picked, 3 needed.'))
    .toBeVisible();
  for (const role of [
    'Doctor',
    'Teacher',
    'Vigilante',
    'Basilisk',
    'Monster',
  ]) {
    focus(button(role));
    await press(' ');
    await expect.element(button(role)).toHaveAttribute('aria-pressed', 'true');
  }
  await expect.element(team('Villagers 3 of 3')).toBeVisible();
  await expect.element(start).toBeEnabled();
  fits();

  focus(page.getByRole('combobox', { name: 'Skill, everyone' }));
  await userEvent.selectOptions(
    page.getByRole('combobox', { name: 'Skill, everyone' }),
    'Expert',
  );
  await userEvent.selectOptions(
    page.getByRole('combobox', { name: 'Role, Bram' }),
    'Monster',
  );
  // A role is one seat's: the others can no longer have it.
  const forMara = page.getByRole('combobox', { name: 'Role, Mara' });
  expect(
    [...forMara.element().querySelectorAll('option')]
      .filter((o) => o.disabled)
      .map((o) => o.text),
  ).toEqual(['Monster']);
  focus(page.getByRole('slider', { name: 'Randomness, Bram' }));
  await press('{End}');
  focus(page.getByRole('slider', { name: 'Variety' }));
  await press('{ArrowRight}{ArrowRight}');
  await expect
    .element(page.getByRole('radio', { name: 'Custom' }))
    .toBeChecked();

  focus(start);
  await press('{Enter}');
  await expect.element(heading('Game 147')).toBeVisible();
  const run = posted()[0] as RunSettings;
  expect(run).toMatchObject({
    script: 'horrors',
    speed: 4,
    games: 2,
    roles: {
      from: 'picked',
      roles: ['doctor', 'teacher', 'vigilante', 'basilisk', 'monster'],
      curses: [],
    },
  });
  expect(run.seats.map((s) => s.role)).toEqual(['', 'monster', '', '', '']);
  expect(run.seats.map((s) => s.cpu.skill)).toEqual(Array(5).fill('Expert'));
  expect(run.seats[1].cpu.randomness).toBe(100);
  // 30, 30, 15, 15 and 20: each one's share of 110.
  expect(run.storyteller).toEqual({
    style: 'custom',
    weights: {
      connection: 27,
      deduction: 27,
      pacing: 14,
      opportunity: 14,
      variety: 18,
    },
  });
});

test('another version keeps the picks it has, and a refusal is shown', async () => {
  await open();
  await button('New AI game').click();
  await page.getByText('Plus', { exact: true }).click();
  await page.getByText('Choose', { exact: true }).click();
  await button('Mayor').click();
  await button('Doctor').click();
  await page.getByText('Standard', { exact: true }).click();
  await expect.element(button('Mayor')).not.toBeInTheDocument();
  await expect
    .element(button('Doctor'))
    .toHaveAttribute('aria-pressed', 'true');

  await page.getByText('Random', { exact: true }).first().click();
  server.fails = '5 sets of AI games are running. Stop one or wait for it.';
  await button('Start 10 games').click();
  await expect
    .element(page.getByRole('alert'))
    .toHaveTextContent('5 sets of AI games are running');
  await expect.element(button('Start 10 games')).toBeEnabled();
});

test('a running game shows what happens as it happens, and does as it is told', async () => {
  server.shown = 10;
  const screen = await open();
  await button(/^Running/).click();
  await expect.element(heading('Night 1')).toBeVisible();
  fits();
  await expect.poll(lines).toBeGreaterThan(3);
  const before = lines();
  // New events come by themselves, and each is asked for once.
  server.shown = 60;
  await expect.poll(lines).toBeGreaterThan(before);
  const asked = server.sent.filter((s) => s.path.includes('/run?'));
  expect(asked.some((s) => s.path.includes('game=147&after=10'))).toBe(true);
  const whole = lines();

  await page.getByText('2x', { exact: true }).click();
  await expect.element(page.getByRole('radio', { name: '2x' })).toBeChecked();
  expect(server.speed).toBe(2);
  await button('Pause').click();
  await expect.element(button('Resume')).toBeVisible();
  await expect.element(page.getByText('Paused')).toBeVisible();
  await button('Resume').click();
  await expect.element(button('Pause')).toBeVisible();

  // The filter leaves one kind, under the nights and days that have any.
  await page.getByText('Talk', { exact: true }).first().click();
  await expect.poll(lines).toBeLessThan(whole);
  expect(
    new Set(
      [...document.querySelectorAll('.ai-log .ai-kind')].map(
        (e) => e.textContent,
      ),
    ),
  ).toEqual(new Set(['Talk']));

  // Closed and opened again, it is the same game with all of its log.
  await screen.unmount();
  await open();
  await button(/^Running/).click();
  await expect.poll(lines).toBe(whole);

  await button('Stop').click();
  await expect.element(page.getByText('Game 147 is over.')).toBeVisible();
  expect(lines()).toBe(whole);
  expect(posted().map((b) => b!.action)).toEqual([
    'speed',
    'pause',
    'resume',
    'stop',
  ]);
  server.games = [rowOf(147, { state: 'stopped', winner: null })];
  await button('See how it ended').click();
  await expect.element(page.getByText('Stopped')).toBeVisible();
});

test('a server that cannot be reached is asked again', async () => {
  server.shown = 10;
  await open();
  await button(/^Running/).click();
  await expect.element(heading('Night 1')).toBeVisible();
  server.fails = 'Server error. Try again.';
  await expect.element(page.getByRole('alert')).toBeVisible();
  // The log stays while it is away.
  expect(lines()).toBeGreaterThan(3);
});

test('the record counts, narrows, lists and downloads the games', async () => {
  server.games = Array.from({ length: 60 }, (_, i) =>
    rowOf(160 - i, i % 4 ? { winner: 'evil' } : {}),
  );
  await open();
  await expect.element(heading('Win rates')).toBeVisible();
  fits();
  const figures = () =>
    [...document.querySelectorAll('.ai-stats > div')].map((d) => d.textContent);
  expect(figures().slice(0, 7)).toEqual([
    'Games60',
    'Good wins25% of 60 games',
    'Evil wins75% of 60 games',
    'Jester wins0% of 60 games',
    'Days3.0 of 60 games',
    'Enjoyment (estimate)6.5 of 60 games',
    'Rule checks failed0 of 60 games',
  ]);
  // What the score is made of stands under it, on average.
  expect(figures().slice(7)).toEqual(
    Object.values(PARTS).map(({ name }, i) => name + felt[i + 1]),
  );
  // Fewer than 20 games: the rate says how many. In the script's own order.
  const rows = () =>
    [...document.querySelectorAll('.statistics-table tbody tr')].map((r) =>
      [...r.children].map((c) => c.textContent),
    );
  expect(rows()).toEqual([
    ['Doctor', '40', '25%', ...felt],
    ['Monster', '12', '75% (12 games)', ...felt],
  ]);
  await segment('By', 'Skill').click();
  expect(rows()).toEqual([['Expert', '40', '60', '50%', ...felt]]);

  const listed = () => document.querySelectorAll('.ai-list > li').length;
  expect(listed()).toBe(50);
  await button('Load older').click();
  await expect.poll(listed).toBe(60);
  await expect.element(button('Load older')).not.toBeInTheDocument();

  const taken = page.getByRole('link', { name: 'Download', exact: true });
  await button('Download all').click();
  await expect.element(heading('Download 60 games')).toBeVisible();
  await expect
    .element(taken)
    .toHaveAttribute('href', '/api/admin/ai-games/download?bots=1&by=900');
  await button('Close').first().click();
  await userEvent.selectOptions(page.getByLabelText('Winner'), 'Good');
  await expect.poll(() => figures()[0]).toBe('Games15');
  expect(figures()[1]).toBe('Good wins100% of 15 games');
  expect(listed()).toBe(15);
  await button('Download all').click();
  await expect
    .element(taken)
    .toHaveAttribute(
      'href',
      '/api/admin/ai-games/download?winner=good&bots=1&by=900',
    );
  // The questions for an LLM go with it when they are asked for.
  await page.getByRole('dialog').getByRole('checkbox').click();
  await expect
    .element(taken)
    .toHaveAttribute(
      'href',
      '/api/admin/ai-games/download?winner=good&bots=1&by=900&questions=1',
    );
  await button('Close').first().click();
  await button('Download game 160').click();
  await expect
    .element(taken)
    .toHaveAttribute('href', '/api/admin/ai-games/download?game=160');
});

test('deleting a game asks once, and takes it out of the list and the figures', async () => {
  server.games = [rowOf(12), rowOf(11)];
  await open();
  await button('Delete game 12').click();
  await expect.element(page.getByRole('dialog')).toBeVisible();
  await button('Cancel').click();
  expect(posted()).toEqual([]);
  await button('Delete game 12').click();
  await button('Delete game').click();
  await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
  expect(posted()).toEqual([{ id: 12, action: 'delete' }]);
  await expect.element(button('View game 12')).not.toBeInTheDocument();
  await expect.element(button('View game 11')).toBeVisible();
  await expect
    .poll(() => document.querySelector('.ai-stats dd')?.textContent)
    .toBe('1');
});

test('a score of the old way says so, in the game and beside the averages', async () => {
  server.games = [
    rowOf(12, { formula: null, enjoyment: 4.2, suspense: null }),
    rowOf(11),
  ];
  server.log = null;
  await open();
  await expect
    .element(
      page.getByText(
        'On average, of 1 game. Scored the old way, and in no average here: 1 game.',
      ),
    )
    .toBeVisible();
  await button('View game 12').click();
  await expect
    .element(page.getByText('Scored the old way: 4.2 from five other parts.'))
    .toBeVisible();
  await expect.element(page.getByText('Suspense')).not.toBeInTheDocument();
});

test('a finished game opens to its whole log, and has the figures of its players', async () => {
  server.games = [
    rowOf(147, { winner: log.result.winner }),
    rowOf(146, {
      state: 'stopped',
      winner: null,
      day: null,
      checks_tried: null,
      checks_failed: null,
      reason: 'it could not be saved',
    }),
  ];
  await open();
  await button('View game 147').click();
  await expect.element(heading('Night 1')).toBeVisible();
  fits();
  expect(lines()).toBeGreaterThan(events.length / 3);
  // Why, how it scored and what was passed over are all there to open.
  const more = document.querySelector<HTMLDetailsElement>('.ai-log details')!;
  more.querySelector('summary')!.click();
  await expect.poll(() => more.open).toBe(true);
  expect(more.textContent).toMatch(/legal choice[^]*Also considered/);

  // How it felt to each player and to the table, part by part.
  const table = (i: number) =>
    [
      ...document
        .querySelectorAll('.statistics-table')
        [i].querySelectorAll('tbody tr'),
    ].map((r) => [...r.children].map((c) => c.textContent));
  expect(table(0)).toEqual([
    ...seats.map((s) => [s.name, ...felt]),
    ['The table', ...felt],
  ]);

  await page.getByText('Stats', { exact: true }).click();
  await expect
    .poll(() => document.querySelectorAll('.statistics-table').length)
    .toBe(2);
  expect(table(1)).toHaveLength(5);
  await button('Download').click();
  await expect
    .element(page.getByRole('link', { name: 'Download' }))
    .toHaveAttribute('href', '/api/admin/ai-games/download?game=147');
  await button('Close').first().click();

  // One that could not be saved says so.
  await button('All games').click();
  await expect.element(button('View game 146')).toBeVisible();
  await expect.element(page.getByText('5 players · no log')).toBeVisible();
  server.log = null;
  await button('View game 146').click();
  await expect
    .element(page.getByText('It has no log: it could not be saved.'))
    .toBeVisible();
  await expect.element(button('Delete game')).toBeVisible();
});
