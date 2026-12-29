import '../../app/hub.css';
import '../../app/styles/puzzles.css';
import '../../app/styles/puzzle-stars.css';
import { useState } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { AccountProvider } from '@/components/hub/account-context';
import { CampaignTab } from '@/components/puzzles/campaign-tab';
import { LevelSlider } from '@/components/puzzles/level-slider';
import { PlayTab } from '@/components/puzzles/play-tab';
import { SavedTab } from '@/components/puzzles/saved-tab';
import { PuzzleLoading } from '@/components/puzzles/puzzle-loading';
import { PuzzleRoom, type RoomTab } from '@/components/puzzles/room';
import type { SoundRequest } from '@/components/hub/sound';
import { PuzzleArcade } from '@/components/puzzles/arcade';
import type { RoomGame } from '@/lib/puzzles/games';
import { LEVELS, type Level } from '@/lib/rite/levels';

let sounds: SoundRequest[] = [];
const hear = (event: Event) =>
  sounds.push((event as CustomEvent<SoundRequest>).detail);
beforeEach(() => {
  sounds = [];
  localStorage.clear();
  window.addEventListener('fearville:sound', hear);
  vi.stubGlobal('fetch', () =>
    Promise.resolve(Response.json({ account: null })),
  );
});
afterEach(async () => {
  window.removeEventListener('fearville:sound', hear);
  vi.unstubAllGlobals();
  await page.viewport(390, 844);
});
const levelsHeard = () =>
  sounds
    .filter(({ event }) => event === 'puzzle.level')
    .map(({ variant }) => variant);

const slider = page.getByRole('slider', { name: 'Difficulty Level' });
const find = (selector: string) =>
  document.querySelector<HTMLElement>(selector)!;
const box = (selector: string) => find(selector).getBoundingClientRect();
/** Where a level stands, for a press on the slider's touch area. */
const spot = (level: number) => {
  const bar = box('.level-slider-bar');
  const touch = box('.level-slider-touch');
  return {
    x: bar.left - touch.left + (bar.width * (level - 1)) / 9,
    y: bar.top - touch.top + bar.height / 2,
  };
};
const press = (level: number) =>
  userEvent.click(find('.level-slider-touch'), { position: spot(level) });
const drag = (from: number, to: number) =>
  userEvent.dragAndDrop(
    find('.level-slider-touch'),
    find('.level-slider-touch'),
    { sourcePosition: spot(from), targetPosition: spot(to), steps: 12 },
  );

async function openSlider(start: Level = 1, highest?: Level) {
  const onChange = vi.fn();
  function Slider() {
    const [level, setLevel] = useState(start);
    return (
      <LevelSlider
        level={level}
        highest={highest}
        onChange={(next) => {
          onChange(next);
          setLevel(next);
        }}
      />
    );
  }
  await render(<Slider />);
  return onChange;
}

test('a tap sets each of the ten levels, says it and plays its sound once', async () => {
  await openSlider(5);
  for (const level of LEVELS) {
    await press(level);
    await expect
      .element(slider)
      .toHaveAttribute('aria-valuetext', `${level} of 10`);
    await expect
      .element(page.getByText(String(level), { exact: true }))
      .toBeVisible();
  }
  expect(levelsHeard()).toEqual([...LEVELS]);
  // A tap on the level already chosen is no change.
  await press(10);
  expect(levelsHeard()).toHaveLength(10);
});

test('the arrow keys, Home and End set the level, each with its sound', async () => {
  await openSlider(1);
  await userEvent.keyboard('{Tab}');
  await expect.element(slider).toHaveFocus();
  for (const level of LEVELS.slice(1)) {
    await userEvent.keyboard('{ArrowRight}');
    await expect.element(slider).toHaveValue(String(level));
  }
  expect(levelsHeard()).toEqual(LEVELS.slice(1));
  await userEvent.keyboard('{Home}');
  await expect.element(slider).toHaveValue('1');
  await userEvent.keyboard('{ArrowLeft}');
  await expect.element(slider).toHaveAttribute('aria-valuetext', '1 of 10');
  expect(levelsHeard()).toHaveLength(10);
});

test('a held key plays the last level alone, when it is let go', async () => {
  await openSlider(1);
  await userEvent.keyboard('{Tab}');
  await userEvent.keyboard('{ArrowRight>5/}');
  await expect.element(slider).toHaveValue('6');
  // The press itself, then where the key was let go.
  expect(levelsHeard()).toEqual([2, 6]);
});

test('a drag follows the finger across the levels and plays the last one alone', async () => {
  const onChange = await openSlider(2);
  await drag(2, 8);
  await expect.element(slider).toHaveAttribute('aria-valuetext', '8 of 10');
  expect(onChange.mock.calls.map(([level]) => level as Level)).toEqual([
    3, 4, 5, 6, 7, 8,
  ]);
  expect(levelsHeard()).toEqual([8]);
  await drag(8, 1);
  await expect.element(slider).toHaveValue('1');
  expect(levelsHeard()).toEqual([8, 1]);
});

test('a finger that turns out to scroll the page leaves the level as it was', async () => {
  await openSlider(3);
  const touch = find('.level-slider-touch');
  // A pointer of its own: the browser ends one it takes for scrolling.
  touch.setPointerCapture = () => {};
  const { left, top } = touch.getBoundingClientRect();
  const at = spot(9);
  const event = (type: string) =>
    new PointerEvent(type, {
      bubbles: true,
      isPrimary: true,
      pointerId: 7,
      clientX: left + at.x,
      clientY: top + at.y,
    });
  touch.dispatchEvent(event('pointerdown'));
  await expect.element(slider).toHaveValue('9');
  touch.dispatchEvent(event('pointercancel'));
  await expect.element(slider).toHaveValue('3');
  expect(levelsHeard()).toEqual([]);
});

test('level 10 turns the marker into the jack-o’-lantern, clear of the number', async () => {
  for (const [width, larger] of [
    [390, false],
    [320, false],
    [320, true],
  ] as const) {
    await page.viewport(width, 700);
    document.documentElement.classList.toggle('larger-text', larger);
    const { unmount } = await render(
      // The page's own gutter.
      <div style={{ padding: '0 16px' }}>
        <LevelSlider level={10} onChange={() => {}} />
      </div>,
    );
    expect(find('.level-slider-marker').hidden).toBe(true);
    // It pops in.
    await Promise.all(
      document.getAnimations().map((animation) => animation.finished),
    );
    const jack = box('.level-slider-jack');
    expect(jack.width).toBeGreaterThan(30);
    expect(jack.right).toBeLessThanOrEqual(width);
    expect(jack.top).toBeGreaterThanOrEqual(
      box('.level-slider-head .figure').bottom,
    );
    await unmount();
  }
  document.documentElement.classList.remove('larger-text');
  await render(<LevelSlider level={9} onChange={() => {}} />);
  expect(find('.level-slider-jack').hidden).toBe(true);
  expect(find('.level-slider-marker').hidden).toBe(false);
});

test('the marker and the lit part of the bar show the level without its colour', async () => {
  await openSlider(4);
  const bar = box('.level-slider-bar');
  const marker = box('.level-slider-marker');
  expect((marker.left + marker.right) / 2 - bar.left).toBeCloseTo(
    bar.width / 3,
    0,
  );
  expect(document.querySelectorAll('.level-slider-mark')).toHaveLength(8);
  expect(
    document.querySelectorAll('.level-slider-mark[data-lit]'),
  ).toHaveLength(2);
  expect(box('.level-slider-touch').height).toBeGreaterThanOrEqual(44);
});

test('locked positions show a padlock, and no tap or drag sets one', async () => {
  const onChange = await openSlider(2, 4);
  expect(document.querySelectorAll('.level-slider-lock')).toHaveLength(6);
  await expect.element(page.getByText('5 to 10 locked')).toBeVisible();
  for (const level of [5, 7, 10]) await press(level);
  expect(onChange).not.toHaveBeenCalled();
  await expect.element(slider).toHaveValue('2');
  // Nothing follows a finger that went down on a locked position.
  await drag(8, 3);
  expect(onChange).not.toHaveBeenCalled();
  // A drag from an open one stops at the last that is open.
  await drag(2, 9);
  await expect.element(slider).toHaveValue('4');
  expect(onChange.mock.calls.flat()).toEqual([3, 4]);
  for (const level of [1, 2, 3, 4]) {
    await press(level);
    await expect.element(slider).toHaveValue(String(level));
  }
  expect(levelsHeard()).toEqual([4, 1, 2, 3, 4]);

  // A finger is followed the same way.
  const touch = find('.level-slider-touch');
  touch.setPointerCapture = () => {};
  const tap = (level: number) => {
    const { left, top } = touch.getBoundingClientRect();
    const at = spot(level);
    for (const type of ['pointerdown', 'pointerup'])
      touch.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          isPrimary: true,
          pointerId: 9,
          pointerType: 'touch',
          clientX: left + at.x,
          clientY: top + at.y,
        }),
      );
  };
  tap(6);
  await expect.element(slider).toHaveValue('4');
  tap(2);
  await expect.element(slider).toHaveValue('2');
});

test('the keys stop at the last open level, and a screen reader is told so', async () => {
  await openSlider(1, 4);
  const input = slider.element() as HTMLInputElement;
  expect([input.min, input.max]).toEqual(['1', '4']);
  await expect.element(slider).toHaveAttribute('aria-valuetext', '1 of 10');
  await expect
    .element(slider)
    .toHaveAccessibleDescription('Levels 5 to 10 locked');
  await userEvent.keyboard('{Tab}{End}');
  await expect.element(slider).toHaveAttribute('aria-valuetext', '4 of 10');
  await userEvent.keyboard('{ArrowRight}{PageUp}');
  await expect.element(slider).toHaveValue('4');
  await userEvent.keyboard('{ArrowLeft}{Home}');
  await expect.element(slider).toHaveValue('1');
});

const GAMES: RoomGame[] = ['board', 'lab', 'grid'];
function Tab({
  games = GAMES,
  level: start = 1,
  onPlay = () => {},
  ...extra
}: {
  games?: RoomGame[];
  level?: Level;
  onPlay?: (game: RoomGame, level: Level) => void;
  continued?: React.ReactNode;
  stats?: React.ReactNode;
}) {
  const [game, setGame] = useState<RoomGame | undefined>(games[0]);
  const [level, setLevel] = useState<Level>(start);
  return (
    <PlayTab
      games={games}
      game={game}
      onGame={setGame}
      level={level}
      onLevel={setLevel}
      levels={game === 'grid' ? [1, 2, 3, 4, 5, 6] : LEVELS}
      onPlay={(game) => onPlay(game, level)}
      pending={false}
      error=""
      {...extra}
    />
  );
}
const button = (name: string) =>
  page.getByRole('button', { name, exact: true });

test('a small picture chooses the game, its name and its big picture', async () => {
  const onPlay = vi.fn();
  await render(<Tab level={4} onPlay={onPlay} />);
  await expect
    .element(button('Escape Fearville'))
    .toHaveAttribute('aria-pressed', 'true');
  await expect
    .element(button('Alchemist’s Laboratory'))
    .toHaveAttribute('aria-pressed', 'false');
  await expect.element(button('Ritual of Divination')).not.toBeInTheDocument();
  await button('Alchemist’s Laboratory').click();
  await expect
    .element(page.getByRole('heading', { name: 'Alchemist’s Laboratory' }))
    .toBeVisible();
  await expect
    .element(button('Escape Fearville'))
    .toHaveAttribute('aria-pressed', 'false');
  const art = find('.puzzle-picture img') as HTMLImageElement;
  expect(art.getAttribute('src')).toBe('/puzzle-room/lab.webp');
  await button('Play').click();
  expect(onPlay).toHaveBeenCalledExactlyOnceWith('lab', 4);
});

test('the big picture holds its place before it loads, and shows whole', async () => {
  await render(<Tab />);
  const place = () => box('.puzzle-picture').height;
  const before = place();
  expect(before).toBeGreaterThan(130);
  const art = find('.puzzle-picture img') as HTMLImageElement;
  await art.decode();
  expect(place()).toBe(before);
  expect(getComputedStyle(art).objectFit).toBe('contain');
  for (const game of ['grid', 'lab'] as const) {
    await button(
      game === 'grid' ? 'Crack the Case' : 'Alchemist’s Laboratory',
    ).click();
    expect(place()).toBe(before);
    // The size it names is the file's own.
    const next = find('.puzzle-picture img') as HTMLImageElement;
    await next.decode();
    expect(Number(next.getAttribute('width'))).toBe(next.naturalWidth);
    expect(Number(next.getAttribute('height'))).toBe(next.naturalHeight);
  }
});

test('a level the game lacks is locked, by tap and by keyboard', async () => {
  const onPlay = vi.fn();
  await render(<Tab level={8} onPlay={onPlay} />);
  await expect.element(button('Play')).toBeEnabled();
  await button('Crack the Case').click();
  const locked = button('Levels 1 to 6 for now');
  await expect.element(locked).toBeDisabled();
  await expect.element(button('Play')).not.toBeInTheDocument();
  await expect
    .element(page.getByRole('status'))
    .toHaveTextContent('Crack the Case has levels 1 to 6 for now.');
  await locked.click({ force: true });
  (slider.element() as HTMLElement).focus();
  await userEvent.keyboard('{Tab}{Enter}{Enter}');
  expect(onPlay).not.toHaveBeenCalled();
  await press(6);
  await button('Play').click();
  expect(onPlay).toHaveBeenCalledExactlyOnceWith('grid', 6);
});

test('with every game off one line says so', async () => {
  await render(<Tab games={[]} />);
  await expect
    .element(page.getByText('No puzzles are available right now.'))
    .toBeVisible();
  await expect.element(slider).not.toBeInTheDocument();
  await expect.element(page.getByRole('button')).not.toBeInTheDocument();
});

test('an unfinished puzzle stands under the name and the stats under Play', async () => {
  await render(
    <Tab continued={<p>Continue at 2:14</p>} stats={<p>Best time</p>} />,
  );
  const top = (text: string) =>
    page.getByText(text).element().getBoundingClientRect().top;
  expect(top('Continue at 2:14')).toBeGreaterThan(
    box('.puzzle-choice-name h2').bottom - 1,
  );
  expect(top('Continue at 2:14')).toBeLessThan(box('.puzzle-games').top);
  expect(top('Best time')).toBeGreaterThanOrEqual(box('.puzzle-start').bottom);
});

const play: RoomTab = { id: 'play', label: 'Play', content: () => <Tab /> };
const saved: RoomTab = {
  id: 'saved',
  label: 'Saved',
  content: () => <h2>Kept puzzles</h2>,
};
function Room({ tabs }: { tabs: RoomTab[] }) {
  const [tab, setTab] = useState('play');
  return (
    <AccountProvider>
      <PuzzleRoom tabs={tabs} tab={tab} onTab={setTab} />
    </AccountProvider>
  );
}

test('one tab shows no row; a second one brings the row, in words alone', async () => {
  const { rerender } = await render(<Room tabs={[play]} />);
  const row = page.getByRole('group', { name: 'Puzzle Room sections' });
  await expect.element(button('Play')).toBeVisible();
  await expect.element(row).not.toBeInTheDocument();

  await rerender(<Room tabs={[play, saved]} />);
  await expect.element(row).toBeVisible();
  expect(row.element().querySelector('svg, img')).toBeNull();
  await expect
    .element(row.getByRole('button', { name: 'Play' }))
    .toHaveAttribute('aria-pressed', 'true');
  await row.getByRole('button', { name: 'Saved' }).click();
  await expect
    .element(row.getByRole('button', { name: 'Saved' }))
    .toHaveAttribute('aria-pressed', 'true');
  await expect
    .element(page.getByRole('heading', { name: 'Kept puzzles' }))
    .toBeVisible();
  await expect.element(slider).not.toBeInTheDocument();
});

test('at 320px nothing runs past the edge, with four games and Larger text too', async () => {
  await page.viewport(320, 568);
  await render(<Tab games={[...GAMES, 'ritual']} level={8} />);
  for (const larger of [false, true]) {
    document.documentElement.classList.toggle('larger-text', larger);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
    for (const picture of document.querySelectorAll('.puzzle-game')) {
      const { width, height } = picture.getBoundingClientRect();
      expect(width).toBeGreaterThanOrEqual(44);
      expect(height).toBeGreaterThanOrEqual(44);
    }
  }
  document.documentElement.classList.remove('larger-text');
});

test('more than ten campaign levels go on over more maps, the first lowest', async () => {
  const onPlay = vi.fn();
  await render(
    <CampaignTab
      game="board"
      others={[]}
      progress={{
        pattern: 'board',
        levels: 23,
        solved: Array.from({ length: 11 }, (_, i) => i + 1),
        unfinished: [],
      }}
      busy={false}
      error=""
      back={{ current: null }}
      onGame={() => {}}
      onPlay={onPlay}
    />,
  );
  const maps = [...document.querySelectorAll('.campaign-map')].map((map) => ({
    top: map.getBoundingClientRect().top,
    levels: map.querySelectorAll('.campaign-level').length,
    signs: map.querySelectorAll('.campaign-sign').length,
  }));
  expect(maps.map(({ levels }) => levels)).toEqual([10, 10, 3]);
  expect(maps.map(({ signs }) => signs)).toEqual([0, 1, 0]);
  expect(maps[0].top).toBeGreaterThan(maps[1].top);
  expect(maps[1].top).toBeGreaterThan(maps[2].top);
  const level = (name: string) =>
    page.getByRole('button', { name, exact: true });
  await level('Level 12, play').click();
  await level('Level 3, solved').click();
  await level('Level 13, locked').click({ force: true });
  expect(onPlay.mock.calls).toEqual([[12], [3]]);
});

test('a saved puzzle whose game is off stays in the list and cannot be opened', async () => {
  const onRemove = vi.fn(() => Promise.resolve(true));
  await render(
    <SavedTab
      saved={[
        {
          id: 'a',
          pattern: 'ritual',
          level: 4,
          solved: true,
          available: false,
        },
      ]}
      busy={false}
      error=""
      back={{ current: null }}
      onPlay={() => {}}
      onRemove={onRemove}
    />,
  );
  await expect
    .element(
      page.getByRole('button', {
        name: 'Ritual of Divination, level 4, unavailable',
      }),
    )
    .toBeDisabled();
  await page
    .getByRole('button', { name: 'Remove Ritual of Divination, level 4' })
    .click();
  expect(onRemove).toHaveBeenCalledWith('a');
});

/** The whole Puzzle Room, its server answering with these games. */
async function openRoom(games: { pattern: RoomGame; levels: number[] }[]) {
  const asked: Record<string, unknown>[] = [];
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      asked.push(JSON.parse(init.body as string));
      return Promise.resolve(
        Response.json({ error: 'No puzzles yet.' }, { status: 400 }),
      );
    }
    return Promise.resolve(
      url === '/api/puzzles'
        ? Response.json({ games })
        : url.startsWith('/api/puzzles/attempts')
          ? Response.json({
              signedIn: false,
              unclaimed: false,
              unfinished: [],
              saved: [],
              campaign: [],
            })
          : Response.json({ account: null }),
    );
  });
  const { unmount } = await render(
    <AccountProvider>
      <PuzzleArcade />
    </AccountProvider>,
  );
  return { asked, unmount };
}
const TODAY = GAMES.map((pattern) => ({ pattern, levels: [...LEVELS] }));
const ALL = [
  ...TODAY,
  { pattern: 'souls' as const, levels: [1, 2, 3, 4] },
  { pattern: 'seal' as const, levels: [1, 2, 3, 4] },
];

test('the two games of the Puzzle Room alone keep to levels 1 to 4 and leave the other games’ level as it was', async () => {
  localStorage.setItem('fearville-puzzles-level-v1', '8');
  const first = await openRoom(ALL);
  await expect.element(slider).toHaveValue('8');
  for (const name of ['Lost Souls', 'Seal of Warding']) {
    await button(name).click();
    await expect.element(page.getByRole('heading', { name })).toBeVisible();
    await expect.element(slider).toHaveAttribute('aria-valuetext', '4 of 10');
    await button('Escape Fearville').click();
    await expect.element(slider).toHaveAttribute('aria-valuetext', '8 of 10');
  }
  // Each open level is the one that is asked for; a locked one asks nothing.
  await button('Lost Souls').click();
  for (const level of [1, 2, 3]) {
    await press(9);
    await press(level);
    await page
      .getByRole('button', { name: 'Play', exact: true })
      .last()
      .click();
    await vi.waitFor(() => expect(first.asked).toHaveLength(level));
    expect(first.asked[level - 1]).toMatchObject({
      source: 'free',
      pattern: 'souls',
      level,
    });
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('No puzzles yet.');
    await button('Go to the Puzzle Room').click();
  }
  await button('Escape Fearville').click();
  await expect.element(slider).toHaveValue('8');
  await button('Lost Souls').click();
  await expect.element(slider).toHaveValue('3');
  expect(localStorage.getItem('fearville-puzzles-level-v1')).toBe('8');
  await first.unmount();

  // The next visit finds both as they were.
  await openRoom(ALL);
  await expect
    .element(page.getByRole('heading', { name: 'Lost Souls' }))
    .toBeVisible();
  await expect.element(slider).toHaveValue('3');
  await button('Escape Fearville').click();
  await expect.element(slider).toHaveValue('8');
});

test('a game that is off is not shown, even as the last one chosen', async () => {
  localStorage.setItem('fearville-puzzles-game-v1', 'souls');
  localStorage.setItem('fearville-puzzles-level-v1', '6');
  await openRoom(TODAY);
  await expect
    .element(page.getByRole('heading', { name: 'Escape Fearville' }))
    .toBeVisible();
  await expect.element(slider).toHaveValue('6');
  await expect.element(slider).toHaveAttribute('max', '10');
  await expect.element(button('Lost Souls')).not.toBeInTheDocument();
  await expect.element(button('Seal of Warding')).not.toBeInTheDocument();
  expect(document.querySelector('.level-slider-lock')).toBeNull();
});

test('a direct link to a locked level asks for that game and level, and shows no other board', async () => {
  const here = location.href;
  localStorage.setItem('fearville-puzzles-level-v1', '8');
  history.replaceState(null, '', '/puzzles?pattern=souls&level=5&seed=moor');
  const { asked, unmount } = await openRoom(ALL);
  await expect
    .element(page.getByRole('alert'))
    .toHaveTextContent('No puzzles yet.');
  await expect
    .element(page.getByRole('heading', { name: 'Lost Souls' }))
    .toBeVisible();
  expect(asked).toEqual([
    expect.objectContaining({ pattern: 'souls', level: 5, seed: 'moor' }),
  ]);
  expect(document.querySelector('.escape-board')).toBeNull();
  // It leaves the level the other games are played at.
  expect(localStorage.getItem('fearville-puzzles-level-v1')).toBe('8');
  await unmount();
  history.replaceState(null, '', here);
});

test('at 320px six games and the locked levels stay on the screen', async () => {
  await page.viewport(320, 568);
  const { container } = await render(
    <div style={{ padding: '0 16px' }}>
      <Tab games={['souls', 'seal', ...GAMES, 'ritual']} level={4} />
    </div>,
  );
  for (const larger of [false, true]) {
    document.documentElement.classList.toggle('larger-text', larger);
    expect(container.scrollWidth).toBeLessThanOrEqual(320);
    for (const name of document.querySelectorAll('.puzzle-game-name'))
      expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
    expect(box('.level-slider-note').right).toBeLessThanOrEqual(
      box('.level-slider-head .figure').left,
    );
  }
  document.documentElement.classList.remove('larger-text');
});

for (const [pattern, shape] of [
  ['board', 'blocks'],
  ['lab', 'vials'],
  ['grid', 'street'],
  ['ritual', 'altar'],
] as const) {
  test(`a slow ${pattern} deal shows its own board with room for the tools`, async () => {
    await render(
      <div className="hub puzzle-room-playing">
        <main className="shell-main">
          <div className="puzzle-arcade puzzle-play-screen">
            <header className="puzzle-play-top">Game</header>
            <section className="night-rite puzzle-play">
              <PuzzleLoading pattern={pattern} />
            </section>
          </div>
        </main>
      </div>,
    );
    await expect.element(page.getByRole('status')).toHaveTextContent('Loading');
    for (const viewport of [
      [390, 844],
      [1440, 900],
    ] as const) {
      await page.viewport(viewport[0], viewport[1]);
      const piece = box(`.loading-${shape} .loading-fill`);
      expect(piece.height).toBeGreaterThan(0);
      expect(piece.width).toBeGreaterThan(0);
      expect(box('.puzzle-tools').height).toBeGreaterThanOrEqual(44);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
        viewport[0],
      );
    }
  });
}
