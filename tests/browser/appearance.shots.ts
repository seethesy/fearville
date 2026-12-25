// Ten key screens at phone size for the appearance report
// (docs/testing.md#appearance-report): one test each, named as the report
// names it. Never part of the browser suite, never run locally, and no
// picture is committed. Everything that differs from run to run is fixed
// here, so a difference is a change in the app.
import { expect, test, type Page } from '@playwright/test';
import { AVATARS, AVATAR_COLORS } from '../../lib/game/avatars.ts';
import type { Block } from '../../lib/rite/types.ts';
import { TUTORIALS } from '../../lib/tutorials/content.ts';
import {
  PHONE,
  closeNightPopups,
  nightTaskPlayer,
  openFixture,
  openSetupStep,
  openTab,
  patchViews,
  viewAs,
} from './support';

test.use({ viewport: PHONE, timezoneId: 'UTC', reducedMotion: 'reduce' });

const NOW = Date.parse('2026-01-15T20:00:00Z');

/** One Escape Fearville board, in place of the one a fixture deals. */
const BOARD: Block[] = [
  { id: 'key', kind: 'carriage', x: 1, y: 2, len: 2, horiz: true, key: true },
  { id: 'b0', kind: 'wood', x: 2, y: 0, len: 2, horiz: false },
  { id: 'b1', kind: 'car', x: 5, y: 2, len: 2, horiz: false },
  { id: 'b2', kind: 'crates', x: 4, y: 0, len: 2, horiz: true },
  { id: 'b3', kind: 'car', x: 0, y: 0, len: 2, horiz: false },
  { id: 'b4', kind: 'brick', x: 0, y: 4, len: 3, horiz: true },
  { id: 'b5', kind: 'tree', x: 3, y: 1, len: 3, horiz: false },
];

type View = {
  me?: string;
  players?: { id: string; name: string }[];
  rite?: {
    squad?: { kind: string; title: string; members: object[] };
    puzzle?: { type: string; phase: string; blocks?: Block[] };
  } | null;
};

/** Replace what a fixture table draws at random or times: seat portraits, log
 * times, a finished game's length, and the vigil with its puzzle. */
function settle(view: Record<string, unknown>) {
  const walk = (value: unknown): void => {
    if (!value || typeof value !== 'object') return;
    const item = value as Record<string, unknown>;
    const seat = /^Player (\d+)$/.exec(String(item.name))?.[1];
    if (seat && typeof item.avatar === 'string') {
      const n = Number(seat);
      item.avatar = `${AVATARS[n % AVATARS.length].id}:${AVATAR_COLORS[n % AVATAR_COLORS.length].id}`;
    }
    if (typeof item.started === 'number' && typeof item.ended === 'number')
      item.ended = item.started + 40 * 60_000;
    if (typeof item.at === 'number') item.at = NOW;
    Object.values(item).forEach(walk);
  };
  walk(view);
  const { me, players, rite } = view as View;
  if (rite?.squad) {
    const own = players?.find((player) => player.id === me);
    rite.squad.kind = 'board';
    rite.squad.title = 'Escape Fearville 1';
    rite.squad.members = [
      { id: own?.id, name: own?.name },
      { id: 'second', name: 'Player 5' },
      { id: 'third', name: 'Player 9' },
    ];
  }
  if (rite?.puzzle?.blocks) {
    rite.puzzle.phase = 'turn';
    rite.puzzle.blocks = BOARD;
  }
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  // The game end asks a random sample for feedback (lib/feedback/client.ts):
  // always this one.
  await page.addInitScript(() => {
    const random = Math.random;
    Math.random = () => random() * 0.25;
  });
  // Every tutorial has been seen, so none opens over a screen.
  const seen = TUTORIALS.map(({ id }) => ({ id, status: 'completed' }));
  await page.route('**/api/tutorials', (route) =>
    route.fulfill({ json: { account: true, seen } }),
  );
  await patchViews(page, settle, { dropDeltas: true });
  await closeNightPopups(page);
});

/** Capture the whole page, without the Sandbox's own toolbar. */
async function shot(page: Page, name: string) {
  await page.addStyleTag({
    content: '.sandbox-toolbar { display: none !important; }',
  });
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    (document.activeElement as HTMLElement | null)?.blur();
    return document.fonts.ready;
  });
  await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true });
}

test('Home', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Join game' })).toBeVisible();
  await shot(page, 'home');
});

test('Play', async ({ page }) => {
  // The demo account alone, before any fixture table exists for it.
  const demo = await page.request.post('/api/staging', {
    data: { action: 'demo' },
  });
  expect(demo.ok(), await demo.text()).toBe(true);
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Your tables' }),
  ).toBeVisible();
  await shot(page, 'play');
});

test('Lobby', async ({ page }) => {
  await openFixture(page, 'lobby');
  await viewAs(page, 'Player 3');
  await expect(
    page.getByRole('heading', { name: 'Seat 3 · you' }),
  ).toBeVisible();
  await shot(page, 'lobby');
});

test('Storyteller setup', async ({ page }) => {
  await openFixture(page, 'lobby');
  await openSetupStep(page, 'Roles');
  await expect(page.getByRole('group', { name: 'Villagers' })).toBeVisible();
  await shot(page, 'storyteller-setup');
});

test('Night choice', async ({ page }) => {
  await openFixture(page, 'night-2-no-rite');
  await viewAs(page, await nightTaskPlayer(page, 'Monster'));
  await expect(
    page.getByRole('heading', { name: 'Your night choice' }),
  ).toBeVisible();
  await shot(page, 'night-choice');
});

test('Storyteller night tasks', async ({ page }) => {
  await openFixture(page, 'night-2-no-rite');
  await expect(page.getByRole('button', { name: 'Open task' })).toBeVisible();
  await shot(page, 'night-tasks');
});

test('Day vote', async ({ page }) => {
  await openFixture(page, 'voting-no-rite');
  await viewAs(page, 'Player 7');
  await expect(page.getByText('You have not voted yet.')).toBeVisible();
  await shot(page, 'day-vote');
});

test('Notes', async ({ page }) => {
  await openFixture(page, 'night-2-no-rite');
  await viewAs(page, 'Player 1');
  await openTab(page, 'Notes');
  await page.getByRole('button', { name: /Player 2 / }).click();
  await expect(page.getByRole('button', { name: /^Role guess/ })).toBeVisible();
  await shot(page, 'notes');
});

test('Night Rite puzzle', async ({ page }) => {
  await openFixture(page, 'rite-board');
  await viewAs(page, 'Player 1');
  await page.getByRole('button', { name: 'Open puzzle' }).click();
  await expect(
    page.getByRole('button', { name: /^Red carriage/ }),
  ).toBeVisible();
  await shot(page, 'night-rite');
});

test('Game end', async ({ page }) => {
  await openFixture(page, 'ended-no-rite');
  await expect(page.getByText('Game length 40m')).toBeVisible();
  await shot(page, 'game-end');
});
