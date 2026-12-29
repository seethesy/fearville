// The AI games of the Admin console in a phone's width, against a stand-in for
// their addresses that keeps what it is told. The game they show was played by
// the same code the server plays them with.
import '../../app/admin.css';
import '../../app/styles/ai-games.css';
import { afterEach, beforeEach, expect, inject, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { AiGames } from '@/components/admin/ai-games';
import { FORMULA, PARTS } from '@/lib/ai-games/enjoyment';
import type { Figures, GameRow, SeatRow } from '@/lib/ai-games/library';
import type { GameLog } from '@/lib/ai-games/log';
import type { RunSettings } from '@/lib/ai-games/settings';

const RUN = '00000000-0000-4000-8000-000000000001';
const log = inject('aiGame');
const { events, seats } = log;
/** A score and its parts, each with a figure of its own. */
const FELT = {
  enjoyment: 6.5,
  suspense: 1.1,
  surprise: 2.2,
  agency: 3.3,
  social: 4.4,
  presence: 5.5,
  mastery: 6.6,
  fairness: 7.7,
};
const felt = Object.values(FELT).map((n) => n.toFixed(1));
const rowOf = (id: number, over: Partial<GameRow> = {}): GameRow => ({
  id,
  run: RUN,
  place: 1,
  seed: 'shown',
  script: 'horrors',
  players: 5,
  style: 'balanced',
  speed: 8,
  state: 'won',
  winner: 'good',
  day: 3,
  reason: 'the Horror is dead',
  ...FELT,
  formula: FORMULA,
  bots: 1,
  checks_tried: 100,
  checks_failed: 0,
  app: 'test',
  policy: 'test',
  started: 1,
  ended: 2,
  real_ms: 1,
  table_ms: 1,
  ...over,
});
const line = (key: string, games: number, wins: number, seats = games) => ({
  key,
  games,
  seats,
  wins,
  ...FELT,
});
const figuresOf = (games: readonly GameRow[]): Figures => {
  const won = (w: string) => games.filter((g) => g.winner === w).length;
  return {
    games: games.length,
    good: won('good'),
    evil: won('evil'),
    jester: won('jester'),
    days: 3,
    ...FELT,
    old: games.filter((g) => g.formula === null).length,
    checks: { tried: 100, failed: 0 },
    styles: [line('balanced', 40, 10)],
    players: [line('5', 40, 10)],
    roles: [line('monster', 12, 9), line('doctor', 40, 10)],
    curses: [line('sinful', 40, 10)],
    archetypes: [line('Sleuth', 40, 30, 60)],
    skills: [line('Expert', 40, 30, 60)],
  };
};

type Sent = { path: string; body?: Record<string, unknown> };
/** The addresses, and what they were asked. */
const server = {
  sent: [] as Sent[],
  games: [] as GameRow[],
  /** How much of the game that is on has happened. Null once it is over. */
  shown: null as number | null,
  speed: 8,
  state: 'running',
  log: log as GameLog | null,
  fails: '',
};
function answer({ path, body }: Sent): Response {
  const url = new URL(path, 'http://here');
  const query = url.searchParams;
  const at = url.pathname.replace('/api/admin/ai-games', '');
  if (server.fails)
    return Response.json({ error: server.fails }, { status: 400 });
  if (at === '/run') {
    if (server.shown === null)
      return Response.json(
        { error: 'This AI game is over.', code: 'AI_GAME_OVER' },
        { status: 404 },
      );
    if (body) {
      if (body.action === 'speed') server.speed = Number(body.speed);
      if (body.action === 'pause') server.state = 'paused';
      if (body.action === 'resume') server.state = 'running';
      if (body.action === 'stop') server.shown = null;
      return Response.json({ ok: true });
    }
    const last = events[server.shown - 1];
    const seen = query.get('game') === '147' ? Number(query.get('after')) : 0;
    return Response.json({
      id: RUN,
      state: server.state,
      place: 1,
      games: 2,
      speed: server.speed,
      script: 'horrors',
      game: {
        id: 147,
        phase: last.phase,
        cycle: last.cycle,
        at: last.at,
        seats: seats.map((s) => ({ ...s, alive: true })),
        events: events.slice(0, server.shown).filter((e) => e.n > seen),
      },
    });
  }
  if (at === '/game') {
    if (body) {
      server.games = server.games.filter((g) => g.id !== body.id);
      return Response.json({ ok: true });
    }
    const row = server.games.find((g) => String(g.id) === query.get('id'));
    return Response.json({
      row: row ?? rowOf(147),
      seats: seats.map(
        (s) => ({ ...s, ...FELT, game: 147 }) as unknown as SeatRow,
      ),
      log: server.log,
    });
  }
  if (body) {
    server.shown = 5;
    return Response.json({ id: RUN });
  }
  const winner = query.get('winner');
  const before = Number(query.get('before') ?? Infinity);
  const found = server.games.filter((g) => !winner || g.winner === winner);
  const older = found.filter((g) => g.id < before);
  return Response.json({
    figures: figuresOf(found),
    games: older.slice(0, 50),
    more: older.length > 50,
    live:
      server.shown === null
        ? []
        : [
            {
              id: RUN,
              games: 2,
              place: 1,
              speed: server.speed,
              state: server.state,
              script: 'horrors',
              players: 5,
              game: { id: 147, phase: 'night', cycle: 1 },
            },
          ],
  });
}
beforeEach(() => {
  Object.assign(server, {
    sent: [],
    games: [],
    shown: null,
    speed: 8,
    state: 'running',
    log,
    fails: '',
  });
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    const sent: Sent = {
      path,
      ...(typeof init?.body === 'string' && {
        body: JSON.parse(init.body) as Record<string, unknown>,
      }),
    };
    server.sent.push(sent);
    return answer(sent);
  });
});
afterEach(() => vi.unstubAllGlobals());

const open = () =>
  render(
    <div className="admin-shell">
      <AiGames />
    </div>,
  );
const button = (name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const heading = (name: string) =>
  page.getByRole('heading', { name, exact: true });
const lines = () => document.querySelectorAll('.ai-log > li').length;
const fits = () =>
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
    window.innerWidth,
  );
const posted = () => server.sent.filter((s) => s.body).map((s) => s.body);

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
  // Tab goes from the heading over Cancel to the version, and on from there.
  await press('{Tab}{Tab}');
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
  await press('{Backspace}{Backspace}2{Tab}{Tab}{ArrowLeft}');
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
    'Good wins25%',
    'Evil wins75%',
    'Jester wins0%',
    'Days3.0',
    'Enjoyment (estimate)6.5',
    'Rule checks failed0',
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
  await page.getByText('Skill', { exact: true }).click();
  expect(rows()).toEqual([['Expert', '40', '60', '50%', ...felt]]);

  const listed = () => document.querySelectorAll('.ai-list > li').length;
  expect(listed()).toBe(50);
  await button('Load older').click();
  await expect.poll(listed).toBe(60);
  await expect.element(button('Load older')).not.toBeInTheDocument();

  const all = page.getByRole('link', { name: 'Download all' });
  await expect
    .element(all)
    .toHaveAttribute('href', '/api/admin/ai-games/download');
  await page.getByText('Good', { exact: true }).first().click();
  await expect.poll(() => figures()[0]).toBe('Games15');
  expect(figures()[1]).toBe('Good wins100% (15 games)');
  expect(listed()).toBe(15);
  await expect
    .element(all)
    .toHaveAttribute('href', '/api/admin/ai-games/download?winner=good');
  await expect
    .element(page.getByRole('link', { name: 'Download game 160' }))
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
      page.getByText('Scored the old way, and in no average here: 1 game.'),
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
  await expect
    .element(page.getByRole('link', { name: 'Download' }))
    .toHaveAttribute('href', '/api/admin/ai-games/download?game=147');

  // One that could not be saved says so, and has nothing to download.
  await button('All games').click();
  await expect.element(button('View game 146')).toBeVisible();
  await expect
    .element(page.getByRole('link', { name: 'Download game 146' }))
    .not.toBeInTheDocument();
  server.log = null;
  await button('View game 146').click();
  await expect
    .element(page.getByText('It has no log: it could not be saved.'))
    .toBeVisible();
  await expect.element(button('Delete game')).toBeVisible();
});
